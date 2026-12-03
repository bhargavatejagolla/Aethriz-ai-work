import { corsHeaders, jsonResponse } from "./cors.ts";
import { getAdminClient, requireAuthenticatedUser } from "./supabase.ts";
import { GeminiError } from "./gemini.ts";

export async function runWithAiGateway<T>(
  req: Request,
  featureType: string,
  handler: (ctx: {
    userId: string;
    email: string;
    admin: ReturnType<typeof getAdminClient>;
  }) => Promise<{ result: T; summary: string }>
): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const { user, error } = await requireAuthenticatedUser(req);
  if (error || !user) {
    return jsonResponse({ error: "Authentication required.", code: "UNAUTHORIZED" }, 401);
  }

  const admin = getAdminClient();

  // Check current credit & account type
  const { data: creditRow } = await admin
    .from("user_credits")
    .select("account_type, remaining_credits")
    .eq("user_id", user.id)
    .maybeSingle();

  const accountType = creditRow?.account_type === "paid" ? "paid" : "free";
  const perMin =
    accountType === "paid"
      ? Math.max(1, Number(Deno.env.get("PAID_AI_RPM")) || 10)
      : Math.max(1, Number(Deno.env.get("FREE_AI_RPM")) || 3);
  const perDay =
    accountType === "paid"
      ? Math.max(1, Number(Deno.env.get("PAID_AI_RPD")) || 200)
      : Math.max(1, Number(Deno.env.get("FREE_AI_RPD")) || 20);

  // Per-user rate limit checks
  const { data: minLimit } = await admin.rpc("check_and_increment_rate_limit", {
    p_rate_key: `ai:min:${user.id}`,
    p_user_id: user.id,
    p_limit: perMin,
    p_window_seconds: 60,
  });

  if (minLimit && minLimit.allowed === false) {
    return jsonResponse(
      {
        error: `Rate limit exceeded: max ${perMin} AI requests per minute.`,
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: minLimit.retry_after_seconds,
      },
      429,
      { "Retry-After": String(minLimit.retry_after_seconds || 60) }
    );
  }

  const { data: dayLimit } = await admin.rpc("check_and_increment_rate_limit", {
    p_rate_key: `ai:day:${user.id}`,
    p_user_id: user.id,
    p_limit: perDay,
    p_window_seconds: 86400,
  });

  if (dayLimit && dayLimit.allowed === false) {
    return jsonResponse(
      {
        error: `Daily safety limit exceeded: max ${perDay} AI requests per day.`,
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: dayLimit.retry_after_seconds,
      },
      429,
      { "Retry-After": String(dayLimit.retry_after_seconds || 3600) }
    );
  }

  // Global Gemini API key rate-limit guard (protects free-tier key RPM/RPD)
  const globalRpm = Math.max(1, Number(Deno.env.get("GEMINI_GLOBAL_RPM")) || 15);
  const globalRpd = Math.max(1, Number(Deno.env.get("GEMINI_GLOBAL_RPD")) || 1500);

  const { data: globalMin } = await admin.rpc("check_and_increment_rate_limit", {
    p_rate_key: "ai:global:gemini:min",
    p_user_id: user.id,
    p_limit: globalRpm,
    p_window_seconds: 60,
  });

  if (globalMin && globalMin.allowed === false) {
    return jsonResponse(
      {
        error: "AI service is currently busy. Please retry in a few seconds.",
        code: "GEMINI_GLOBAL_RATE_LIMIT",
        retryAfterSeconds: globalMin.retry_after_seconds,
      },
      429,
      { "Retry-After": String(globalMin.retry_after_seconds || 15) }
    );
  }

  const { data: globalDay } = await admin.rpc("check_and_increment_rate_limit", {
    p_rate_key: "ai:global:gemini:day",
    p_user_id: user.id,
    p_limit: globalRpd,
    p_window_seconds: 86400,
  });

  if (globalDay && globalDay.allowed === false) {
    return jsonResponse(
      {
        error: "Daily AI capacity reached. Please try again later.",
        code: "GEMINI_DAILY_CAPACITY",
        retryAfterSeconds: globalDay.retry_after_seconds,
      },
      429,
      { "Retry-After": String(globalDay.retry_after_seconds || 3600) }
    );
  }

  const requestId =
    req.headers.get("x-idempotency-key")?.trim() ||
    `${user.id}:${featureType}:${crypto.randomUUID()}`;

  // Atomic credit reservation
  const { data: reservation, error: resErr } = await admin.rpc("reserve_ai_credit", {
    p_user_id: user.id,
    p_feature_type: featureType,
    p_request_id: requestId,
  });

  if (resErr || !reservation) {
    return jsonResponse({ error: "Credit verification failed.", code: "INTERNAL_ERROR" }, 500);
  }

  if (reservation.status === "idempotent_replay") {
    return jsonResponse({
      ...(reservation.response_json || {}),
      idempotentReplay: true,
      creditsRemaining: reservation.remaining_credits,
    });
  }

  if (reservation.status === "in_progress") {
    return jsonResponse(
      { error: "Request already in progress.", code: "REQUEST_IN_PROGRESS" },
      409
    );
  }

  if (reservation.status === "exhausted") {
    return jsonResponse(
      {
        error: "Your AI credits have been exhausted.",
        code: "CREDITS_EXHAUSTED",
        availableCredits: 0,
        accountType: reservation.account_type || "free",
        upgradeRequired: (reservation.account_type || "free") === "free",
      },
      402
    );
  }

  // Execute AI handler & settle or refund
  try {
    const { result, summary } = await handler({
      userId: user.id,
      email: user.email || "",
      admin,
    });

    const payload = {
      ok: true,
      data: result,
      creditsBefore: reservation.credits_before,
      creditsAfter: reservation.credits_after,
      creditsRemaining: reservation.credits_after,
      accountType: reservation.account_type,
    };

    await admin.rpc("settle_ai_credit", {
      p_user_id: user.id,
      p_request_id: requestId,
      p_success: true,
      p_summary: summary,
      p_response_json: payload,
    });

    return jsonResponse(payload);
  } catch (err) {
    const refundedBalance = await admin.rpc("settle_ai_credit", {
      p_user_id: user.id,
      p_request_id: requestId,
      p_success: false,
      p_summary: err instanceof Error ? err.message : "AI processing failed",
      p_response_json: null,
    });

    const status = err instanceof GeminiError ? err.status : 500;
    const code = err instanceof GeminiError ? err.code : "AI_PROCESSING_FAILED";
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "AI service error.",
        code,
        creditsRemaining: refundedBalance.data ?? reservation.credits_before,
        creditRefunded: true,
      },
      status
    );
  }
}
