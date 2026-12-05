import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getUserClient } from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const userClient = getUserClient(req);
  const { data: plans, error } = await userClient
    .from("subscription_plans")
    .select("id, plan_name, duration_months, price, credits_per_billing_period, description, benefits, is_active")
    .eq("is_active", true)
    .order("price", { ascending: true });

  if (error) {
    return jsonResponse({ error: "Failed to load subscription plans." }, 500);
  }

  const keyId = Deno.env.get("RAZORPAY_KEY_ID")?.trim();
  const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET")?.trim();

  return jsonResponse({
    ok: true,
    paymentMode: keyId && keySecret ? "razorpay" : "test",
    plans: (plans || []).map((p) => ({
      id: p.id,
      planName: p.plan_name,
      durationMonths: p.duration_months,
      priceInr: p.price,
      monthlyCreditLimit: p.credits_per_billing_period,
      description: p.description,
      benefits: p.benefits || [],
    })),
  });
});
