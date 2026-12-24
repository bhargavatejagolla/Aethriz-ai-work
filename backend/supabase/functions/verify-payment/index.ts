import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import {
  getAdminClient,
  hmacSha256Hex,
  requireAuthenticatedUser,
  timingSafeEqualHex,
} from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const { user, error } = await requireAuthenticatedUser(req);
  if (error || !user) return jsonResponse({ error: "Authentication required." }, 401);

  const body = await req.json().catch(() => null);
  const orderId = String(body?.orderId || "");
  const paymentId = String(body?.paymentId || "");
  const signature = String(body?.signature || "");

  if (!orderId || !paymentId || !signature) {
    return jsonResponse({ error: "Missing payment verification parameters." }, 400);
  }

  const secret =
    Deno.env.get("RAZORPAY_KEY_SECRET")?.trim() ||
    (Deno.env.get("PAYMENT_TEST_MODE") === "true" ? "aethriz_test_mode_signing_secret" : "");
  if (!secret) return jsonResponse({ error: "Online payment is not available yet." }, 503);
  const expected = await hmacSha256Hex(secret, `${orderId}|${paymentId}`);
  const admin = getAdminClient();

  if (!timingSafeEqualHex(signature, expected)) {
    await admin
      .from("payment_transactions")
      .update({ payment_status: "failed" })
      .eq("gateway_order_id", orderId)
      .eq("user_id", user.id);
    return jsonResponse({ error: "Invalid payment signature." }, 400);
  }

  const { data: activation, error: actErr } = await admin.rpc(
    "activate_subscription_payment",
    {
      p_user_id: user.id,
      p_order_id: orderId,
      p_payment_id: paymentId,
    }
  );

  if (actErr) {
    return jsonResponse({ error: actErr.message || "Activation failed." }, 400);
  }

  return jsonResponse({ ok: true, activation });
});
