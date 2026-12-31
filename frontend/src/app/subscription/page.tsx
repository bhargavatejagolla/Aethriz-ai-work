"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import CreditBadge from "@/components/ai/CreditBadge";
import type { ClientCreditStatus } from "@/lib/auth";
import { getSupabaseClient, invokeEdgeFunction } from "@/lib/supabase/client";

interface PlanItem {
  id: string;
  planName: string;
  priceInr: number;
  durationMonths: number;
  monthlyCreditLimit: number;
  description: string;
  benefits: string[];
}

interface PaymentRow {
  id: string;
  plan_id: string;
  plan_name: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  amount_inr: number;
  payment_status: string;
  mode: string;
  created_at: string;
}

interface UsageRow {
  id: string;
  feature_type: string;
  credits_used: number;
  request_status: string;
  summary: string | null;
  created_at: string;
}

/** The gateway's checkout is only fetched when someone actually pays. */
function loadRazorpay(): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("Could not load the payment window. Check your connection and try again."));
    };
    document.body.appendChild(script);
  });
}

export default function SubscriptionPage() {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [paymentMode, setPaymentMode] = useState<"test" | "razorpay">("test");
  const [credits, setCredits] = useState<ClientCreditStatus | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [usageHistory, setUsageHistory] = useState<UsageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [creditsFailed, setCreditsFailed] = useState(false);
  const [plansFailed, setPlansFailed] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      // Whether someone is signed in comes from their session, never from whether the credit service answered.
      const client = getSupabaseClient();
      const hasSession = Boolean(client && (await client.auth.getSession()).data.session);
      setSignedIn(hasSession);
      const [plansRes, subRes, creditsRes] = await Promise.all([
        invokeEdgeFunction<{ plans?: PlanItem[]; paymentMode?: "test" | "razorpay" }>(
          "get-subscription-plans",
          { method: "GET" }
        ),
        invokeEdgeFunction<{ payments?: PaymentRow[] }>("manage-subscription", {
          method: "GET",
        }),
        invokeEdgeFunction<{ credits?: ClientCreditStatus; history?: UsageRow[] }>(
          "check-user-credits",
          { method: "GET" }
        ),
      ]);

      setPlansFailed(!plansRes.ok);
      setCreditsFailed(hasSession && !creditsRes.ok);

      if (plansRes.ok && plansRes.data) {
        setPlans((plansRes.data.plans || []).filter((p) => p.id !== "free"));
        setPaymentMode(plansRes.data.paymentMode || "test");
      }

      if (subRes.ok && subRes.data) {
        setPayments(subRes.data.payments || []);
      }

      if (creditsRes.ok && creditsRes.data) {
        setCredits(creditsRes.data.credits || null);
        setUsageHistory(creditsRes.data.history || []);
      }
    } catch {
      setPlansFailed(true);
      setCreditsFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, [loadData]);

  const handleSubscribe = async (planId: string) => {
    setStatusMessage(null);
    setBusyPlanId(planId);
    try {
      const orderRes = await invokeEdgeFunction<{
        orderId: string;
        amountPaise: number;
        keyId: string | null;
        mode: "test" | "razorpay";
        plan: { planName: string };
        testCheckoutToken?: { paymentId: string; signature: string };
      }>("create-payment-order", {
        method: "POST",
        body: { planId },
      });

      if (orderRes.status === 401) {
        setStatusMessage({
          type: "error",
          text: "Please sign in first to subscribe to a plan.",
        });
        setBusyPlanId(null);
        return;
      }

      const orderData = orderRes.data;
      if (!orderRes.ok || !orderData) {
        throw new Error(orderRes.error || "Failed to initiate payment order.");
      }

      if (orderData.mode === "test" && orderData.testCheckoutToken) {
        const verifyRes = await invokeEdgeFunction("verify-payment", {
          method: "POST",
          body: {
            orderId: orderData.orderId,
            paymentId: orderData.testCheckoutToken.paymentId,
            signature: orderData.testCheckoutToken.signature,
          },
        });
        if (!verifyRes.ok) {
          throw new Error(verifyRes.error || "Payment verification failed.");
        }
        setStatusMessage({
          type: "success",
          text: "Subscription activated (Test Mode)! You now have 100 AI credits.",
        });
        await loadData();
      } else {
        const rzpWindow = window as unknown as {
          Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
        };
        if (!rzpWindow.Razorpay) await loadRazorpay();
        if (!rzpWindow.Razorpay) {
          throw new Error("Razorpay checkout script not loaded.");
        }
        const rzp = new rzpWindow.Razorpay({
          key: orderData.keyId,
          amount: orderData.amountPaise,
          currency: "INR",
          name: "AETHRIZ AI Healthcare",
          description: `${orderData.plan.planName} AI Subscription`,
          order_id: orderData.orderId,
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            const verifyRes = await invokeEdgeFunction("verify-payment", {
              method: "POST",
              body: {
                orderId: response.razorpay_order_id,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
              },
            });
            if (verifyRes.ok) {
              setStatusMessage({
                type: "success",
                text: "Payment verified and subscription activated!",
              });
              await loadData();
            } else {
              setStatusMessage({
                type: "error",
                text: verifyRes.error || "Payment verification failed.",
              });
            }
          },
        });
        rzp.open();
      }
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Subscription failed.",
      });
    } finally {
      setBusyPlanId(null);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    setStatusMessage(null);
    try {
      const res = await invokeEdgeFunction("manage-subscription", {
        method: "POST",
        body: { action: "cancel" },
      });
      if (!res.ok) throw new Error(res.error || "Cancellation failed.");
      setStatusMessage({
        type: "success",
        text: "Your subscription has been cancelled.",
      });
      await loadData();
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Could not cancel subscription.",
      });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-20 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <PatientNavbar activeTab="subscription" />

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 sm:pt-12 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-semibold bg-red-50 text-[#C8161F] border border-red-200/70">
              AETHRIZ AI PLANS · {paymentMode === "test" ? "RAZORPAY TEST MODE" : "RAZORPAY"}
            </span>
            <h1
              className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              AI Credits & Subscription Plans
            </h1>
            <p className="text-sm text-[#545B61] max-w-2xl">
              Upgrade to unlock 100 AI credits every billing month for personalized health analysis, food & product scanning, and 24+ multilingual AI guidance.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="tap inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold text-[#1D1F22] hover:bg-slate-50 self-start"
          >
            ← Back to Dashboard
          </Link>
        </div>

        {statusMessage && (
          <div
            className={`rounded-2xl p-4 border text-sm font-medium ${
              statusMessage.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {statusMessage.text}
          </div>
        )}

        {/* Current Status Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5">
            {creditsFailed ? (
              <div role="alert" className="bg-white rounded-[24px] p-6 border border-rose-200 space-y-3">
                <p className="text-sm font-semibold text-[#1D1F22]">Could not load your credits.</p>
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold cursor-pointer"
                >
                  Try again
                </button>
              </div>
            ) : (
              <CreditBadge credits={credits} isSignedIn={signedIn} />
            )}
          </div>

          <div className="lg:col-span-7 bg-white rounded-[24px] p-6 border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)] flex flex-col justify-between gap-4">
            {credits?.subscription ? (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      ACTIVE SUBSCRIPTION
                    </span>
                    <h2 className="text-xl font-semibold text-[#1D1F22] mt-2">
                      {credits.subscription.planName} Plan
                    </h2>
                    <p className="text-xs text-[#586577] mt-0.5">
                      {credits.subscription.monthlyCreditLimit} AI credits per billing month (unused monthly credits do not roll over)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={cancelling}
                    className="px-4 py-2 rounded-full text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {cancelling ? "Cancelling..." : "Cancel Plan"}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400 block">Started</span>
                    <span className="font-semibold text-[#1D1F22]">
                      {new Date(credits.subscription.startDate).toLocaleDateString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Expires</span>
                    <span className="font-semibold text-[#1D1F22]">
                      {new Date(credits.subscription.endDate).toLocaleDateString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Renewal</span>
                    <span className="font-semibold text-[#1D1F22]">Does not renew automatically</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 h-full">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                    FREE TRIAL TIER
                  </span>
                  <h2 className="text-lg font-semibold text-[#1D1F22] mt-2">
                    5 Lifetime Free AI Credits
                  </h2>
                  <p className="text-xs text-[#586577] mt-1">
                    Choose any plan below to unlock 100 AI credits every month and higher API rate limits.
                  </p>
                </div>
                {!credits && !signedIn && !loading && (
                  <Link
                    href="/login"
                    className="tap inline-flex items-center justify-center px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-[#1D1F22] hover:bg-[#32363A] self-start sm:self-center"
                  >
                    Sign in to Subscribe
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Subscription Plans Grid */}
        <section>
          <h2
            className="text-xl font-semibold text-[#1D1F22] mb-4"
            style={{ fontFamily: "'Inter Tight', sans-serif" }}
          >
            Choose Your Plan
          </h2>
          {plansFailed && !loading && (
            <p role="alert" className="text-sm text-rose-700 mb-4">
              Could not load the plans.{" "}
              <button type="button" onClick={() => void loadData()} className="underline font-semibold cursor-pointer">
                Reload plans
              </button>
            </p>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-80 rounded-[28px] bg-white border border-slate-200 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {plans.map((plan) => {
                const isCurrent = credits?.subscription?.planId === plan.id;
                const isPopular = plan.id === "six_months";
                return (
                  <div
                    key={plan.id}
                    className={`bg-white rounded-[28px] p-6 border flex flex-col justify-between transition-all ${
                      isPopular
                        ? "border-[#DC2626] shadow-[0_16px_40px_rgba(220,38,38,0.08)] relative"
                        : "border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]"
                    }`}
                  >
                    {isPopular && (
                      <span className="absolute -top-3 left-6 px-3 py-0.5 rounded-full text-[11px] font-bold tracking-wider uppercase bg-[#DC2626] text-white">
                        Most Popular
                      </span>
                    )}

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-semibold text-[#1D1F22]">
                          {plan.planName}
                        </h3>
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {plan.durationMonths}{" "}
                          {plan.durationMonths === 1 ? "month" : "months"}
                        </span>
                      </div>

                      <div className="mt-4 flex items-baseline gap-1">
                        <span className="text-3xl font-bold text-[#1D1F22]">
                          ₹{plan.priceInr}
                        </span>
                        <span className="text-xs text-slate-500">
                          / {plan.durationMonths}{" "}
                          {plan.durationMonths === 1 ? "month" : "months"}
                        </span>
                      </div>

                      <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 text-[#C8161F] text-xs font-semibold">
                        {plan.monthlyCreditLimit} AI credits / billing month
                      </div>

                      <p className="text-xs text-[#586577] mt-3 leading-relaxed">
                        {plan.description}
                      </p>

                      <ul className="mt-4 space-y-2 text-xs text-[#334155]">
                        {plan.benefits.map((b, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-emerald-600 font-bold mt-0.5">✓</span>
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSubscribe(plan.id)}
                      disabled={isCurrent || busyPlanId === plan.id}
                      className={`mt-6 w-full py-3 rounded-full text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                        isCurrent
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
                          : isPopular
                            ? "text-white shadow-[0_8px_20px_rgba(220,38,38,0.25)] hover:opacity-95"
                            : "bg-[#1D1F22] text-white hover:bg-[#32363A]"
                      }`}
                      style={
                        !isCurrent && isPopular
                          ? { background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }
                          : undefined
                      }
                    >
                      {isCurrent
                        ? "Current Active Plan"
                        : busyPlanId === plan.id
                          ? "Processing..."
                          : `Subscribe · ₹${plan.priceInr}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Payment History & Credit Usage History */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white rounded-[28px] p-6 border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]">
            <h3 className="text-base font-semibold text-[#1D1F22] mb-4">
              Payment History
            </h3>
            {payments.length === 0 ? (
              <p className="text-xs text-slate-500">No payment transactions yet.</p>
            ) : (
              <div className="space-y-2.5">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#1D1F22]">
                        {p.plan_name} Plan · ₹{p.amount_inr}
                      </div>
                      <div className="text-[#586577] text-[11px]">
                        {new Date(p.created_at).toLocaleString()} · {p.mode.toUpperCase()}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        p.payment_status === "captured"
                          ? "bg-emerald-50 text-emerald-700"
                          : p.payment_status === "failed"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {p.payment_status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white rounded-[28px] p-6 border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]">
            <h3 className="text-base font-semibold text-[#1D1F22] mb-4">
              Credit Usage History
            </h3>
            {usageHistory.length === 0 ? (
              <p className="text-xs text-slate-500">No AI credit usage recorded yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {usageHistory.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold text-[#1D1F22] truncate">
                        {u.summary || u.feature_type}
                      </div>
                      <div className="text-[#586577] text-[11px]">
                        {new Date(u.created_at).toLocaleString()}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0 ${
                        u.request_status === "succeeded"
                          ? "bg-slate-200/80 text-[#1D1F22]"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {u.request_status === "succeeded"
                        ? `-${u.credits_used} credit`
                        : "Refunded"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
