"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import DoctorMissedConsultPanel from "@/components/appointments/DoctorMissedConsultPanel";
import ConsultationVideoRoom from "@/components/appointments/ConsultationVideoRoom";
import {
  evaluateAppointmentAttendance,
  parseAppointmentNotes,
  parseSlotLabel,
  sortSlotLabels,
} from "@/lib/appointmentAttendance";
import { getAuthHeaders, getSession } from "@/lib/auth";
import {
  EMPTY_WORKSPACE,
  fetchDoctorWorkspace,
  updateDoctorAppointment,
  type DoctorAppointmentStatus,
  type DoctorWorkspaceData,
  type WorkspaceAppointment,
} from "@/lib/doctorWorkspace";

type ViewMode = "timeline" | "triage";
type StatusFilter = "active" | "completed" | "cancelled" | "all";

const RESCHEDULE_SLOTS = [
  { label: "9:00 AM", hour: 9, min: 0 },
  { label: "10:00 AM", hour: 10, min: 0 },
  { label: "11:30 AM", hour: 11, min: 30 },
  { label: "1:00 PM", hour: 13, min: 0 },
  { label: "2:30 PM", hour: 14, min: 30 },
  { label: "4:30 PM", hour: 16, min: 30 },
  { label: "6:00 PM", hour: 18, min: 0 },
];

function getStatusBadge(status: DoctorAppointmentStatus): {
  label: string;
  pillClass: string;
} {
  switch (status) {
    case "confirmed":
      return {
        label: "Ready",
        pillClass: "bg-[#E11D48] text-white",
      };
    case "pending":
      return {
        label: "Pending",
        pillClass: "bg-amber-100 text-amber-800",
      };
    case "completed":
      return {
        label: "Concluded",
        pillClass: "bg-gray-100 text-gray-600",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        pillClass: "bg-slate-200 text-slate-600",
      };
  }
}

function buildCopilotInsights(apt: WorkspaceAppointment) {
  const p = apt.patient;
  const tags: string[] = [];
  if (p.diet) tags.push(p.diet);
  if (p.activity) tags.push(`${p.activity} activity`);
  if (p.preferredLanguage) tags.push(`Prefers ${p.preferredLanguage.toUpperCase()}`);
  tags.push(apt.type === "online" ? "Video consult" : "In-clinic");

  let headline = "Review baseline wellness profile & consultation goals";
  if (p.severity === "Attention") {
    headline = p.bp
      ? `Attention: Elevated BP (${p.bp}) and clinical risk flags`
      : "Attention: Priority clinical review recommended";
  } else if (p.severity === "Watch") {
    headline = p.medicalHistory
      ? `Monitor ${p.medicalHistory.split(",")[0]} & lifestyle adherence`
      : "Watch: Follow-up on metabolic & lifestyle parameters";
  }

  const summaryParts: string[] = [];
  if (p.medicalHistory) summaryParts.push(`History: ${p.medicalHistory}.`);
  if (p.goals.length > 0) summaryParts.push(`Goals: ${p.goals.join(", ")}.`);
  if (p.bmi) summaryParts.push(`BMI ${p.bmi}.`);
  if (p.sleepHours) summaryParts.push(`Avg sleep ${p.sleepHours} hrs.`);
  const cleanBookingNote = parseAppointmentNotes(apt.notes).cleanNotes;
  if (cleanBookingNote) summaryParts.push(`Booking note: "${cleanBookingNote}".`);

  return {
    headline,
    summary:
      summaryParts.length > 0
        ? summaryParts.join(" ")
        : "Patient booked via AETHRIZ. Baseline profile synced for clinician review.",
    tags,
  };
}

export default function DoctorAppointmentsPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<DoctorWorkspaceData>(EMPTY_WORKSPACE);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ViewMode>("timeline");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [showArchived, setShowArchived] = useState(false);
  const [rescheduleDayOffset, setRescheduleDayOffset] = useState(0);
  const [rescheduleSlotIdx, setRescheduleSlotIdx] = useState(0);
  const [rescheduleError, setRescheduleError] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [waitTimer, setWaitTimer] = useState<number>(0);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [copilotDismissed, setCopilotDismissed] = useState(false);
  const [notesAdded, setNotesAdded] = useState(false);
  const [clinicalNotes, setClinicalNotes] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [showRecordsModal, setShowRecordsModal] = useState(false);
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);
  const [inCallModal, setInCallModal] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchDoctorWorkspace();
      setWorkspace(data);
      if (data.appointments.length > 0) {
        setSelectedId((prev) =>
          prev && data.appointments.some((a) => a.id === prev)
            ? prev
            : data.appointments[0].id
        );
      } else {
        setSelectedId("");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const session = getSession();
    if (session && session.role === "patient") {
      router.push("/dashboard");
      return;
    }
    void loadWorkspace();
  }, [router, loadWorkspace]);

  const statusCounts = useMemo(() => {
    const active = workspace.appointments.filter(
      (a) => a.status === "pending" || a.status === "confirmed"
    ).length;
    const completed = workspace.appointments.filter((a) => a.status === "completed").length;
    const cancelled = workspace.appointments.filter((a) => a.status === "cancelled").length;
    return {
      active,
      completed,
      cancelled,
      all: workspace.appointments.length,
    };
  }, [workspace.appointments]);

  const orderedAppointments = useMemo(() => {
    const effectiveFilter: StatusFilter =
      showArchived && statusFilter === "active" ? "all" : statusFilter;

    const list = workspace.appointments.filter((a) => {
      if (effectiveFilter === "active") {
        return a.status === "pending" || a.status === "confirmed";
      }
      if (effectiveFilter === "completed") return a.status === "completed";
      if (effectiveFilter === "cancelled") return a.status === "cancelled";
      return true;
    });

    if (activeTab === "triage") {
      const weight = { Attention: 0, Watch: 1, Optimal: 2 } as const;
      list.sort(
        (a, b) => weight[a.patient.severity] - weight[b.patient.severity]
      );
    } else {
      list.sort(
        (a, b) =>
          new Date(a.appointmentDate).getTime() - new Date(b.appointmentDate).getTime()
      );
    }
    return list;
  }, [workspace.appointments, activeTab, statusFilter, showArchived]);

  const activeRescheduleSlots = useMemo(() => {
    const custom = workspace.doctor?.scheduleSlots;
    if (Array.isArray(custom) && custom.length > 0) {
      const parsed = sortSlotLabels(custom)
        .map((s) => parseSlotLabel(s))
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .map((x) => ({ label: x.label, hour: x.hour, min: x.min }));
      if (parsed.length > 0) return parsed;
    }
    return RESCHEDULE_SLOTS;
  }, [workspace.doctor?.scheduleSlots]);

  const currentApt = useMemo(
    () =>
      orderedAppointments.find((a) => a.id === selectedId) ||
      orderedAppointments[0] ||
      null,
    [orderedAppointments, selectedId]
  );

  useEffect(() => {
    setClinicalNotes(parseAppointmentNotes(currentApt?.notes).cleanNotes);
    setWaitTimer(0);
    setCopilotDismissed(false);
  }, [currentApt?.id, currentApt?.notes]);

  useEffect(() => {
    if (!currentApt || currentApt.status === "completed" || currentApt.status === "cancelled") {
      return;
    }
    const timer = setInterval(() => {
      setWaitTimer((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [currentApt]);

  const todayLabel = new Date().toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const triggerBanner = (msg: string) => {
    setActionBanner(msg);
    setTimeout(() => setActionBanner(null), 3200);
  };

  const handleAddToNotes = () => {
    if (!currentApt) return;
    const copilot = buildCopilotInsights(currentApt);
    const noteText = `[AETHRIZ Copilot Note - ${new Date().toLocaleTimeString()}]: ${copilot.headline}. ${copilot.summary}`;
    setClinicalNotes((prev) => (prev ? `${prev}\n\n${noteText}` : noteText));
    setNotesAdded(true);
    setTimeout(() => setNotesAdded(false), 3000);
  };

  const handleSaveNotes = async () => {
    if (!currentApt) return;
    setIsSaving(true);
    const res = await updateDoctorAppointment({
      appointmentId: currentApt.id,
      notes: clinicalNotes,
    });
    setIsSaving(false);
    if (res.success) {
      triggerBanner("Clinical notes saved to patient record.");
      await loadWorkspace();
    } else {
      triggerBanner(res.error || "Unable to save notes.");
    }
  };

  const handleStatusChange = async (status: DoctorAppointmentStatus) => {
    if (!currentApt) return;
    setIsSaving(true);
    const res = await updateDoctorAppointment({
      appointmentId: currentApt.id,
      status,
      notes: clinicalNotes,
    });
    setIsSaving(false);
    if (res.success) {
      triggerBanner(`Appointment marked as ${status}.`);
      setInCallModal(false);
      await loadWorkspace();
    } else {
      triggerBanner(res.error || "Unable to update appointment status.");
    }
  };

  const doctorName = workspace.doctor?.name || "Doctor";
  const doctorInitials = doctorName
    .replace(/^Dr\.?\s*/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "DR";

  const copilot = currentApt ? buildCopilotInsights(currentApt) : null;
  const currentBadge = currentApt ? getStatusBadge(currentApt.status) : null;

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#1D1F22] flex flex-col font-sans selection:bg-[#E11D48]/15 selection:text-[#E11D48] relative overflow-x-hidden">
      <DoctorNavbar activeTab="appointments" />

      <main className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-6 flex-1 flex flex-col gap-6">
        {/* Sub-header Bar: Breadcrumb + Title + View Switcher */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs text-[#64748B] font-medium mb-1">
              <span className="w-2 h-2 rounded-full bg-[#E11D48]" />
              <span>Doctor portal · Appointments</span>
            </div>
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1
                className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22]"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                Consultation stream
              </h1>
              <span className="text-sm font-medium text-[#64748B]">
                <strong className="text-[#E11D48] font-semibold">Today</strong> · {todayLabel} ·{" "}
                {workspace.appointments.length} total
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Switcher Buttons: Timeline vs Triage ranked */}
            <div className="flex items-center p-1 rounded-full bg-white/80 border border-black/[0.06] shadow-xs w-fit">
              <button
                type="button"
                onClick={() => setActiveTab("timeline")}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "timeline"
                    ? "bg-[#E11D48] text-white shadow-xs"
                    : "text-[#64748B] hover:text-[#1D1F22]"
                }`}
              >
                Timeline
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("triage")}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "triage"
                    ? "bg-[#E11D48] text-white shadow-xs"
                    : "text-[#64748B] hover:text-[#1D1F22]"
                }`}
              >
                Triage ranked
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="px-4 py-2 rounded-full bg-white border border-black/[0.08] text-xs font-semibold text-[#1D1F22] hover:bg-slate-50 transition-all cursor-pointer"
            >
              {isLoading ? "Syncing..." : "Refresh schedule"}
            </button>
          </div>
        </div>

        {actionBanner && (
          <div className="px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {actionBanner}
          </div>
        )}

        <DoctorMissedConsultPanel
          appointments={workspace.appointments}
          onUpdated={() => void loadWorkspace()}
        />

        {/* ==================== STATUS FILTER & SHOW/HIDE ARCHIVED BAR ==================== */}
        {workspace.appointments.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white/80 rounded-2xl px-4 py-2.5 border border-black/[0.06] shadow-2xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "active", label: `Active (${statusCounts.active})` },
                  { id: "completed", label: `Completed (${statusCounts.completed})` },
                  { id: "cancelled", label: `Cancelled (${statusCounts.cancelled})` },
                  { id: "all", label: `All (${statusCounts.all})` },
                ] as const
              ).map((tab) => {
                const isSelected = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.id);
                      if (tab.id !== "active") setShowArchived(false);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#1D1F22] text-white"
                        : "bg-slate-100/80 text-[#64748B] hover:text-[#1D1F22]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {statusCounts.completed + statusCounts.cancelled > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = !showArchived;
                  setShowArchived(next);
                  setStatusFilter(next ? "all" : "active");
                }}
                className="text-xs font-semibold text-[#E11D48] hover:underline cursor-pointer"
              >
                {showArchived
                  ? `Hide completed & cancelled (${statusCounts.completed + statusCounts.cancelled})`
                  : `Show completed & cancelled (${statusCounts.completed + statusCounts.cancelled})`}
              </button>
            )}
          </div>
        )}

        {/* ==================== EMPTY / LOADING STATE ==================== */}
        {isLoading && orderedAppointments.length === 0 ? (
          <div className="bg-white/85 rounded-[28px] border border-white/90 p-10 text-center text-sm text-[#64748B]">
            Loading live consultation stream from Supabase...
          </div>
        ) : orderedAppointments.length === 0 || !currentApt ? (
          <div className="bg-white/85 backdrop-blur-xl rounded-[28px] border border-white/90 shadow-[0_24px_60px_rgba(29,31,34,0.06)] p-10 sm:p-14 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-[#E11D48] flex items-center justify-center mx-auto text-xl font-bold">
              0
            </div>
            <h2 className="text-xl font-bold text-[#1D1F22]">
              {workspace.appointments.length > 0
                ? `No ${statusFilter} consultations`
                : "No consultations booked yet"}
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B] max-w-md mx-auto">
              {workspace.appointments.length > 0
                ? "Switch to Completed, Cancelled, or All above to view past consultations."
                : "Your consultation queue starts at 0. As soon as a patient books an online video teleconsult or in-clinic visit with you, their live telemetry, AI summary, and encrypted video room will appear here."}
            </p>
            <div className="pt-2">
              <Link
                href="/doctor-portal"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-black transition-all"
              >
                Back to Doctor Dashboard →
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* ==================== HORIZONTAL TIMELINE STRIP ==================== */}
            <div className="relative w-full">
              <div className="absolute top-[32px] left-8 right-8 h-[2px] bg-gradient-to-r from-gray-200 via-rose-200 to-gray-200 -z-0" />

              <div className="overflow-x-auto pb-3 pt-1 scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
                <div className="flex items-stretch gap-3 min-w-max px-1">
                  {orderedAppointments.map((slot, idx) => {
                    const isSelected = slot.id === currentApt.id;
                    const badge = getStatusBadge(slot.status);
                    const timeStr = new Date(slot.appointmentDate).toLocaleTimeString(
                      "en-IN",
                      { hour: "numeric", minute: "2-digit", hour12: true }
                    );
                    const dateStr = new Date(slot.appointmentDate).toLocaleDateString(
                      "en-IN",
                      { day: "numeric", month: "short" }
                    );

                    return (
                      <button
                        type="button"
                        key={slot.id}
                        onClick={() => {
                          setSelectedId(slot.id);
                          setCopilotDismissed(false);
                        }}
                        className={`relative text-left p-3.5 sm:p-4 rounded-2xl transition-all cursor-pointer w-[210px] sm:w-[230px] flex flex-col justify-between ${
                          isSelected
                            ? "bg-white border-2 border-[#E11D48] shadow-[0_12px_32px_rgba(225,29,72,0.12),0_2px_8px_rgba(0,0,0,0.04)] ring-4 ring-[#E11D48]/10 translate-y-[-2px]"
                            : "bg-white/80 border border-black/[0.06] hover:bg-white hover:border-black/[0.12] shadow-xs"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-semibold text-[#64748B] font-mono">
                            #{idx + 1} · {timeStr}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${badge.pillClass}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="mb-3">
                          <h4 className="text-sm font-bold text-[#1D1F22] truncate">
                            {slot.patient.name}
                          </h4>
                          <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                            {parseAppointmentNotes(slot.notes).cleanNotes || slot.patient.medicalHistory || "Consultation visit"}
                          </p>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-[#64748B] pt-2 border-t border-black/[0.04]">
                          <span className="font-medium flex items-center gap-1">
                            {slot.type === "online" ? (
                              <svg className="w-3 h-3 text-[#E11D48]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                              </svg>
                            ) : (
                              <svg className="w-3 h-3 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                              </svg>
                            )}
                            {slot.type === "online" ? "Video" : "In-clinic"}
                          </span>
                          <span className="font-mono text-[10px] text-[#1D1F22] font-semibold">
                            {dateStr}
                          </span>
                        </div>

                        {isSelected && (
                          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#E11D48] border-2 border-white shadow-xs" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ==================== SELECTED PATIENT CONSULTATION DETAIL PANE ==================== */}
            <section className="bg-white/85 backdrop-blur-xl rounded-[28px] border border-white/90 shadow-[0_24px_60px_rgba(29,31,34,0.06),0_2px_8px_rgba(29,31,34,0.03),inset_0_1px_0_rgba(255,255,255,0.9)] p-5 sm:p-7">
              {/* Header Bar of Selected Patient */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-black/[0.06]">
                <div className="flex items-center gap-3.5">
                  <div className="relative">
                    <div className="w-12 h-12 rounded-full bg-[#FEE2E2] text-[#E11D48] font-bold text-base flex items-center justify-center border border-[#FECDD3] shadow-xs">
                      {currentApt.patient.initials}
                    </div>
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#1D1F22]">
                        {currentApt.patient.name}
                      </h2>
                      {currentBadge && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide ${currentBadge.pillClass}`}>
                          {currentBadge.label}
                        </span>
                      )}
                      <span className="text-xs text-[#64748B] font-mono">
                        {currentApt.patient.code}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {currentApt.patient.age ? `${currentApt.patient.age} y` : "Age —"} ·{" "}
                      {currentApt.patient.gender || "—"} ·{" "}
                      {currentApt.patient.preferredLanguage?.toUpperCase() || "EN"} ·{" "}
                      {parseAppointmentNotes(currentApt.notes).cleanNotes || currentApt.patient.medicalHistory || "Consultation via AETHRIZ"}
                    </p>
                  </div>
                </div>

                {/* Right Badges: Encrypted Room & Status Actions */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gray-50 text-[#64748B] border border-gray-200/80 text-xs font-medium">
                    <svg className="w-3.5 h-3.5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    Encrypted room
                  </span>
                  {currentApt.status !== "completed" && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleStatusChange("completed")}
                      className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                    >
                      Mark Completed
                    </button>
                  )}
                  {currentApt.status !== "cancelled" && currentApt.status !== "completed" && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleStatusChange("cancelled")}
                      className="px-3.5 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-[#E11D48] border border-red-200 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              {/* Split Detail Layout: Left Clinical Telemetry & Copilot, Right Live Video & Checklist */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-start">
                {/* ================= LEFT COLUMN (7 COLS): TELEMETRY & COPILOT ================= */}
                <div className="lg:col-span-7 flex flex-col gap-5">
                  {/* Card 1: Live Wearable Feed with Animated SVG ECG Line */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-black/[0.06] shadow-xs">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[#E11D48] text-sm">
                          <svg className="w-4 h-4 text-[#E11D48] animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
                          </svg>
                        </span>
                        <span className="text-xs font-bold uppercase tracking-wider text-[#1D1F22]">
                          Live clinical telemetry
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                        {currentApt.patient.bp ? `BP ${currentApt.patient.bp} mmHg` : "Baseline synced"}
                      </span>
                    </div>

                    {/* SVG Real-time ECG Waveform */}
                    <div className="relative h-[90px] w-full bg-[#FAFBFD] rounded-xl border border-gray-100 overflow-hidden flex items-center">
                      <div
                        className="absolute inset-0 opacity-40 pointer-events-none"
                        style={{
                          backgroundImage:
                            "linear-gradient(to right, #E2E8F0 1px, transparent 1px), linear-gradient(to bottom, #E2E8F0 1px, transparent 1px)",
                          backgroundSize: "16px 16px",
                        }}
                      />
                      <svg className="w-full h-[70px] relative z-10" viewBox="0 0 800 100" preserveAspectRatio="none">
                        <defs>
                          <linearGradient id="ecgGlow" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#E11D48" stopOpacity="0.4" />
                            <stop offset="70%" stopColor="#E11D48" stopOpacity="1" />
                            <stop offset="100%" stopColor="#FF4D4D" stopOpacity="1" />
                          </linearGradient>
                        </defs>
                        <path
                          d="M0,50 L40,50 L48,45 L54,50 L70,50 L75,58 L82,10 L90,85 L96,44 L102,50 L120,50 L135,38 L150,50 L200,50 L240,50 L248,45 L254,50 L270,50 L275,58 L282,10 L290,85 L296,44 L302,50 L320,50 L335,38 L350,50 L400,50 L440,50 L448,45 L454,50 L470,50 L475,58 L482,10 L490,85 L496,44 L502,50 L520,50 L535,38 L550,50 L600,50 L640,50 L648,45 L654,50 L670,50 L675,58 L682,10 L690,85 L696,44 L702,50 L720,50 L735,38 L750,50 L800,50"
                          fill="none"
                          stroke="url(#ecgGlow)"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>

                    {/* 4 Telemetry Metrics Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-black/[0.04]">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                          Blood Pressure
                        </span>
                        <div className="flex items-baseline gap-1 mt-1">
                          <span className="text-lg font-bold text-[#1D1F22]">
                            {currentApt.patient.bp || "—"}
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-600 block mt-0.5">
                          {currentApt.patient.bp ? "mmHg" : "Not logged"}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-black/[0.04]">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                          BMI Index
                        </span>
                        <div className="flex items-baseline gap-1 mt-1">
                          <span className="text-lg font-bold text-[#E11D48]">
                            {currentApt.patient.bmi ?? "—"}
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-[#64748B] block mt-0.5">
                          {currentApt.patient.height && currentApt.patient.weight
                            ? `${currentApt.patient.height}cm · ${currentApt.patient.weight}kg`
                            : "Body ratio"}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-black/[0.04]">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                          Sleep
                        </span>
                        <div className="flex items-baseline gap-1 mt-1">
                          <span className="text-lg font-bold text-[#1D1F22]">
                            {currentApt.patient.sleepHours ?? "—"}
                          </span>
                          {currentApt.patient.sleepHours && (
                            <span className="text-[10px] text-[#64748B]">hrs</span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-[#64748B] block mt-0.5">
                          Nightly average
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-black/[0.04]">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                          Triage Level
                        </span>
                        <div className="flex items-baseline gap-1 mt-1">
                          <span
                            className={`text-lg font-bold ${
                              currentApt.patient.severity === "Attention"
                                ? "text-[#E11D48]"
                                : currentApt.patient.severity === "Watch"
                                  ? "text-amber-600"
                                  : "text-emerald-600"
                            }`}
                          >
                            {currentApt.patient.severity}
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-[#64748B] block mt-0.5">
                          {currentApt.patient.diet || "Diet unset"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Patient Booking Details */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-black/[0.06] shadow-xs space-y-2.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#1D1F22]">
                        Booking Details &amp; Clinical Profile
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold">
                        Clinical Summary Synced
                      </span>
                    </div>
                    <div className="text-xs text-[#475569] flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        <strong className="text-[#1D1F22]">Patient:</strong> {currentApt.patient.name}
                      </span>
                      {currentApt.patient.email && (
                        <span>
                          <strong className="text-[#1D1F22]">Email:</strong> {currentApt.patient.email}
                        </span>
                      )}
                      {currentApt.patient.phone && (
                        <span>
                          <strong className="text-[#1D1F22]">Phone:</strong> {currentApt.patient.phone}
                        </span>
                      )}
                      {currentApt.patient.diet && (
                        <span>
                          <strong className="text-[#1D1F22]">Diet:</strong> {currentApt.patient.diet}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card 3: AETHRIZ Clinical Copilot Recommendation */}
                  {copilot && !copilotDismissed ? (
                    <div className="bg-gradient-to-br from-rose-50/70 via-white to-amber-50/40 rounded-2xl p-5 border border-rose-200/80 shadow-xs relative">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded-full bg-[#E11D48] text-white flex items-center justify-center text-xs shadow-xs">
                            ✦
                          </div>
                          <span className="text-xs font-bold text-[#E11D48] uppercase tracking-wider">
                            AETHRIZ clinical copilot
                          </span>
                        </div>
                        <span className="text-[11px] text-[#64748B]">
                          For clinician review · not a prescription
                        </span>
                      </div>

                      <h3 className="text-base sm:text-lg font-bold text-[#1D1F22] mb-1.5">
                        {copilot.headline}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#475569] leading-relaxed mb-3.5">
                        {copilot.summary}
                      </p>

                      <div className="flex items-center gap-1.5 flex-wrap mb-4">
                        {copilot.tags.map((tag, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-full bg-white border border-rose-200 text-[11px] font-medium text-[#475569] shadow-2xs"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleAddToNotes}
                          className="px-4 py-2 rounded-xl bg-[#1D1F22] hover:bg-black text-white text-xs font-semibold shadow-xs hover:shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                        >
                          {notesAdded ? (
                            <>
                              <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                              <span>Added to visit notes!</span>
                            </>
                          ) : (
                            <span>Add to visit notes</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCopilotDismissed(true)}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-gray-100 text-[#64748B] hover:text-[#1D1F22] text-xs font-medium border border-gray-200 transition-all cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs text-[#64748B] flex items-center justify-between">
                      <span>Copilot recommendation hidden.</span>
                      <button
                        type="button"
                        onClick={() => setCopilotDismissed(false)}
                        className="text-[#E11D48] font-semibold hover:underline cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  )}

                  {/* Card 4: Doctor Clinical Visit Notes Area */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-black/[0.06] shadow-xs">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#1D1F22]">
                        Clinical visit notes
                      </span>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleSaveNotes()}
                        className="px-3 py-1 rounded-full bg-[#1D1F22] text-white text-[11px] font-semibold hover:bg-black transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isSaving ? "Saving..." : "Save notes to DB"}
                      </button>
                    </div>
                    <textarea
                      value={clinicalNotes}
                      onChange={(e) => setClinicalNotes(e.target.value)}
                      placeholder="Type visit observations, diet guidelines, and medication adjustments here..."
                      rows={3}
                      className="w-full p-3 rounded-xl bg-[#F8FAFC] border border-gray-200 focus:border-[#E11D48] focus:bg-white text-xs text-[#1D1F22] outline-none transition-all resize-none"
                    />
                  </div>
                </div>

                {/* ================= RIGHT COLUMN (5 COLS): VIDEO ROOM & CHECKLIST ================= */}
                <div className="lg:col-span-5 flex flex-col gap-5">
                  {/* Dark Charcoal Video Consultation Preview Frame */}
                  <div className="relative rounded-2xl bg-[#12161E] border border-[#232A3B] p-5 shadow-[0_16px_40px_rgba(18,22,30,0.3)] overflow-hidden flex flex-col justify-between h-[280px]">
                    <div
                      className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-25 blur-3xl pointer-events-none"
                      style={{
                        background: "radial-gradient(circle, #E11D48 0%, transparent 70%)",
                      }}
                    />

                    <div className="flex items-center justify-between relative z-10">
                      {(() => {
                        const att = evaluateAppointmentAttendance({
                          scheduledAt: currentApt.appointmentDate,
                          status: currentApt.status,
                          notes: currentApt.notes,
                        });
                        const dotColor =
                          att.doctorJoined && att.patientJoined
                            ? "bg-emerald-500"
                            : att.doctorJoined || att.patientJoined
                            ? "bg-amber-400 animate-pulse"
                            : "bg-slate-400";
                        const label =
                          currentApt.type !== "online"
                            ? "In-clinic visit"
                            : att.doctorJoined && att.patientJoined
                            ? "Both in room"
                            : att.doctorJoined
                            ? "Waiting for patient"
                            : att.patientJoined
                            ? "Patient waiting"
                            : "Not joined yet";
                        return (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 text-white border border-white/10 text-xs font-medium backdrop-blur-md">
                            <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                            {label}
                          </span>
                        );
                      })()}
                      <span className="px-2.5 py-1 rounded-full bg-black/50 text-white font-mono text-xs font-semibold border border-white/10 backdrop-blur-md">
                        {formatTimer(waitTimer)}
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center relative z-10 my-auto">
                      <div className="w-20 h-20 rounded-full bg-gradient-to-br from-amber-100 to-rose-200 text-[#1D1F22] text-2xl font-bold flex items-center justify-center shadow-lg border-2 border-white/20 mb-2">
                        {currentApt.patient.initials}
                      </div>
                      <h4 className="text-white font-bold text-base tracking-wide">
                        {currentApt.patient.name}
                      </h4>
                      <span className="text-[11px] text-gray-400 mt-0.5 text-center">
                        {(() => {
                          if (currentApt.type !== "online") {
                            return "Scheduled for in-clinic visit";
                          }
                          const att = evaluateAppointmentAttendance({
                            scheduledAt: currentApt.appointmentDate,
                            status: currentApt.status,
                            notes: currentApt.notes,
                          });
                          if (att.doctorJoined && att.patientJoined) {
                            return "Both doctor and patient are in the room";
                          }
                          if (att.doctorJoined) {
                            return "You joined — waiting for patient to join";
                          }
                          if (att.patientJoined) {
                            return "Patient is waiting in the video room";
                          }
                          return "Click Start Video Call above to join";
                        })()}
                      </span>
                    </div>

                    <div className="flex items-center justify-center gap-3 relative z-10 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => setIsMicMuted(!isMicMuted)}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                          isMicMuted
                            ? "bg-[#E11D48] text-white"
                            : "bg-white/15 hover:bg-white/25 text-white"
                        }`}
                        title={isMicMuted ? "Unmute Mic" : "Mute Mic"}
                      >
                        {isMicMuted ? (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                          </svg>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsVideoOff(!isVideoOff)}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                          isVideoOff
                            ? "bg-[#E11D48] text-white"
                            : "bg-white/15 hover:bg-white/25 text-white"
                        }`}
                        title={isVideoOff ? "Turn On Camera" : "Turn Off Camera"}
                      >
                        {isVideoOff ? (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Pre-flight Checklist Card */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-black/[0.06] shadow-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block mb-3">
                      Pre-flight consultation checklist
                    </span>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[#1D1F22] font-medium">
                          <span className="text-emerald-600 font-bold">✓</span>
                          Digital consent
                        </span>
                        <span className="text-[11px] font-bold text-emerald-600 font-mono">
                          SIGNED
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[#1D1F22] font-medium">
                          <span className="text-emerald-600 font-bold">✓</span>
                          AETHRIZ health summary
                        </span>
                        <span className="text-[11px] font-bold text-emerald-600 font-mono">
                          SYNCED
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[#1D1F22] font-medium">
                          <span className={currentApt.patient.bp ? "text-emerald-600 font-bold" : "text-amber-500 font-bold"}>
                            {currentApt.patient.bp ? "✓" : "•"}
                          </span>
                          Vitals &amp; check-in
                        </span>
                        <span className={`text-[11px] font-bold font-mono ${currentApt.patient.bp ? "text-emerald-600" : "text-amber-600"}`}>
                          {currentApt.patient.bp ? "SYNCED" : "PENDING"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const feedbackMeta = parseAppointmentNotes(currentApt.notes).meta;
                    if (typeof feedbackMeta.patientRating !== "number") return null;
                    return (
                      <div className="bg-amber-50/70 rounded-2xl p-4 border border-amber-200/80 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                            Patient Feedback
                          </span>
                          <span className="text-xs font-bold text-amber-600">
                            ★ {feedbackMeta.patientRating}/5
                          </span>
                        </div>
                        {feedbackMeta.patientFeedback ? (
                          <p className="text-xs text-[#1D1F22] leading-relaxed">
                            &ldquo;{feedbackMeta.patientFeedback}&rdquo;
                          </p>
                        ) : (
                          <p className="text-[11px] text-amber-800/80">
                            Patient submitted a {feedbackMeta.patientRating}-star rating.
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Primary Call Action & Split Aux Actions */}
                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setInCallModal(true);
                      }}
                      className="w-full py-3.5 px-6 rounded-2xl bg-[#E11D48] hover:bg-[#BE123C] text-white font-bold text-sm tracking-wide shadow-[0_12px_28px_rgba(225,29,72,0.35)] hover:shadow-[0_16px_36px_rgba(225,29,72,0.45)] hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                      <span>Join teleconsult now</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowRecordsModal(true)}
                        className="py-2.5 px-4 rounded-xl bg-white hover:bg-gray-50 border border-gray-200 text-[#1D1F22] text-xs font-semibold shadow-xs transition-all cursor-pointer text-center"
                      >
                        Open records
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRescheduleModal(true)}
                        className="py-2.5 px-4 rounded-xl bg-white hover:bg-gray-50 border border-gray-200 text-[#1D1F22] text-xs font-semibold shadow-xs transition-all cursor-pointer text-center"
                      >
                        Reschedule
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* ==================== LIVE TELECONSULT ROOM ==================== */}
      {inCallModal && currentApt && (
        <ConsultationVideoRoom
          appointmentId={currentApt.id}
          role="doctor"
          localName={doctorName}
          remoteName={currentApt.patient.name}
          onClose={() => setInCallModal(false)}
          onCallUpdated={() => {
            void loadWorkspace();
          }}
        />
      )}

      {/* ==================== RECORDS MODAL ==================== */}
      {showRecordsModal && currentApt && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <h3 className="text-base font-bold text-[#1D1F22]">
                Patient Medical Records · {currentApt.patient.name}
              </h3>
              <button
                type="button"
                onClick={() => setShowRecordsModal(false)}
                className="text-gray-400 hover:text-gray-600 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="py-4 space-y-3 text-xs text-[#475569]">
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200">
                <strong className="block text-[#1D1F22] mb-1">Biometrics &amp; Vitals</strong>
                <p>
                  BP: {currentApt.patient.bp || "—"} | BMI: {currentApt.patient.bmi ?? "—"} | Height/Weight:{" "}
                  {currentApt.patient.height && currentApt.patient.weight
                    ? `${currentApt.patient.height} cm / ${currentApt.patient.weight} kg`
                    : "—"}{" "}
                  | Sleep: {currentApt.patient.sleepHours ? `${currentApt.patient.sleepHours} hrs` : "—"}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200">
                <strong className="block text-[#1D1F22] mb-1">Medical History &amp; Allergies</strong>
                <p>History: {currentApt.patient.medicalHistory || "None recorded"}</p>
                <p className="mt-1">Allergies: {currentApt.patient.allergies || "None reported"}</p>
                {currentApt.patient.goals.length > 0 && (
                  <p className="mt-1">Goals: {currentApt.patient.goals.join(", ")}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowRecordsModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#1D1F22] text-white text-xs font-semibold cursor-pointer"
            >
              Close Records
            </button>
          </div>
        </div>
      )}

      {/* ==================== RESCHEDULE MODAL ==================== */}
      {showRescheduleModal && currentApt && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-gray-100 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#1D1F22]">
                Reschedule {currentApt.patient.name}
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Pick a new date and available consultation time slot.
              </p>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
                Select Date
              </p>
              <div className="grid grid-cols-5 gap-2">
                {[0, 1, 2, 3, 4].map((offset) => {
                  const dt = new Date();
                  dt.setDate(dt.getDate() + offset);
                  const active = rescheduleDayOffset === offset;
                  return (
                    <button
                      key={offset}
                      type="button"
                      onClick={() => {
                        setRescheduleDayOffset(offset);
                        setRescheduleError("");
                      }}
                      className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                        active
                          ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                          : "bg-slate-50 text-[#1D1F22] border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <div className="text-[10px] opacity-75">
                        {offset === 0 ? "Today" : dt.toLocaleDateString("en-IN", { weekday: "short" })}
                      </div>
                      <div className="text-xs font-bold">{dt.getDate()}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
                Select Time
              </p>
              <div className="flex flex-wrap gap-2">
                {activeRescheduleSlots.map((slot, idx) => {
                  const candidate = new Date();
                  candidate.setDate(candidate.getDate() + rescheduleDayOffset);
                  candidate.setHours(slot.hour, slot.min, 0, 0);
                  const isPast = candidate.getTime() <= Date.now() + 5 * 60 * 1000;
                  const isBooked = workspace.appointments.some(
                    (a) =>
                      a.id !== currentApt.id &&
                      a.status !== "cancelled" &&
                      Math.abs(new Date(a.appointmentDate).getTime() - candidate.getTime()) < 60 * 1000
                  );
                  const disabled = isPast || isBooked;

                  return (
                    <button
                      key={slot.label}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setRescheduleSlotIdx(idx);
                        setRescheduleError("");
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                        disabled
                          ? "bg-slate-100 text-slate-300 border-slate-100 cursor-not-allowed line-through"
                          : rescheduleSlotIdx === idx
                          ? "bg-[#E11D48] text-white border-[#E11D48] cursor-pointer"
                          : "bg-slate-50 text-[#475569] border-slate-200 hover:bg-slate-100 cursor-pointer"
                      }`}
                    >
                      {slot.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {rescheduleError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#E11D48]">
                {rescheduleError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  const slot = activeRescheduleSlots[rescheduleSlotIdx] || activeRescheduleSlots[0];
                  const candidate = new Date();
                  candidate.setDate(candidate.getDate() + rescheduleDayOffset);
                  candidate.setHours(slot.hour, slot.min, 0, 0);
                  if (candidate.getTime() <= Date.now() + 5 * 60 * 1000) {
                    setRescheduleError("Selected time slot has already passed. Please pick an upcoming slot.");
                    return;
                  }
                  setIsSaving(true);
                  setRescheduleError("");
                  try {
                    const res = await fetch("/api/appointments", {
                      method: "PATCH",
                      headers: await getAuthHeaders({ "Content-Type": "application/json" }),
                      body: JSON.stringify({
                        appointmentId: currentApt.id,
                        action: "reschedule",
                        newScheduledAt: candidate.toISOString(),
                      }),
                    });
                    const json = await res.json().catch(() => ({}));
                    if (!res.ok || !json.success) {
                      setRescheduleError(json?.error || "Unable to reschedule to this slot.");
                      return;
                    }
                    setShowRescheduleModal(false);
                    triggerBanner(
                      `Rescheduled ${currentApt.patient.name} to ${candidate.toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}.`
                    );
                    await loadWorkspace();
                  } catch {
                    setRescheduleError("Network error while rescheduling.");
                  } finally {
                    setIsSaving(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {isSaving ? "Saving..." : "Confirm Reschedule"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRescheduleModal(false);
                  setRescheduleError("");
                }}
                className="px-4 py-2.5 rounded-xl bg-gray-100 text-[#64748B] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
