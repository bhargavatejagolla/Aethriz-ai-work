"use client";

import React from "react";

interface AethrizLoaderProps {
  label?: string;
  fullScreen?: boolean;
}

/**
 * Creative AETHRIZ Bio-Pulse ECG Waveform Loader.
 * Pure GPU-composited SVG + CSS animation (no heavy logo box or generic spinner).
 */
export default function AethrizLoader({
  label = "Syncing bio-health workspace...",
  fullScreen = true,
}: AethrizLoaderProps) {
  return (
    <div
      className={
        fullScreen
          ? "fixed inset-0 z-50 bg-[#F7F8FA] flex flex-col items-center justify-center p-6 select-none"
          : "w-full min-h-[240px] flex flex-col items-center justify-center p-6 select-none"
      }
      role="status"
      aria-live="polite"
    >
      <style>{`
        @keyframes aethrizPulseTravel {
          0% {
            stroke-dashoffset: 260;
            opacity: 0.25;
          }
          35% {
            opacity: 1;
          }
          75% {
            opacity: 1;
          }
          100% {
            stroke-dashoffset: -260;
            opacity: 0.25;
          }
        }
        @keyframes aethrizDotWave {
          0%, 80%, 100% {
            transform: scale(0.7);
            opacity: 0.35;
          }
          40% {
            transform: scale(1.15);
            opacity: 1;
          }
        }
      `}</style>

      <div className="relative flex flex-col items-center gap-4">
        {/* Glassy Bio-Pulse Capsule */}
        <div className="relative px-7 py-4 rounded-3xl bg-white/90 border border-slate-200/80 shadow-[0_16px_44px_rgba(29,31,34,0.06)] flex flex-col items-center gap-2.5">
          <div className="w-44 h-12 relative flex items-center justify-center">
            <svg
              viewBox="0 0 180 48"
              className="w-full h-full overflow-visible"
              fill="none"
              aria-hidden="true"
            >
              {/* Subtle Baseline Track */}
              <path
                d="M 4 26 L 46 26 L 56 26 L 64 18 L 72 34 L 82 6 L 92 42 L 100 20 L 108 26 L 136 26 L 176 26"
                stroke="#E2E8F0"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Animated Crimson Bio-Pulse Signal */}
              <path
                d="M 4 26 L 46 26 L 56 26 L 64 18 L 72 34 L 82 6 L 92 42 L 100 20 L 108 26 L 136 26 L 176 26"
                stroke="#E3202B"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="92 168"
                style={{
                  animation: "aethrizPulseTravel 1.65s cubic-bezier(0.4, 0, 0.2, 1) infinite",
                }}
              />
            </svg>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="font-bold text-[13px] tracking-[0.24em] text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              AETHRIZ
            </span>
            <span className="w-1 h-1 rounded-full bg-slate-300" />
            <span className="text-[11px] font-mono tracking-[0.2em] text-[#E3202B] font-bold">
              BIO-HEALTH AI
            </span>
          </div>
        </div>

        {/* Status text + 3 bio-harmonic dots */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-[#64748B] tracking-wide">
            {label}
          </span>
          <span className="flex items-center gap-1" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-[#E3202B]"
                style={{
                  animation: "aethrizDotWave 1.2s ease-in-out infinite",
                  animationDelay: `${i * 0.16}s`,
                }}
              />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}
