"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  MessageSquareText,
  Send,
  Video,
  X,
} from "lucide-react";
import { getSession, getAuthHeaders } from "@/lib/auth";
import ConsultationVideoRoom from "@/components/appointments/ConsultationVideoRoom";
import {
  evaluateAppointmentAttendance,
  JOIN_EARLY_MINUTES,
  parseSlotLabel,
  PATIENT_MISSED_FINE_INR,
  PATIENT_MISSED_REASON_PRESETS,
  sortSlotLabels,
  type EvaluatedAttendance,
} from "@/lib/appointmentAttendance";
import { useI18n } from "@/lib/i18n/I18nProvider";
import SafetyText from "@/components/i18n/SafetyText";

export interface PatientApptItem {
  id: string;
  doctorId?: string;
  doctorName: string;
  doctorSpecialty: string;
  scheduledAt: string;
  type: "online" | "offline";
  status: string;
  notes?: string;
}

const TIME_SLOTS = [
  { label: "10:00 AM", hour: 10, min: 0 },
  { label: "11:30 AM", hour: 11, min: 30 },
  { label: "02:30 PM", hour: 14, min: 30 },
  { label: "04:30 PM", hour: 16, min: 30 },
  { label: "06:00 PM", hour: 18, min: 0 },
];

export default function PatientMissedConsultBanner({
  onUpdated,
}: {
  onUpdated?: () => void;
}) {
  const { t, tv, te, formatDate } = useI18n();
  const [appointments, setAppointments] = useState<PatientApptItem[]>([]);
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    appt: PatientApptItem;
    evalInfo: EvaluatedAttendance;
  } | null>(null);
  const [dayOffset, setDayOffset] = useState(1);
  const [slotIdx, setSlotIdx] = useState(0);
  /** The time this screen is drawn for; refreshed by a timer. */
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string>("");
  const [toast, setToast] = useState<{ text: string; failed?: boolean } | null>(null);
  const [reasonError, setReasonError] = useState("");
  const [activeCallAppt, setActiveCallAppt] = useState<PatientApptItem | null>(null);
  const [reasonTarget, setReasonTarget] = useState<PatientApptItem | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(PATIENT_MISSED_REASON_PRESETS[0]);
  const [customReason, setCustomReason] = useState<string>("");
  const [sendingReason, setSendingReason] = useState(false);
  const [doctorSlots, setDoctorSlots] = useState<Array<{ label: string; hour: number; min: number }>>(
    TIME_SLOTS
  );

  useEffect(() => {
    let active = true;
    const docId = rescheduleTarget?.appt?.doctorId;
    if (!docId) {
      void Promise.resolve().then(() => {
        if (active) setDoctorSlots(TIME_SLOTS);
      });
      return () => {
        active = false;
      };
    }
    fetch(`/api/doctor/profile?id=${encodeURIComponent(docId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        const raw = json?.doctor?.scheduleSlots;
        if (Array.isArray(raw) && raw.length > 0) {
          const parsed = sortSlotLabels(raw)
            .map((s) => parseSlotLabel(s))
            .filter((x): x is NonNullable<typeof x> => x !== null)
            .map((x) => ({ label: x.label, hour: x.hour, min: x.min }));
          if (parsed.length > 0) {
            setDoctorSlots(parsed);
            setSlotIdx(0);
            return;
          }
        }
        setDoctorSlots(TIME_SLOTS);
      })
      .catch(() => {
        if (active) setDoctorSlots(TIME_SLOTS);
      });
    return () => {
      active = false;
    };
  }, [rescheduleTarget?.appt?.doctorId]);

  const loadAppointments = useCallback(async () => {
    const session = getSession();
    if (!session?.id || session.role !== "patient") return;
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      const res = await fetch(
        `/api/appointments?patientId=${encodeURIComponent(session.id)}`,
        { headers, cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.appointments)) {
        setAppointments(data.appointments);
      }
    } catch {
      // ignore network error
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadAppointments);
    const timer = window.setInterval(() => void loadAppointments(), 60000);
    const clock = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(clock);
    };
  }, [loadAppointments]);

  const missedItems = appointments
    .map((appt) => ({
      appt,
      evalInfo: evaluateAppointmentAttendance({
        scheduledAt: appt.scheduledAt,
        status: appt.status,
        notes: appt.notes,
        nowMs,
      }),
    }))
    .filter((item) => item.evalInfo.isMissed && item.appt.type !== "offline");

  const activeConsults = appointments.filter((appt) => {
    if (appt.status === "completed" || appt.status === "cancelled") return false;
    const evalInfo = evaluateAppointmentAttendance({
      scheduledAt: appt.scheduledAt,
      status: appt.status,
      notes: appt.notes,
      nowMs,
    });
    // A past in-clinic visit leaves the list after two hours; its attendance is not tracked here.
    if (appt.type === "offline") return evalInfo.minutesPastScheduled < 120;
    return !evalInfo.isMissed;
  });

  const handleCancelConsult = async (apptId: string, doctorName: string) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: await getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ appointmentId: apptId, action: "cancel" }),
      });
      if (res.ok) {
        setToast({ text: t("miss.cancelled", { doctor: doctorName }) });
        await loadAppointments();
        onUpdated?.();
      } else {
        setToast({ text: t("miss.e_cancel"), failed: true });
      }
    } catch {
      setToast({ text: t("miss.e_cancel"), failed: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinConsult = async (appt: PatientApptItem) => {
    setActiveCallAppt(appt);
    try {
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: await getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ appointmentId: appt.id, action: "join_patient" }),
      });
      if (res.ok) {
        await loadAppointments();
        onUpdated?.();
      }
    } catch {
      // ignore
    }
  };

  const isSlotPast = (offset: number, slot: { hour: number; min: number }, at: number) => {
    if (offset > 0) return false;
    const candidate = new Date(at);
    candidate.setDate(candidate.getDate() + offset);
    candidate.setHours(slot.hour, slot.min, 0, 0);
    return candidate.getTime() <= at + 5 * 60 * 1000;
  };

  const handleSendPatientReason = async () => {
    if (!reasonTarget) return;
    const finalReason = customReason.trim() || selectedReason;
    if (!finalReason) return;

    setReasonError("");
    setSendingReason(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: await getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          appointmentId: reasonTarget.id,
          action: "patient_missed_reason",
          reason: finalReason,
        }),
      });
      if (res.ok) {
        setToast({ text: t("miss.reason_saved", { doctor: reasonTarget.doctorName }) });
        setReasonTarget(null);
        setCustomReason("");
        await loadAppointments();
        onUpdated?.();
      } else {
        setReasonError(t("miss.e_reason"));
      }
    } catch {
      setReasonError(t("miss.e_reason"));
    } finally {
      setSendingReason(false);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleTarget) return;
    const slot = doctorSlots[slotIdx] || doctorSlots[0];
    // Check against the real time, not the last clock tick.
    if (isSlotPast(dayOffset, slot, Date.now())) {
      setModalError(t("miss.e_past"));
      return;
    }
    setModalError("");
    setSubmitting(true);
    try {
      const d = new Date();
      d.setDate(d.getDate() + dayOffset);
      d.setHours(slot.hour, slot.min, 0, 0);

      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: await getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          appointmentId: rescheduleTarget.appt.id,
          action: "reschedule",
          newScheduledAt: d.toISOString(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setToast({ text: t("miss.moved", { doctor: rescheduleTarget.appt.doctorName }) });
        setRescheduleTarget(null);
        await loadAppointments();
        onUpdated?.();
      } else {
        setModalError(te(json?.error, "miss.e_slot"));
      }
    } catch {
      setModalError(t("common.e_network"));
    } finally {
      setSubmitting(false);
    }
  };

  if (missedItems.length === 0 && activeConsults.length === 0 && !toast) {
    return null;
  }

  return (
    <div className="space-y-3 mb-5">
      {toast && (
        <div role={toast.failed ? "alert" : "status"} className="p-3.5 rounded-2xl bg-white border border-slate-300 text-xs font-semibold text-[#1D1F22] flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Consultations (Join, Cancel & Reschedule enabled once meeting time starts) */}
      {activeConsults.map((appt) => {
        const evalInfo = evaluateAppointmentAttendance({
          scheduledAt: appt.scheduledAt,
          status: appt.status,
          notes: appt.notes,
          nowMs,
        });
        const meetingStarted = new Date(appt.scheduledAt).getTime() <= nowMs;
        const canJoin =
          appt.type !== "offline" && !evalInfo.patientJoined && evalInfo.minutesPastScheduled >= -JOIN_EARLY_MINUTES;

        return (
          <div
            key={`active-${appt.id}`}
            className="rounded-2xl bg-sky-50 border border-sky-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center flex-shrink-0">
                <Video className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#1D1F22]">
                  {evalInfo.doctorJoined
                    ? t("miss.waiting", { doctor: appt.doctorName })
                    : meetingStarted
                      ? t("miss.active", { doctor: appt.doctorName })
                      : `${t("dash.upcoming")} — ${appt.doctorName}`}
                </p>
                <p className="text-[11px] text-[#545B61]">
                  {meetingStarted && appt.type !== "offline" ? t("miss.started") : null}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
              {canJoin && (
                <button
                  type="button"
                  onClick={() => handleJoinConsult(appt)}
                  className="px-4 py-2 rounded-full bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {t("miss.join")}
                </button>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  setRescheduleTarget({
                    appt,
                    evalInfo: {
                      ...evalInfo,
                      missedBy: evalInfo.doctorJoined && !evalInfo.patientJoined ? "patient" : null,
                      fineRequiredInr:
                        evalInfo.doctorJoined && !evalInfo.patientJoined
                          ? PATIENT_MISSED_FINE_INR
                          : 0,
                    },
                  })
                }
                title={t("miss.resched")}
                className="px-3.5 py-2 rounded-full bg-white border border-slate-200 text-[#1D1F22] text-xs font-semibold hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {t("miss.resched")}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleCancelConsult(appt.id, appt.doctorName)}
                title={t("miss.cancel")}
                className="px-3.5 py-2 rounded-full bg-rose-50 border border-rose-200 text-[#C8161F] text-xs font-semibold hover:bg-rose-100 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {t("miss.cancel")}
              </button>
            </div>
          </div>
        );
      })}

      {/* Missed Consultation Alerts */}
      {missedItems.map(({ appt, evalInfo }) => {
        const isPatientFault = evalInfo.missedBy === "patient";
        return (
          <motion.div
            key={appt.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-2xl p-4 sm:p-5 border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
              isPatientFault
                ? "bg-rose-50/90 border-rose-200"
                : "bg-amber-50/90 border-amber-200"
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isPatientFault
                    ? "bg-rose-100 text-[#C8161F]"
                    : "bg-amber-100 text-amber-700"
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-[#1D1F22]">
                    {isPatientFault
                      ? t("miss.missed", { doctor: appt.doctorName })
                      : t("miss.unavailable", { doctor: appt.doctorName })}
                  </span>
                  {!isPatientFault && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-200 text-amber-900">
                      {t("miss.free")}
                    </span>
                  )}
                </div>

                {isPatientFault ? (
                  <div className="space-y-1">
                    <p className="text-xs text-[#545B61]">
                      {t("miss.passed", {
                        time: formatDate(appt.scheduledAt, {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                      })}{" "}
                      <SafetyText k="safety.missed_fee" />
                    </p>
                    {evalInfo.patientReason && (
                      <div className="text-xs text-rose-950 flex items-start gap-1.5">
                        <MessageSquareText className="w-3.5 h-3.5 mt-0.5 text-[#E3202B] flex-shrink-0" />
                        <span>
                          <strong>{t("miss.sent", { doctor: appt.doctorName })}</strong> {tv(evalInfo.patientReason)}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-amber-950 flex items-start gap-1.5">
                    <MessageSquareText className="w-3.5 h-3.5 mt-0.5 text-amber-700 flex-shrink-0" />
                    <span>
                      <strong>{t("miss.doc_reason")}</strong>{" "}
                      {evalInfo.doctorReason || t("miss.doc_late")}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
              {isPatientFault && (
                <button
                  type="button"
                  onClick={() => {
                    setReasonTarget(appt);
                    setSelectedReason(evalInfo.patientReason || PATIENT_MISSED_REASON_PRESETS[0]);
                    setCustomReason("");
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#1D1F22] hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{evalInfo.patientReason ? t("miss.reason_update") : t("miss.reason_send")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setRescheduleTarget({ appt, evalInfo })}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold text-white shadow-xs hover:opacity-95 transition-all cursor-pointer"
                style={{
                  background: isPatientFault
                    ? "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)"
                    : "#1D1F22",
                }}
              >
                <CalendarClock className="w-4 h-4" />
                <span>
                  {isPatientFault
                    ? t("miss.resched")
                    : t("miss.resched_free")}
                </span>
              </button>
            </div>
          </motion.div>
        );
      })}

      {/* Reschedule Modal */}
      <AnimatePresence>
        {rescheduleTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="dialog-overlay z-50 bg-slate-900/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={t("miss.title")}
          >
            <DialogBehavior onClose={() => setRescheduleTarget(null)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white rounded-[28px] max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-[#1D1F22]">
                    {t("miss.title")}
                  </h3>
                  <p className="text-xs text-[#545B61]">
                    {rescheduleTarget.appt.doctorName} ·{" "}
                    {tv(rescheduleTarget.appt.doctorSpecialty)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  aria-label={t("common.close")}
                  className="flex-shrink-0 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Day Picker */}
              <div>
                <p className="text-xs font-semibold text-[#1D1F22] mb-2">{t("miss.day")}</p>
                <div className="grid grid-cols-5 gap-2">
                  {[0, 1, 2, 3, 4].map((offset) => {
                    const dt = new Date(nowMs);
                    dt.setDate(dt.getDate() + offset);
                    const active = dayOffset === offset;
                    return (
                      <button
                        key={offset}
                        type="button"
                        onClick={() => {
                          setDayOffset(offset);
                          setModalError("");
                          if (isSlotPast(offset, doctorSlots[slotIdx] || doctorSlots[0], nowMs)) {
                            const nextAvail = doctorSlots.findIndex((s) => !isSlotPast(offset, s, nowMs));
                            if (nextAvail >= 0) setSlotIdx(nextAvail);
                          }
                        }}
                        className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                          active
                            ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                            : "bg-slate-50 text-[#1D1F22] border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        <div className="text-[11px] opacity-75">
                          {offset === 0 ? t("book.today") : formatDate(dt, { weekday: "short" })}
                        </div>
                        <div className="text-xs font-bold">{dt.getDate()}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Picker */}
              <div>
                <p className="text-xs font-semibold text-[#1D1F22] mb-2">{t("miss.time")}</p>
                <div className="flex flex-wrap gap-2">
                  {doctorSlots.map((slot, idx) => {
                    const past = isSlotPast(dayOffset, slot, nowMs);
                    return (
                      <button
                        key={slot.label}
                        type="button"
                        disabled={past}
                        onClick={() => {
                          setSlotIdx(idx);
                          setModalError("");
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                          past
                            ? "bg-slate-100 text-slate-300 border-slate-100 cursor-not-allowed line-through"
                            : slotIdx === idx
                            ? "bg-[#E3202B] text-white border-[#E3202B] cursor-pointer"
                            : "bg-slate-50 text-[#545B61] border-slate-200 hover:bg-slate-100 cursor-pointer"
                        }`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {modalError && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#C8161F]">
                  {modalError}
                </div>
              )}

              {/* Fine Summary */}
              {rescheduleTarget.evalInfo.missedBy === "patient" ? (
                <p className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-[#1D1F22]">
                  <SafetyText k="safety.missed_fee" />
                </p>
              ) : (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-800">
                    {t("miss.free")}
                  </span>
                  <span className="text-base font-bold text-emerald-700">₹0</span>
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmReschedule}
                className="w-full py-3 rounded-full text-xs sm:text-sm font-semibold text-white shadow-md hover:opacity-95 transition-all cursor-pointer disabled:opacity-60"
                style={{
                  background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)",
                }}
              >
                {submitting
                  ? t("miss.resched_ing")
                  : rescheduleTarget.evalInfo.missedBy === "patient"
                  ? t("miss.resched")
                  : t("miss.confirm_free")}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Patient Missed Reason Modal */}
      <AnimatePresence>
        {reasonTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="dialog-overlay z-50 bg-slate-900/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={t("miss.notify")}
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
                  <h3 className="text-lg font-bold text-[#1D1F22]">{t("miss.notify")}</h3>
                  <p className="text-xs text-[#545B61]">
                    {t("miss.notify_d", { doctor: reasonTarget.doctorName })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReasonTarget(null)}
                  aria-label={t("common.close")}
                  className="flex-shrink-0 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#1D1F22]">{t("miss.quick")}</p>
                <div className="flex flex-wrap gap-2">
                  {PATIENT_MISSED_REASON_PRESETS.map((preset) => (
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
                      {tv(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="appointments-patientmissedconsultbanner-or-write-a-custom-reason" className="block text-xs font-semibold text-[#1D1F22] mb-1.5">
                  {t("miss.custom")}
                </label>
                <textarea id="appointments-patientmissedconsultbanner-or-write-a-custom-reason"
                  rows={3}
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-[#1D1F22] focus:outline-none focus:ring-2 focus:ring-rose-200"
                />
              </div>

              {reasonError && (
                <p role="alert" className="text-xs font-semibold text-[#C8161F]">
                  {reasonError}
                </p>
              )}

              <button
                type="button"
                disabled={sendingReason}
                onClick={handleSendPatientReason}
                className="w-full py-3 rounded-full text-xs sm:text-sm font-semibold text-white shadow-md hover:opacity-95 transition-all cursor-pointer disabled:opacity-60"
                style={{
                  background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)",
                }}
              >
                {sendingReason ? t("common.sending") : t("miss.reason_send")}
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
            role="patient"
            localName={getSession()?.name || t("common.patient")}
            remoteName={activeCallAppt.doctorName}
            onClose={() => setActiveCallAppt(null)}
            onCallUpdated={() => {
              void loadAppointments();
              onUpdated?.();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
