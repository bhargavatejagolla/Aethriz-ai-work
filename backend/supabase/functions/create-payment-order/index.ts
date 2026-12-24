import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAdminClient, hmacSha256Hex, requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const { user, error } = await requireAuthenticatedUser(req);
  if (error || !user) return jsonResponse({ error: "Authentication required." }, 401);

  const body = await req.json().catch(() => null);
  const planId = String(body?.planId || "");
  if (!planId || planId === "free") {
    return jsonResponse({ error: "Please select a paid subscription plan." }, 400);
  }

  const admin = getAdminClient();
  const { data: plan, error: planErr } = await admin
    .from("subscription_plans")
    .select("*")
    .eq("id", planId)
    .eq("is_active", true)
    .maybeSingle();

  if (planErr || !plan) {
    return jsonResponse({ error: "Invalid subscription plan." }, 400);
  }

  const amountPaise = plan.price * 100;
  // Without gateway keys a paid plan must not be obtainable, unless test payments are switched on on purpose.
  const testMode = Deno.env.get("PAYMENT_TEST_MODE") === "true";
  const keyId = Deno.env.get("RAZORPAY_KEY_ID")?.trim();
  const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET")?.trim();

  if (!(keyId && keySecret) && !testMode) {
    return jsonResponse({ error: "Online payment is not available yet." }, 503);
  }

  let orderId = `order_test_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  let mode: "razorpay" | "test" = "test";

  if (keyId && keySecret) {
    const auth = btoa(`${keyId}:${keySecret}`);
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: `rcpt_${user.id.slice(0, 8)}_${Date.now()}`,
        notes: { userId: user.id, planId: plan.id },
      }),
    });
    if (!rzpRes.ok) {
      return jsonResponse({ error: "Failed to create Razorpay order." }, 502);
    }
    const rzpOrder = await rzpRes.json();
    orderId = rzpOrder.id;
    mode = "razorpay";
  }

  await admin.from("payment_transactions").insert({
    user_id: user.id,
    plan_id: plan.id,
    payment_gateway: "razorpay",
    gateway_order_id: orderId,
    amount: plan.price,
    payment_status: "created",
  });

  let testCheckoutToken: { paymentId: string; signature: string } | undefined;
  if (mode === "test") {
    const paymentId = `pay_test_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const secret = keySecret || "aethriz_test_mode_signing_secret";
    const signature = await hmacSha256Hex(secret, `${orderId}|${paymentId}`);
    testCheckoutToken = { paymentId, signature };
  }

  return jsonResponse({
    ok: true,
    orderId,
    amountInr: plan.price,
    amountPaise,
    currency: "INR",
    mode,
    keyId: mode === "razorpay" ? keyId : null,
    plan: {
      id: plan.id,
      planName: plan.plan_name,
      durationMonths: plan.duration_months,
      monthlyCreditLimit: plan.credits_per_billing_period,
    },
    testCheckoutToken,
  });
});
