"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Star, X } from "lucide-react";
import { getAuthHeaders } from "@/lib/auth";

export interface DoctorFeedbackFormProps {
  appointmentId: string;
  doctorName: string;
  initialRating?: number;
  initialFeedback?: string;
  initialSharePublicly?: boolean;
  dark?: boolean;
  onSubmitted?: (result: { rating: number; feedback: string; sharePublicly: boolean }) => void;
  onCancel?: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Excellent",
};

export function DoctorFeedbackForm({
  appointmentId,
  doctorName,
  initialRating = 5,
  initialFeedback = "",
  initialSharePublicly = true,
  dark = false,
  onSubmitted,
  onCancel,
}: DoctorFeedbackFormProps) {
  const [rating, setRating] = useState<number>(initialRating);
  const [hovered, setHovered] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string>(initialFeedback);
  const [sharePublicly, setSharePublicly] = useState<boolean>(initialSharePublicly);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const activeRating = hovered ?? rating;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (rating < 1 || rating > 5) {
      setError("Please select a star rating.");
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          appointmentId,
          action: "submit_feedback",
          rating,
          feedback: feedback.trim(),
          sharePublicly,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setError(json.error || "Unable to submit feedback right now.");
        setSubmitting(false);
        return;
      }

      setSubmitted(true);
      onSubmitted?.({ rating, feedback: feedback.trim(), sharePublicly });
    } catch {
      setError("Network error while saving feedback.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="text-center py-6 space-y-3">
        <div
          className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
            dark
              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
              : "bg-emerald-50 text-emerald-600 border border-emerald-200"
          }`}
        >
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div>
          <h3 className={`text-base font-bold ${dark ? "text-white" : "text-[#1D1F22]"}`}>
            Thank you for your feedback!
          </h3>
          <p className={`text-xs mt-1 ${dark ? "text-slate-300" : "text-[#64748B]"}`}>
            Your {rating}/5 rating for {doctorName} has been saved.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-2 px-5 py-2 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="text-center space-y-1">
        <p className={`text-xs font-semibold uppercase tracking-wider ${dark ? "text-emerald-300" : "text-[#E3202B]"}`}>
          Consultation Completed
        </p>
        <h3 className={`text-lg font-bold ${dark ? "text-white" : "text-[#1D1F22]"}`}>
          How was your visit with {doctorName}?
        </h3>
        <p className={`text-xs ${dark ? "text-slate-400" : "text-[#64748B]"}`}>
          Your feedback helps improve care quality across AETHRIZ.
        </p>
      </div>

      {/* Star Picker */}
      <div className="flex flex-col items-center gap-1.5 py-1">
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => {
            const filled = star <= activeRating;
            return (
              <button
                key={star}
                type="button"
                onMouseEnter={() => setHovered(star)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => setRating(star)}
                aria-label={`Rate ${star} out of 5`}
                className="p-1 transition-transform hover:scale-110 cursor-pointer"
              >
                <Star
                  className={`w-8 h-8 transition-colors ${
                    filled
                      ? "fill-amber-400 text-amber-400"
                      : dark
                      ? "text-slate-600"
                      : "text-slate-300"
                  }`}
                />
              </button>
            );
          })}
        </div>
        <span className={`text-xs font-semibold ${dark ? "text-amber-300" : "text-amber-600"}`}>
          {RATING_LABELS[activeRating]} ({activeRating}/5)
        </span>
      </div>

      {/* Written Review */}
      <div>
        <label
          className={`block text-xs font-semibold mb-1.5 ${
            dark ? "text-slate-300" : "text-[#475569]"
          }`}
        >
          Share your experience <span className="font-normal opacity-70">(Optional)</span>
        </label>
        <textarea
          rows={3}
          maxLength={1000}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder={`Write a quick note about clarity, listening, or guidance from ${doctorName}...`}
          className={`w-full rounded-2xl px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#E3202B]/30 border resize-y ${
            dark
              ? "bg-white/5 border-white/15 text-white placeholder:text-slate-500"
              : "bg-[#F8FAFC] border-slate-200 text-[#1D1F22] placeholder:text-slate-500"
          }`}
        />
      </div>

      {/* Consent Checkbox */}
      <label
        className={`flex items-start gap-2 text-[11px] cursor-pointer ${
          dark ? "text-slate-300" : "text-[#64748B]"
        }`}
      >
        <input
          type="checkbox"
          checked={sharePublicly}
          onChange={(e) => setSharePublicly(e.target.checked)}
          className="mt-0.5 accent-[#E3202B]"
        />
        <span>Allow my first name &amp; review to be displayed on the doctor&apos;s profile.</span>
      </label>

      {error && (
        <div
          className={`p-2.5 rounded-xl text-xs font-medium ${
            dark
              ? "bg-rose-500/15 border border-rose-500/30 text-rose-200"
              : "bg-red-50 border border-red-200 text-red-700"
          }`}
        >
          {error}
        </div>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              dark
                ? "bg-white/10 hover:bg-white/20 text-slate-200"
                : "bg-slate-100 hover:bg-slate-200 text-[#1D1F22]"
            }`}
          >
            Skip
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:opacity-60 text-white text-xs font-semibold shadow-md transition-colors cursor-pointer"
        >
          {submitting ? "Submitting..." : "Submit Feedback"}
        </button>
      </div>
    </form>
  );
}

interface DoctorFeedbackModalProps {
  appointmentId: string;
  doctorName: string;
  initialRating?: number;
  initialFeedback?: string;
  initialSharePublicly?: boolean;
  onClose: () => void;
  onSubmitted?: (result: { rating: number; feedback: string; sharePublicly: boolean }) => void;
}

export default function DoctorFeedbackModal({
  appointmentId,
  doctorName,
  initialRating,
  initialFeedback,
  initialSharePublicly,
  onClose,
  onSubmitted,
}: DoctorFeedbackModalProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="dialog-overlay z-50 bg-slate-950/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Consultation feedback"
    >
      <DialogBehavior onClose={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md bg-white text-[#1D1F22] rounded-[28px] border border-slate-200 shadow-2xl p-6 relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close feedback modal"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <DoctorFeedbackForm
          appointmentId={appointmentId}
          doctorName={doctorName}
          initialRating={initialRating}
          initialFeedback={initialFeedback}
          initialSharePublicly={initialSharePublicly}
          onSubmitted={onSubmitted}
          onCancel={onClose}
        />
      </motion.div>
    </motion.div>
  );
}
