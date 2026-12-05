"use client";

import React from "react";
import Link from "next/link";

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  accountType?: "free" | "paid";
}

export default function UpgradeModal({
  open,
  onClose,
  accountType = "free",
}: UpgradeModalProps) {
  if (!open) return null;

  const appDownloadUrl =
    process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || "https://aethriz.com/download";

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
    >
      <div className="bg-white rounded-[32px] max-w-md w-full p-7 sm:p-8 border border-slate-200 shadow-[0_24px_64px_rgba(29,31,34,0.18)] relative overflow-hidden">
        <div
          className="absolute -top-20 -right-20 w-48 h-48 rounded-full opacity-20 pointer-events-none"
          style={{ background: "radial-gradient(circle, #DC2626 0%, transparent 70%)" }}
        />

        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="w-12 h-12 rounded-2xl bg-[#FCECEE] border border-[#F6C6CC] text-[#DC2626] flex items-center justify-center flex-shrink-0">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-50 text-[#C8161F] border border-red-200/70 mb-3">
          {accountType === "free" ? "FREE TRIAL COMPLETED (0 / 5 CREDITS)" : "MONTHLY CREDITS EXHAUSTED"}
        </span>

        <h3
          id="upgrade-modal-title"
          className="text-2xl font-semibold text-[#1D1F22] tracking-tight mb-2.5"
          style={{ fontFamily: "'Inter Tight', sans-serif" }}
        >
          Your free AI credits have been used!
        </h3>

        <p className="text-sm text-[#545B61] leading-relaxed mb-6">
          You have experienced Aethriz AI. Upgrade your plan to continue using personalized health analysis, food scanning, product insights, and multilingual AI services.
        </p>

        <div className="space-y-2.5">
          <Link
            href="/subscription"
            onClick={onClose}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-sm font-semibold text-white shadow-[0_8px_20px_rgba(220,38,38,0.28)] hover:opacity-95 transition-all"
            style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
          >
            <span>View Subscription Plans</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>

          <a
            href={appDownloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-sm font-semibold text-[#1D1F22] bg-slate-100 hover:bg-slate-200/80 border border-slate-200 transition-all"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
            <span>Install Aethriz App</span>
          </a>
        </div>

        <p className="text-[11px] text-slate-400 text-center mt-4">
          Plans start at ₹49/month for 100 AI credits.
        </p>
      </div>
    </div>
  );
}
