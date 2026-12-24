"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CalendarClock, Loader2, X } from "lucide-react";
import { getAuthHeaders } from "@/lib/auth";
import { DOCTOR_RESCHEDULE_REASON_CATEGORIES } from "@/lib/appointmentAttendance";

interface DoctorRescheduleModalProps {
  open: boolean;
  appointmentId: string;
  patientName: string;
  scheduledAt: string;
  onClose: () => void;
  onSubmitted?: (reason: string, category: string) => void;
}

export default function DoctorRescheduleModal({
  open,
  appointmentId,
  patientName,
  scheduledAt,
  onClose,
  onSubmitted,
}: DoctorRescheduleModalProps) {
  const [reasonCategory, setReasonCategory] = useState<string>(
    DOCTOR_RESCHEDULE_REASON_CATEGORIES[0]
  );
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const dt = new Date(scheduledAt);
  const dateStr = Number.isNaN(dt.getTime())
    ? "—"
    : dt.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
  const timeStr = Number.isNaN(dt.getTime())
    ? "—"
    : dt.toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setErrorMsg("Please explain why this appointment needs to be rescheduled.");
      return;
    }

    setErrorMsg("");
    setSubmitting(true);
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          appointmentId,
          action: "doctor_request_reschedule",
          reasonCategory,
          reason: trimmed,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error || "Unable to send reschedule request. Please try again.");
        return;
      }

      setReason("");
      onSubmitted?.(trimmed, reasonCategory);
      onClose();
    } catch {
      setErrorMsg("Network error while sending reschedule request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[10000] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Request Appointment Rescheduling"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[28px] bg-white border border-slate-200 shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center flex-shrink-0">
                  <CalendarClock className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#1D1F22]">
                    Request Appointment Rescheduling
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    The patient will choose the new date and time from your available slots.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8] block">
                  Patient
                </span>
                <span className="font-semibold text-[#1D1F22]">{patientName}</span>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8] block">
                  Current Date
                </span>
                <span className="font-medium text-[#1D1F22]">{dateStr}</span>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8] block">
                  Current Time
                </span>
                <span className="font-medium text-[#1D1F22]">{timeStr}</span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#1D1F22]">
                  Reason Category <span className="text-[#94A3B8] font-normal">(Optional)</span>
                </span>
                <select
                  value={reasonCategory}
                  onChange={(e) => setReasonCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium text-[#1D1F22] focus:outline-none focus:border-[#E3202B]"
                >
                  {DOCTOR_RESCHEDULE_REASON_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#1D1F22]">
                  Reason for rescheduling <span className="text-[#E3202B]">*</span>
                </span>
                <textarea
                  rows={3}
                  required
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder="Please explain why this appointment needs to be rescheduled. This message will be shared with the patient."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs text-[#1D1F22] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#E3202B] resize-y"
                />
              </label>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#C8161F] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1D1F22] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? "Sending…" : "Send Reschedule Request"}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
