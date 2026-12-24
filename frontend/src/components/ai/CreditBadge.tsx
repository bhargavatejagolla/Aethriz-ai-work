"use client";

import React from "react";
import Link from "next/link";
import type { ClientCreditStatus } from "@/lib/auth";

interface CreditBadgeProps {
  credits: ClientCreditStatus | null;
  compact?: boolean;
  isSignedIn?: boolean;
}

export default function CreditBadge({
  credits,
  compact = false,
  isSignedIn = false,
}: CreditBadgeProps) {
  if (!credits) {
    if (isSignedIn) {
      return (
        <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Free: 3 / 3</span>
        </span>
      );
    }
    return (
      <Link
        href="/login"
        className="tap inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 transition-all"
      >
        <span className="w-2 h-2 rounded-full bg-slate-400" />
        <span>Sign in for AI Credits</span>
      </Link>
    );
  }

  const maxCredits =
    credits.accountType === "paid"
      ? credits.subscription?.monthlyCreditLimit || 100
      : Math.max(3, credits.totalCredits || 3);

  const pct = Math.min(
    100,
    Math.max(0, Math.round((credits.availableCredits / maxCredits) * 100))
  );
  const isLow = credits.availableCredits <= 1;

  if (compact) {
    return (
      <Link
        href="/subscription"
        className={`tap inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all ${
          isLow
            ? "bg-red-50 border-red-200 text-[#C8161F] hover:bg-red-100"
            : "bg-white border-slate-200 text-[#1D1F22] hover:bg-slate-50"
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            isLow ? "bg-[#DC2626] animate-pulse" : "bg-emerald-500"
          }`}
        />
        <span>
          {credits.accountType === "paid" ? "Pro" : "Free"}: {credits.availableCredits} / {maxCredits}
        </span>
      </Link>
    );
  }

  return (
    <div className="bg-white rounded-[24px] p-5 border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {credits.accountType === "paid"
              ? `${credits.subscription?.planName || "Paid"} Plan`
              : "Free Trial Account"}
          </span>
          <div className="text-xl font-semibold text-[#1D1F22] mt-0.5">
            Available Credits:{" "}
            <span className={isLow ? "text-[#DC2626]" : "text-[#1D1F22]"}>
              {credits.availableCredits}
            </span>{" "}
            <span className="text-sm font-normal text-[#586577]">/ {maxCredits}</span>
          </div>
        </div>
        <Link
          href="/subscription"
          className="tap inline-flex items-center justify-center px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-[#1D1F22] hover:bg-[#32363A] transition-colors"
        >
          {credits.accountType === "paid" ? "Manage Plan" : "Upgrade"}
        </Link>
      </div>

      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            isLow ? "bg-[#DC2626]" : "bg-emerald-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>Total used: {credits.usedCredits} credits</span>
        {credits.subscription?.nextRenewalDate ? (
          <span>
            Next renewal:{" "}
            {new Date(credits.subscription.nextRenewalDate).toLocaleDateString()}
          </span>
        ) : (
          <span>1 credit per AI request</span>
        )}
      </div>
    </div>
  );
}
