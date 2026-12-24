"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Smartphone, Stethoscope, Sparkles, X } from "lucide-react";

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  accountType?: "free" | "paid";
}

export default function UpgradeModal({
  open,
  onClose,
}: UpgradeModalProps) {
  const appDownloadUrl =
    process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || "https://aethriz.com/download";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="dialog-overlay z-50 bg-slate-900/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upgrade-modal-title"
        >
          <DialogBehavior onClose={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="bg-white rounded-[32px] max-w-md w-full p-7 sm:p-8 border border-slate-200 shadow-[0_24px_64px_rgba(29,31,34,0.18)] relative overflow-clip"
          >
            <div
              className="absolute -top-20 -right-20 w-48 h-48 rounded-full opacity-20 pointer-events-none"
              style={{ background: "radial-gradient(circle, #DC2626 0%, transparent 70%)" }}
            />

            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-[#FCECEE] border border-[#F6C6CC] text-[#DC2626] flex items-center justify-center flex-shrink-0">
                <Smartphone className="w-6 h-6" />
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#586577] hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-50 text-[#C8161F] border border-red-200/70 mb-3">
              <Sparkles className="w-3 h-3" />
              3 FREE AI ANALYSES COMPLETED
            </span>

            <h3
              id="upgrade-modal-title"
              className="text-2xl font-semibold text-[#1D1F22] tracking-tight mb-2.5"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Continue on the Aethriz Mobile App
            </h3>

              <p className="text-sm text-[#545B61] leading-relaxed mb-6">
              You have completed your 3 free AI analyses on the website. Install the Aethriz mobile app for unlimited AI health checks, food scanning, and 24+ language support.
            </p>

            <div className="space-y-2.5">
              <a
                href={appDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tap w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full text-sm font-semibold text-white shadow-[0_8px_20px_rgba(220,38,38,0.28)] hover:opacity-95 transition-all"
                style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
              >
                <Smartphone className="w-4 h-4" />
                <span>Install Aethriz App</span>
              </a>

              <Link
                href="/doctors"
                onClick={onClose}
                className="tap w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-sm font-semibold text-[#1D1F22] bg-slate-100 hover:bg-slate-200/80 border border-slate-200 transition-all"
              >
                <Stethoscope className="w-4 h-4 text-[#E3202B]" />
                <span>Book a Doctor Consultation</span>
              </Link>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
