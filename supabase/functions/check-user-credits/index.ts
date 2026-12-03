import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAdminClient, hmacSha256Hex, requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const { user, userClient, error } = await requireAuthenticatedUser(req);
  if (error || !user) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  const admin = getAdminClient();

  // If POST with action=claim_trial, check email verification & grant one-time 5 credits
  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (body?.action === "claim_trial") {
      const hmacSecret = Deno.env.get("ABUSE_HMAC_SECRET") || "aethriz-trial-hmac-secret";
      const phone = user.phone || body?.phone || null;
      const phoneHmac = phone ? await hmacSha256Hex(hmacSecret, String(phone).replace(/\D/g, "")) : null;
      const deviceSignal = req.headers.get("x-aethriz-device") || req.headers.get("user-agent") || "";
      const abuseHash = deviceSignal ? await hmacSha256Hex(hmacSecret, deviceSignal) : null;

      const { data: trialResult, error: trialErr } = await admin.rpc("claim_one_time_trial", {
        p_user_id: user.id,
        p_phone_hmac: phoneHmac,
        p_abuse_hash: abuseHash,
      });

      if (trialErr) {
        return jsonResponse({ error: "Could not process trial eligibility." }, 500);
      }

      return jsonResponse({ ok: true, trial: trialResult });
    }
  }

  // Read user's own credits, subscription, and usage history via RLS-scoped userClient
  const [{ data: creditRow }, { data: subRow }, { data: trialRow }, { data: history }] =
    await Promise.all([
      userClient.from("user_credits").select("*").eq("user_id", user.id).maybeSingle(),
      userClient
        .from("user_subscriptions")
        .select("*, subscription_plans(plan_name, credits_per_billing_period)")
        .eq("user_id", user.id)
        .eq("subscription_status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      userClient.from("trial_entitlements").select("trial_status").eq("user_id", user.id).maybeSingle(),
      userClient
        .from("ai_usage_logs")
        .select("id, feature_type, credits_used, request_status, summary, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

  return jsonResponse({
    ok: true,
    credits: {
      userId: user.id,
      availableCredits: creditRow?.remaining_credits ?? 0,
      totalCredits: creditRow?.total_credits ?? 0,
      usedCredits: creditRow?.used_credits ?? 0,
      accountType: creditRow?.account_type === "paid" ? "paid" : "free",
      trialGranted: trialRow?.trial_status === "granted" || trialRow?.trial_status === "exhausted",
      trialStatus: trialRow?.trial_status || "none",
      subscription: subRow
        ? {
            id: subRow.id,
            planId: subRow.plan_id,
            planName: subRow.subscription_plans?.plan_name || subRow.plan_id,
            status: subRow.subscription_status,
            startDate: subRow.start_date,
            endDate: subRow.end_date,
            nextRenewalDate: subRow.next_billing_date,
            monthlyCreditLimit: subRow.subscription_plans?.credits_per_billing_period || 100,
          }
        : null,
    },
    history: history || [],
  });
});
