import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAdminClient, hmacSha256Hex, timingSafeEqualHex } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature") || "";
  const webhookSecret =
    Deno.env.get("RAZORPAY_WEBHOOK_SECRET")?.trim() || "aethriz_test_webhook_secret";

  const expected = await hmacSha256Hex(webhookSecret, rawBody);
  if (!signature || !timingSafeEqualHex(signature, expected)) {
    return jsonResponse({ error: "Invalid webhook signature." }, 400);
  }

  const event = JSON.parse(rawBody);
  const eventId = event?.id || (await hmacSha256Hex("evt", rawBody));
  const eventType = event?.event || "unknown";

  const admin = getAdminClient();
  const { data: existing } = await admin
    .from("webhook_events")
    .select("event_id")
    .eq("event_id", eventId)
    .maybeSingle();

  if (existing) {
    return jsonResponse({ ok: true, duplicate: true });
  }

  await admin.from("webhook_events").insert({ event_id: eventId, event_type: eventType });

  const paymentEntity = event?.payload?.payment?.entity;
  const orderId = paymentEntity?.order_id;
  const paymentId = paymentEntity?.id;

  if (orderId) {
    const { data: tx } = await admin
      .from("payment_transactions")
      .select("user_id")
      .eq("gateway_order_id", orderId)
      .maybeSingle();

    if (tx) {
      if (eventType === "payment.captured" && paymentId) {
        await admin.rpc("activate_subscription_payment", {
          p_user_id: tx.user_id,
          p_order_id: orderId,
          p_payment_id: paymentId,
        });
      } else if (eventType === "payment.failed") {
        await admin
          .from("payment_transactions")
          .update({ payment_status: "failed" })
          .eq("gateway_order_id", orderId);
      }
    }
  }

  return jsonResponse({ ok: true });
});
