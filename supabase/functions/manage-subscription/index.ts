import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAdminClient, requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const { user, userClient, error } = await requireAuthenticatedUser(req);
  if (error || !user) return jsonResponse({ error: "Authentication required." }, 401);

  if (req.method === "GET") {
    const [{ data: subscriptions }, { data: payments }] = await Promise.all([
      userClient
        .from("user_subscriptions")
        .select("*, subscription_plans(plan_name, price, duration_months)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10),
      userClient
        .from("payment_transactions")
        .select("*, subscription_plans(plan_name)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    return jsonResponse({
      ok: true,
      subscriptions: subscriptions || [],
      payments: (payments || []).map((p) => ({
        id: p.id,
        plan_id: p.plan_id,
        plan_name: p.subscription_plans?.plan_name || p.plan_id,
        razorpay_order_id: p.gateway_order_id,
        razorpay_payment_id: p.gateway_payment_id,
        amount_inr: p.amount,
        payment_status: p.payment_status,
        mode: p.payment_gateway,
        created_at: p.created_at,
      })),
    });
  }

  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (body?.action === "cancel") {
      const admin = getAdminClient();
      const { data: active } = await admin
        .from("user_subscriptions")
        .select("id")
        .eq("user_id", user.id)
        .eq("subscription_status", "active");

      if (!active || active.length === 0) {
        return jsonResponse({ error: "No active subscription found to cancel." }, 400);
      }

      await admin
        .from("user_subscriptions")
        .update({
          subscription_status: "cancelled",
          next_billing_date: null,
          cancelled_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("subscription_status", "active");

      await admin
        .from("user_credits")
        .update({ account_type: "free", updated_at: new Date().toISOString() })
        .eq("user_id", user.id);

      return jsonResponse({ ok: true, message: "Subscription cancelled successfully." });
    }
  }

  return jsonResponse({ error: "Method not allowed." }, 405);
});
