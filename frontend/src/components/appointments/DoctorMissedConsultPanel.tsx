"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Send,
  Video,
  X,
} from "lucide-react";
import {
  DOCTOR_MISSED_REASON_PRESETS,
  JOIN_EARLY_MINUTES,
  MISSED_GRACE_MINUTES,
  PATIENT_MISSED_FINE_INR,
  evaluateAppointmentAttendance,
} from "@/lib/appointmentAttendance";
import type { WorkspaceAppointment } from "@/lib/doctorWorkspace";
import { getSession, getAuthHeaders } from "@/lib/auth";
import ConsultationVideoRoom from "@/components/appointments/ConsultationVideoRoom";

export default function DoctorMissedConsultPanel({
  appointments,
  onUpdated,
}: {
  appointments: WorkspaceAppointment[];
  onUpdated?: () => void;
}) {
  const [reasonTarget, setReasonTarget] = useState<WorkspaceAppointment | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(
    DOCTOR_MISSED_REASON_PRESETS[0]
  );
  const [customReason, setCustomReason] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState("");
  const [resolvedIds, setResolvedIds] = useState<string[]>([]);
  const [activeCallAppt, setActiveCallAppt] = useState<WorkspaceAppointment | null>(null);

  const evaluated = appointments.map((appt) => ({
    appt,
    evalInfo: evaluateAppointmentAttendance({
      scheduledAt: appt.appointmentDate,
      status: appt.status,
      notes: appt.notes,
    }),
  }));

  const missedItems = evaluated.filter((x) => {
    if (!x.evalInfo.isMissed) return false;
    if (resolvedIds.includes(x.appt.id)) return false;
    // Once the doctor has submitted a reason, close the banner and stop showing it
    if (x.evalInfo.missedBy === "doctor" && x.evalInfo.doctorReason) return false;
    return true;
  });
  const joinableItems = evaluated.filter(
    (x) =>
      x.appt.status !== "completed" &&
      x.appt.status !== "cancelled" &&
      !x.evalInfo.isMissed &&
      !x.evalInfo.doctorJoined &&
      x.evalInfo.minutesPastScheduled >= -JOIN_EARLY_MINUTES &&
      x.evalInfo.minutesPastScheduled < MISSED_GRACE_MINUTES
  );

  const handleDoctorJoin = async (appt: WorkspaceAppointment) => {
    setActiveCallAppt(appt);
    try {
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: await getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ appointmentId: appt.id, action: "join_doctor" }),
      });
      if (res.ok) {
        onUpdated?.();
      }
    } catch {
      // ignore
    }
  };

  const handleSendReason = async () => {
    if (!reasonTarget) return;
    const finalReason = customReason.trim() || selectedReason;
    if (!finalReason) return;

    setSending(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: await getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          appointmentId: reasonTarget.id,
          action: "doctor_missed_reason",
          reason: finalReason,
        }),
      });
      if (res.ok) {
        const sentId = reasonTarget.id;
        setResolvedIds((prev) => (prev.includes(sentId) ? prev : [...prev, sentId]));
        setToast(
          `Reason sent to ${reasonTarget.patient.name}: "${finalReason}"`
        );
        setReasonTarget(null);
        setCustomReason("");
        onUpdated?.();
      }
    } finally {
      setSending(false);
    }
  };

  // Joining removes the visit from these lists, so an open call has to keep the panel mounted.
  if (missedItems.length === 0 && joinableItems.length === 0 && !toast && !activeCallAppt) {
    return null;
  }

  return (
    <div className="space-y-3 mb-5">
      {toast && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            {toast}
          </span>
          <button
            type="button"
            onClick={() => setToast("")}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Joinable Window */}
      {joinableItems.map(({ appt }) => (
        <div
          key={`doc-join-${appt.id}`}
          className="rounded-2xl bg-sky-50 border border-sky-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center flex-shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#1D1F22]">
                Active Consultation — {appt.patient.name}
              </p>
              <p className="text-[11px] text-[#545B61]">
                Tap Start Consultation to mark your attendance.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleDoctorJoin(appt)}
            className="px-4 py-2 rounded-full bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold transition-colors cursor-pointer flex-shrink-0"
          >
            Start Video Call
          </button>
        </div>
      ))}

      {/* Missed Consultations */}
      {missedItems.map(({ appt, evalInfo }) => {
        const isDoctorFault = evalInfo.missedBy === "doctor";
        return (
          <div
            key={`doc-miss-${appt.id}`}
            className={`rounded-2xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
              isDoctorFault
                ? "bg-amber-50/90 border-amber-200"
                : "bg-rose-50/90 border-rose-200"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isDoctorFault
                    ? "bg-amber-100 text-amber-700"
                    : "bg-rose-100 text-[#C8161F]"
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-[#1D1F22]">
                    {isDoctorFault
                      ? `Missed Consultation — ${appt.patient.name}`
                      : `Patient No-Show — ${appt.patient.name}`}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      isDoctorFault
                        ? "bg-amber-200 text-amber-900"
                        : "bg-[#E3202B] text-white"
                    }`}
                  >
                    {isDoctorFault
                      ? "DOCTOR MISSED"
                      : `₹${PATIENT_MISSED_FINE_INR} FINE FOR PATIENT`}
                  </span>
                </div>

                {isDoctorFault ? (
                  <p className="text-xs text-amber-950">
                    {evalInfo.doctorReason
                      ? `Sent to patient: "${evalInfo.doctorReason}"`
                      : "Please select or write a reason so the patient is notified and can reschedule."}
                  </p>
                ) : (
                  <p className="text-xs text-[#545B61]">
                    {evalInfo.patientReason
                      ? `Patient's Reason: "${evalInfo.patientReason}" · ₹${PATIENT_MISSED_FINE_INR} fine applies to reschedule.`
                      : `Patient did not join within ${MISSED_GRACE_MINUTES} minutes. They will be prompted to pay a ₹${PATIENT_MISSED_FINE_INR} fine and send you a reason.`}
                  </p>
                )}
              </div>
            </div>

            {isDoctorFault && (
              <button
                type="button"
                onClick={() => {
                  setReasonTarget(appt);
                  setSelectedReason(evalInfo.doctorReason || DOCTOR_MISSED_REASON_PRESETS[0]);
                  setCustomReason("");
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#1D1F22] hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer flex-shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {evalInfo.doctorReason ? "Update Reason" : "Send Reason to Patient"}
                </span>
              </button>
            )}
          </div>
        );
      })}

      {/* Doctor Reason Modal */}
      <AnimatePresence>
        {reasonTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="dialog-overlay z-50 bg-slate-900/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Notify patient"
          >
            <DialogBehavior onClose={() => setReasonTarget(null)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white rounded-[28px] max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-[#1D1F22]">
                    Notify Patient
                  </h3>
                  <p className="text-xs text-[#545B61]">
                    Send missed-consultation reason to {reasonTarget.patient.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReasonTarget(null)}
                  aria-label="Close"
                  className="flex-shrink-0 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#1D1F22]">
                  Choose a quick reason
                </p>
                <div className="flex flex-wrap gap-2">
                  {DOCTOR_MISSED_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setSelectedReason(preset);
                        setCustomReason("");
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-all ${
                        selectedReason === preset && !customReason.trim()
                          ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                          : "bg-slate-50 text-[#545B61] border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="appointments-doctormissedconsultpanel-or-write-a-custom-messag" className="block text-xs font-semibold text-[#1D1F22] mb-1.5">
                  Or write a custom message
                </label>
                <textarea id="appointments-doctormissedconsultpanel-or-write-a-custom-messag"
                  rows={3}
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  placeholder="e.g. Busy in emergency clinic round — please reschedule for tomorrow."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-[#1D1F22] focus:outline-none focus:ring-2 focus:ring-rose-200"
                />
              </div>

              <button
                type="button"
                disabled={sending}
                onClick={handleSendReason}
                className="w-full py-3 rounded-full text-xs sm:text-sm font-semibold text-white shadow-md hover:opacity-95 transition-all cursor-pointer disabled:opacity-60"
                style={{
                  background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)",
                }}
              >
                {sending ? "Sending..." : "Send Reason to Patient"}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Free WebRTC Video Call Modal */}
      <AnimatePresence>
        {activeCallAppt && (
          <ConsultationVideoRoom
            appointmentId={activeCallAppt.id}
            role="doctor"
            localName={getSession()?.name || "Doctor"}
            remoteName={activeCallAppt.patient.name}
            onClose={() => setActiveCallAppt(null)}
            onCallUpdated={onUpdated}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
