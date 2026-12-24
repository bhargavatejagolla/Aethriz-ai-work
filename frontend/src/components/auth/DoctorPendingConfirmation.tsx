"use client";

import React from "react";
import Link from "next/link";
import { Clock, ShieldCheck, RefreshCw, LogOut, Home } from "lucide-react";

interface DoctorPendingConfirmationProps {
  doctorName?: string;
  specialty?: string;
  registrationNo?: string;
  status?: "pending" | "rejected";
  mode?: "created" | "gate";
  isRefreshing?: boolean;
  onRefreshStatus?: () => void;
  onLogout?: () => void;
}

export default function DoctorPendingConfirmation({
  doctorName,
  specialty,
  registrationNo,
  status = "pending",
  mode = "created",
  isRefreshing = false,
  onRefreshStatus,
  onLogout,
}: DoctorPendingConfirmationProps) {
  const isRejected = status === "rejected";

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased flex items-center justify-center px-4 py-10 relative overflow-hidden">
      <div className="ae-top-nav-glow" aria-hidden="true" />

      <style jsx>{`
        @keyframes phonepeCirclePop {
          0% {
            transform: scale(0.35);
            opacity: 0;
          }
          60% {
            transform: scale(1.08);
            opacity: 1;
          }
          100% {
            transform: scale(1);
            opacity: 1;
          }
        }
        @keyframes phonepeRipple {
          0% {
            transform: scale(0.85);
            opacity: 0.65;
          }
          100% {
            transform: scale(1.75);
            opacity: 0;
          }
        }
        @keyframes phonepeTickDraw {
          0% {
            stroke-dashoffset: 52;
          }
          100% {
            stroke-dashoffset: 0;
          }
        }
        .ae-pp-circle {
          animation: phonepeCirclePop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }
        .ae-pp-ripple-1 {
          animation: phonepeRipple 2s ease-out 0.35s infinite;
        }
        .ae-pp-ripple-2 {
          animation: phonepeRipple 2s ease-out 1s infinite;
        }
        .ae-pp-tick {
          stroke-dasharray: 52;
          stroke-dashoffset: 52;
          animation: phonepeTickDraw 0.45s cubic-bezier(0.65, 0, 0.45, 1) 0.4s forwards;
        }
      `}</style>

      <div className="relative z-10 max-w-lg w-full bg-white rounded-[32px] border border-slate-200/90 p-7 sm:p-10 shadow-[0_24px_60px_rgba(29,31,34,0.08)] text-center space-y-6">
        {/* PhonePe-style Animated Tick / Status Icon */}
        <div className="relative mx-auto w-28 h-28 flex items-center justify-center">
          {!isRejected ? (
            <>
              <span className="ae-pp-ripple-1 absolute inset-2 rounded-full bg-emerald-400/30" />
              <span className="ae-pp-ripple-2 absolute inset-2 rounded-full bg-emerald-400/20" />
              <div
                className="ae-pp-circle relative w-20 h-20 rounded-full flex items-center justify-center shadow-[0_14px_32px_rgba(16,185,129,0.35)]"
                style={{
                  background: "linear-gradient(135deg, #22C55E 0%, #059669 100%)",
                }}
              >
                <svg
                  className="w-10 h-10 text-white"
                  viewBox="0 0 36 36"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    className="ae-pp-tick"
                    d="M9.5 18.5L15.5 24.5L27 12"
                    stroke="white"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </>
          ) : (
            <div className="w-20 h-20 rounded-full bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 shadow-sm">
              <span className="text-3xl font-bold">!</span>
            </div>
          )}
        </div>

        {/* Status Pill */}
        <div className="flex justify-center">
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-mono font-bold uppercase tracking-wider border ${
              isRejected
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {isRejected ? "Verification Declined" : "Pending Admin Approval · 24–48 hrs"}
          </span>
        </div>

        {/* Title & Message */}
        <div className="space-y-2.5">
          <h1
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1D1F22]"
            style={{ fontFamily: "'Inter Tight', sans-serif" }}
          >
            {isRejected
              ? "Credential Verification Not Approved"
              : mode === "created"
              ? "Doctor Account Request Sent!"
              : "Awaiting Admin Verification"}
          </h1>

          <p className="text-sm text-[#475569] leading-relaxed">
            {isRejected
              ? "Your submitted clinician credentials were declined during review. Please contact aethriz.ai@gmail.com with updated medical registration documents."
              : "Your request has been sent to the AETHRIZ team. Within 24–48 hours, our team will confirm your request if the provided data is accurate."}
          </p>
        </div>

        {/* Clinician Summary Card */}
        {(doctorName || specialty || registrationNo) && (
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 text-left text-xs space-y-1.5">
            {doctorName && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#586577]">Applicant</span>
                <span className="font-semibold text-[#1D1F22]">{doctorName}</span>
              </div>
            )}
            {specialty && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#586577]">Specialization</span>
                <span className="font-semibold text-[#1D1F22]">{specialty}</span>
              </div>
            )}
            {registrationNo && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#586577]">Medical Reg No.</span>
                <span className="font-mono font-semibold text-[#1D1F22]">
                  {registrationNo}
                </span>
              </div>
            )}
          </div>
        )}

        {!isRejected && (
          <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200/80 flex items-start gap-2.5 text-left text-xs text-amber-900">
            <ShieldCheck className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <span>
              Your <strong>Doctor Dashboard</strong> will unlock automatically as soon as an
              AETHRIZ administrator verifies your medical license and approves your account.
            </span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          {onRefreshStatus && !isRejected && (
            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={isRefreshing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1D1F22] hover:bg-slate-800 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              <span>{isRefreshing ? "Checking..." : "Check Approval Status"}</span>
            </button>
          )}

          {mode === "created" && (
            <Link
              href="/login"
              className="tap inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#1D1F22] hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition-all"
            >
              <span>Go to Sign In</span>
            </Link>
          )}

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1D1F22] text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}

          <Link
            href="/"
            className="tap inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white border border-slate-200 hover:bg-slate-50 text-[#475569] text-xs font-semibold transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
