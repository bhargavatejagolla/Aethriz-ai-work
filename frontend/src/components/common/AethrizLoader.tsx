"use client";

import React from "react";
import Image from "next/image";

interface AethrizLoaderProps {
  label?: string;
  fullScreen?: boolean;
}

/**
 * Unified AETHRIZ branded loading screen with animated orbital ring & logo pulse.
 * Used across route transitions, session verification, and portal gates.
 */
export default function AethrizLoader({
  label = "Loading AETHRIZ...",
  fullScreen = true,
}: AethrizLoaderProps) {
  return (
    <div
      className={
        fullScreen
          ? "fixed inset-0 z-50 bg-[#F7F8FA] flex flex-col items-center justify-center p-6 select-none"
          : "w-full min-h-[260px] flex flex-col items-center justify-center p-6 select-none"
      }
      role="status"
      aria-live="polite"
    >
      <div className="relative flex flex-col items-center gap-4">
        {/* Soft crimson ambient halo */}
        <div className="relative w-20 h-20 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-[#E3202B]/12 blur-xl animate-pulse" />

          {/* Outer rotating orbital ring */}
          <div className="absolute inset-0 rounded-full border-2 border-slate-200/80 border-t-[#E3202B] border-r-[#E3202B]/40 animate-spin" />

          {/* Inner counter-rotating subtle ring */}
          <div
            className="absolute inset-1.5 rounded-full border border-dashed border-rose-300/70 animate-spin"
            style={{ animationDirection: "reverse", animationDuration: "3.2s" }}
          />

          {/* Official AETHRIZ Brand Emblem */}
          <div className="relative w-12 h-12 rounded-2xl overflow-hidden bg-white shadow-md border border-slate-200/70 flex items-center justify-center animate-pulse">
            <Image
              src="/brand/aethriz-hero-logo.png"
              alt="AETHRIZ"
              width={48}
              height={48}
              className="w-full h-full object-cover"
              priority
            />
          </div>
        </div>

        {/* Brand Wordmark + Status */}
        <div className="flex flex-col items-center text-center gap-1">
          <span
            className="font-bold text-sm tracking-[0.22em] text-[#1D1F22]"
            style={{ fontFamily: "'Inter Tight', sans-serif" }}
          >
            AETHRIZ
          </span>
          <span className="text-[11px] font-medium text-[#64748B] tracking-wide">
            {label}
          </span>
        </div>
      </div>
    </div>
  );
}
