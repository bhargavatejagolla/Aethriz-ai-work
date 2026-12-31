"use client";

import LoadError from "@/components/common/LoadError";
import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Video,
  Building2,/*  */
  RefreshCw,
  Search,
  X,
  Calendar,
  Clock,
  FileText,
  Sparkles,
  Check,
  Mail,
  Phone,
  Star,
  AlertCircle,
  CheckCircle2,
  CalendarClock,
  ChevronRight,
  ArrowUpDown,
} from "lucide-react";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import DoctorMissedConsultPanel from "@/components/appointments/DoctorMissedConsultPanel";
import ConsultationVideoRoom from "@/components/appointments/ConsultationVideoRoom";
import DoctorRescheduleModal from "@/components/appointments/DoctorRescheduleModal";
import {
  evaluateAppointmentAttendance,
  getJoinWindowState,
  JOIN_EARLY_MINUTES,
  parseAppointmentNotes,
  parseSlotLabel,
  sortSlotLabels,
  visitNotesFrom,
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
      return { label: "Confirmed", pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80" };
    case "waiting_for_doctor":
      return { label: "Patient Waiting", pillClass: "bg-amber-100 text-amber-900 border-amber-300" };
    case "in_progress":
      return { label: "In Progress", pillClass: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    case "temporarily_disconnected":
      return { label: "Reconnecting", pillClass: "bg-sky-50 text-sky-700 border-sky-200" };
    case "reschedule_requested":
      return { label: "Reschedule Requested", pillClass: "bg-amber-50 text-amber-800 border-amber-200" };
    case "pending":
      return { label: "Pending", pillClass: "bg-amber-50 text-amber-700 border-amber-200/80" };
    case "completed":
      return { label: "Completed", pillClass: "bg-slate-100 text-slate-600 border-slate-200" };
    case "cancelled":
      return { label: "Cancelled", pillClass: "bg-rose-50 text-rose-600 border-rose-200/80" };
    case "rescheduled":
      return { label: "Rescheduled", pillClass: "bg-amber-50 text-amber-800 border-amber-200/80" };
  }
}

function getDateGroupLabel(iso: string, nowMs: number): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Scheduled";
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startOfTarget - startOfToday) / 86_400_000);
  const formatted = dt.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  if (diffDays === 0) return `Today · ${formatted}`;
  if (diffDays === 1) return `Tomorrow · ${formatted}`;
  if (diffDays === -1) return `Yesterday · ${formatted}`;
  return formatted;
}

function buildCopilotInsights(apt: WorkspaceAppointment) {
  const p = apt.patient;
  const tags: string[] = [];
  if (p.diet) tags.push(p.diet);
  if (p.activity) tags.push(`${p.activity} activity`);
  if (p.preferredLanguage) tags.push(p.preferredLanguage.toUpperCase());
  tags.push(apt.type === "online" ? "Video" : "In-clinic");

  let headline = "Review baseline wellness profile & consultation goals";
  if (p.severity === "Attention") {
    headline = p.bp
      ? `Elevated BP (${p.bp}) and clinical risk flags`
      : "Priority clinical review recommended";
  } else if (p.severity === "Watch") {
    headline = p.medicalHistory
      ? `Monitor ${p.medicalHistory.split(",")[0]} & lifestyle adherence`
      : "Follow up on metabolic & lifestyle parameters";
  }

  const summaryParts: string[] = [];
  if (p.medicalHistory) summaryParts.push(`History: ${p.medicalHistory}.`);
  if (p.goals.length > 0) summaryParts.push(`Goals: ${p.goals.join(", ")}.`);
  if (p.bmi) summaryParts.push(`BMI ${p.bmi}.`);
  if (p.sleepHours) summaryParts.push(`Avg sleep ${p.sleepHours} hrs.`);
  const cleanBookingNote = parseAppointmentNotes(apt.notes).cleanNotes;
  if (cleanBookingNote) summaryParts.push(`Note: "${cleanBookingNote}".`);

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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredAptId, setHoveredAptId] = useState<string | null>(null);
  const [drawerAptId, setDrawerAptId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copilotDismissed, setCopilotDismissed] = useState(false);
  const [notesAdded, setNotesAdded] = useState(false);
  const [clinicalNotes, setClinicalNotes] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [bannerIsError, setBannerIsError] = useState(false);
  const [showRecordsModal, setShowRecordsModal] = useState(false);
  // Reason typed before cancelling; null means the cancel box is closed.
  const [cancelDraft, setCancelDraft] = useState<string | null>(null);
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);
  const [rescheduleDayOffset, setRescheduleDayOffset] = useState(0);
  const [rescheduleSlotIdx, setRescheduleSlotIdx] = useState(0);
  const [rescheduleError, setRescheduleError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [callTargetApt, setCallTargetApt] = useState<WorkspaceAppointment | null>(null);
  const [rescheduleTargetApt, setRescheduleTargetApt] = useState<WorkspaceAppointment | null>(null);

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchDoctorWorkspace();
      setWorkspace(data);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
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
    const timer = window.setTimeout(() => {
      void loadWorkspace();
    }, 0);
    const clock = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(clock);
    };
  }, [router, loadWorkspace]);

  const statusCounts = useMemo(() => {
    const active = workspace.appointments.filter(
      (a) => a.status === "pending" || a.status === "confirmed"
    ).length;
    const completed = workspace.appointments.filter((a) => a.status === "completed").length;
    const cancelled = workspace.appointments.filter((a) => a.status === "cancelled").length;
    return { active, completed, cancelled, all: workspace.appointments.length };
  }, [workspace.appointments]);

  const orderedAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = workspace.appointments.filter((a) => {
      if (statusFilter === "active" && a.status !== "pending" && a.status !== "confirmed") {
        return false;
      }
      if (statusFilter === "completed" && a.status !== "completed") return false;
      if (statusFilter === "cancelled" && a.status !== "cancelled") return false;
      if (!q) return true;
      return (
        a.patient.name.toLowerCase().includes(q) ||
        a.patient.code.toLowerCase().includes(q) ||
        (a.patient.medicalHistory || "").toLowerCase().includes(q) ||
        parseAppointmentNotes(a.notes).cleanNotes.toLowerCase().includes(q)
      );
    });

    if (activeTab === "triage") {
      const weight = { Attention: 0, Watch: 1, Optimal: 2, Unknown: 3 } as const;
      list.sort((a, b) => (weight[a.patient.severity] ?? 3) - (weight[b.patient.severity] ?? 3));
    } else {
      list.sort(
        (a, b) =>
          new Date(b.appointmentDate).getTime() - new Date(a.appointmentDate).getTime()
      );
    }
    return list;
  }, [workspace.appointments, activeTab, statusFilter, searchQuery]);

  // Group by calendar date for Timeline mode
  const groupedAppointments = useMemo(() => {
    if (activeTab === "triage") {
      return [{ key: "triage", label: "Priority Ranked", items: orderedAppointments }];
    }
    const groups: Array<{ key: string; label: string; items: WorkspaceAppointment[] }> = [];
    const map = new Map<string, WorkspaceAppointment[]>();
    orderedAppointments.forEach((apt) => {
      const label = getDateGroupLabel(apt.appointmentDate, nowMs);
      const existing = map.get(label);
      if (existing) {
        existing.push(apt);
      } else {
        const arr = [apt];
        map.set(label, arr);
        groups.push({ key: label, label, items: arr });
      }
    });
    return groups;
  }, [orderedAppointments, activeTab, nowMs]);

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
    () => (drawerAptId ? workspace.appointments.find((a) => a.id === drawerAptId) || null : null),
    [workspace.appointments, drawerAptId]
  );

  const openDrawer = (apt: WorkspaceAppointment) => {
    setDrawerAptId(apt.id);
    setCancelDraft(null);
    setClinicalNotes(visitNotesFrom(apt.notes));
    setCopilotDismissed(false);
    setNotesAdded(false);
  };

  /** Declining asks for a reason, which the drawer already collects for a cancellation. */
  const declineRequest = (apt: WorkspaceAppointment) => {
    openDrawer(apt);
    setCancelDraft("");
  };

  const closeDrawer = () => {
    const unsaved = currentApt && clinicalNotes !== visitNotesFrom(currentApt.notes);
    if (unsaved && !window.confirm("Discard the notes you have not saved?")) return;
    setDrawerAptId(null);
  };

  const triggerBanner = (msg: string, isError = false) => {
    setBannerIsError(isError);
    setActionBanner(msg);
    window.setTimeout(() => setActionBanner(null), isError ? 8000 : 3200);
  };

  const handleAddToNotes = () => {
    if (!currentApt) return;
    const copilot = buildCopilotInsights(currentApt);
    const noteText = `[AI Note · ${new Date().toLocaleTimeString()}]: ${copilot.headline}. ${copilot.summary}`;
    setClinicalNotes((prev) => (prev ? `${prev}\n\n${noteText}` : noteText));
    setNotesAdded(true);
    window.setTimeout(() => setNotesAdded(false), 2500);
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
      triggerBanner("Clinical notes saved.");
      await loadWorkspace();
    } else {
      triggerBanner(res.error || "Unable to save notes.", true);
    }
  };

  const handleStatusChange = async (
    apt: WorkspaceAppointment,
    status: DoctorAppointmentStatus,
    cancelReason?: string
  ) => {
    setIsSaving(true);
    const res = await updateDoctorAppointment({
      appointmentId: apt.id,
      status,
      ...(currentApt?.id === apt.id ? { notes: clinicalNotes } : {}),
      ...(status === "cancelled" && cancelReason ? { cancelReason } : {}),
    });
    setIsSaving(false);
    if (res.success) {
      triggerBanner(`Marked ${apt.patient.name} as ${status}.`);
      setCancelDraft(null);
      setCallTargetApt(null);
      await loadWorkspace();
    } else {
      triggerBanner(res.error || "Unable to update status.", true);
    }
  };

  const doctorName = workspace.doctor?.name || "Doctor";
  const copilot = currentApt ? buildCopilotInsights(currentApt) : null;

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#1D1F22] flex flex-col font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-16 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <DoctorNavbar activeTab="appointments" />

      <main className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 pt-7 sm:pt-9 flex-1 flex flex-col gap-6">
        {/* Clean Editorial Header */}
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <h1
              className="text-2xl sm:text-[32px] font-semibold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Appointments
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-0.5">
              {statusCounts.active} upcoming · {statusCounts.completed} completed ·{" "}
              {statusCounts.all} total
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => setActiveTab((prev) => (prev === "timeline" ? "triage" : "timeline"))}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${activeTab === "triage"
                ? "bg-rose-50 border-rose-200 text-[#C8161F]"
                : "bg-white border-slate-200/80 text-[#475569] hover:text-[#1D1F22] hover:bg-slate-50"
                }`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{activeTab === "triage" ? "Sorted: Triage" : "Sort: Timeline"}</span>
            </button>

            <button
              type="button"
              suppressHydrationWarning
              onClick={() => void loadWorkspace()}
              aria-label="Refresh appointments"
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white border border-slate-200/80 text-[#475569] hover:text-[#1D1F22] hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-[#E3202B]" : ""}`} />
            </button>
          </div>
        </motion.header>

        {loadFailed && <LoadError />}

        {/* Toast Banner */}
        <AnimatePresence>
          {actionBanner && !(bannerIsError && currentApt) && (
            <motion.div
              role={bannerIsError ? "alert" : "status"}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className={`px-4 py-3 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
                bannerIsError ? "bg-rose-50 border-rose-200 text-rose-800" : "bg-emerald-50 border-emerald-200 text-emerald-800"
              }`}
            >
              {!bannerIsError && <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />}
              <span>{actionBanner}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <DoctorMissedConsultPanel
          appointments={workspace.appointments}
          onUpdated={() => void loadWorkspace()}
        />

        {/* Minimal Underlined Tabs + Integrated Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80">
          <div className="flex items-center gap-5 overflow-x-auto scrollbar-none -mb-px">
            {(
              [
                { id: "all", label: "All", count: statusCounts.all },
                { id: "active", label: "Upcoming", count: statusCounts.active },
                { id: "completed", label: "Completed", count: statusCounts.completed },
                { id: "cancelled", label: "Cancelled", count: statusCounts.cancelled },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  suppressHydrationWarning
                  onClick={() => setStatusFilter(tab.id)}
                  className={`tap justify-center relative pb-3 text-xs sm:text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${active ? "text-[#1D1F22] font-semibold" : "text-[#586577] hover:text-[#1D1F22]"
                    }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[11px] font-mono px-1.5 py-0.2 rounded-full ${active ? "bg-[#E3202B]/10 text-[#C8161F]" : "bg-slate-200/70 text-[#586577]"
                      }`}
                  >
                    {tab.count}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="apt-tab-underline"
                      transition={{ type: "spring", stiffness: 450, damping: 34 }}
                      className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-[#E3202B]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-60 pb-2 sm:pb-2.5">
            <Search className="w-3.5 h-3.5 text-[#586577] absolute left-3 top-0 h-[calc(100%-0.5rem)] sm:h-[calc(100%-0.625rem)] pointer-events-none" />
            <input
              type="text"
              aria-label="Search appointments"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search patient or ID…"
              suppressHydrationWarning
              className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-white border border-slate-200/80 text-xs text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:border-[#E3202B] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-0 top-0 h-[calc(100%-0.5rem)] sm:h-[calc(100%-0.625rem)] px-2.5 flex items-center text-[#586577] hover:text-[#1D1F22] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Full-Width Day-Grouped Schedule List */}
        {isLoading && orderedAppointments.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/70 p-14 text-center space-y-3">
            <div className="w-6 h-6 rounded-full border-2 border-[#E3202B]/25 border-t-[#E3202B] animate-spin mx-auto" />
            <p className="text-xs font-medium text-[#586577]">Loading your schedule…</p>
          </div>
        ) : orderedAppointments.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-3xl border border-slate-200/70 p-14 text-center space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-[#586577] flex items-center justify-center mx-auto">
              <Calendar className="w-5 h-5" />
            </div>
            <h2
              className="text-lg font-semibold text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              {workspace.appointments.length > 0
                ? "No matching appointments"
                : "No appointments scheduled yet"}
            </h2>
            <p className="text-xs text-[#586577] max-w-sm mx-auto leading-relaxed">
              {workspace.appointments.length > 0
                ? "Switch tabs or clear your search to see other visits."
                : "Once patients book a video or in-clinic consultation, it will appear right here."}
            </p>
            <div className="pt-2">
              <Link
                href="/doctor-portal"
                className="tap inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1D1F22] hover:bg-black text-white text-xs font-semibold transition-colors"
              >
                Back to Dashboard
              </Link>
            </div>
          </motion.div>
        ) : (
          <div className="space-y-7">
            {groupedAppointments.map((group) => (
              <section key={group.key} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#586577]">
                    {group.label}
                  </h2>
                  <span className="text-[11px] text-[#586577]">
                    {group.items.length} {group.items.length === 1 ? "visit" : "visits"}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {group.items.map((apt, idx) => {
                    const dt = new Date(apt.appointmentDate);
                    const timeStr = Number.isNaN(dt.getTime())
                      ? "—"
                      : dt.toLocaleTimeString("en-IN", {
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      });
                    const badge = getStatusBadge(apt.status);
                    const joinWindow = getJoinWindowState(apt.appointmentDate, nowMs, apt.status);
                    const isOnline = apt.type === "online";
                    const cleanNote = parseAppointmentNotes(apt.notes).cleanNotes;
                    const isDrawerOpen = drawerAptId === apt.id;
                    const isHovered = hoveredAptId === apt.id;
                    const previewInsight = buildCopilotInsights(apt);

                    return (
                      <motion.div
                        key={apt.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.25,
                          delay: Math.min(idx * 0.03, 0.2),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        onMouseEnter={() => setHoveredAptId(apt.id)}
                        onMouseLeave={() => setHoveredAptId((prev) => (prev === apt.id ? null : prev))}
                        onClick={() => openDrawer(apt)}
                        className={`group rounded-2xl bg-white border overflow-hidden transition-all cursor-pointer ${isDrawerOpen
                          ? "border-[#E3202B] ring-2 ring-[#E3202B]/10 shadow-sm"
                          : isHovered
                            ? "border-slate-300 shadow-[0_10px_28px_rgba(29,31,34,0.06)]"
                            : "border-slate-200/80 hover:border-slate-300"
                          }`}
                      >
                        <div className="p-4 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                          {/* Left: Time + Patient */}
                          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0 flex-1">
                            {/* Time Column */}
                            <div className="flex items-center gap-2.5 sm:block sm:w-[82px] flex-shrink-0">
                              <p className="text-sm font-semibold text-[#1D1F22] whitespace-nowrap">
                                {timeStr}
                              </p>
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#586577] sm:mt-0.5">
                                {isOnline ? (
                                  <Video className="w-3 h-3 text-[#E3202B]" />
                                ) : (
                                  <Building2 className="w-3 h-3 text-sky-600" />
                                )}
                                {isOnline ? "Video" : "In-clinic"}
                              </span>
                            </div>

                            <span className="hidden sm:block w-px h-9 bg-slate-100 flex-shrink-0" />

                            {/* Avatar + Name + Meta */}
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs flex-shrink-0 ring-2 ring-offset-2 ${apt.patient.severity === "Attention"
                                  ? "bg-rose-50 text-[#C8161F] ring-rose-200"
                                  : apt.patient.severity === "Watch"
                                    ? "bg-amber-50 text-amber-700 ring-amber-200"
                                    : "bg-slate-100 text-[#1D1F22] ring-slate-200/70"
                                  }`}
                              >
                                {apt.patient.initials}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-semibold text-[#1D1F22] truncate">
                                    {apt.patient.name}
                                  </h3>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badge.pillClass}`}
                                  >
                                    {badge.label}
                                  </span>
                                  {apt.patient.severity === "Attention" && (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#E3202B] text-white">
                                      Priority
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#586577] truncate mt-0.5">
                                  {[
                                    apt.patient.code,
                                    apt.patient.age ? `${apt.patient.age}y` : null,
                                    apt.patient.bp ? `BP ${apt.patient.bp}` : null,
                                    apt.patient.bmi ? `BMI ${apt.patient.bmi}` : null,
                                    cleanNote || apt.patient.medicalHistory || null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Right: Direct Actions */}
                          <div
                            className="flex flex-wrap items-center gap-2 flex-shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isOnline &&
                              apt.status !== "completed" &&
                              apt.status !== "cancelled" &&
                              apt.status !== "rescheduled" &&
                              apt.status !== "reschedule_requested" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={!joinWindow.canJoin}
                                    onClick={() => {
                                      if (!joinWindow.canJoin) return;
                                      setCallTargetApt(apt);
                                    }}
                                    title={
                                      joinWindow.canJoin
                                        ? apt.status === "temporarily_disconnected"
                                          ? "Rejoin consultation"
                                          : "Join video call"
                                        : `Opens ${JOIN_EARLY_MINUTES} minutes before scheduled time`
                                    }
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                    <span>
                                      {!joinWindow.canJoin
                                        ? `Opens ${JOIN_EARLY_MINUTES}m before`
                                        : apt.status === "temporarily_disconnected"
                                          ? "Rejoin Meeting"
                                          : apt.status === "waiting_for_doctor"
                                            ? "Join Now"
                                            : "Join Call"}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setRescheduleTargetApt(apt)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <CalendarClock className="w-3.5 h-3.5" />
                                    <span>Reschedule</span>
                                  </button>
                                </>
                              )}

                            {apt.status === "pending" && (
                              <>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void handleStatusChange(apt, "confirmed")}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Confirm</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => declineRequest(apt)}
                                  className="inline-flex items-center px-3.5 py-2 rounded-full bg-white hover:bg-rose-50 border border-rose-200 text-[#C8161F] text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  Decline
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => openDrawer(apt)}
                              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-slate-100 hover:bg-[#1D1F22] hover:text-white text-[#1D1F22] text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <span>Details</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Hover Dropdown Details Preview */}
                        <AnimatePresence initial={false}>
                          {isHovered && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: "auto" }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                              className="overflow-hidden border-t border-slate-100 bg-slate-50/70"
                            >
                              <div className="px-4 py-3.5 sm:px-5 space-y-3">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                  <div className="rounded-xl bg-white border border-slate-200/70 px-3 py-2">
                                    <p className="text-[11px] font-medium uppercase tracking-wide text-[#586577]">
                                      Blood Pressure
                                    </p>
                                    <p className="text-xs font-semibold text-[#1D1F22] mt-0.5">
                                      {apt.patient.bp || "—"}
                                    </p>
                                  </div>
                                  <div className="rounded-xl bg-white border border-slate-200/70 px-3 py-2">
                                    <p className="text-[11px] font-medium uppercase tracking-wide text-[#586577]">
                                      BMI
                                    </p>
                                    <p className="text-xs font-semibold text-[#1D1F22] mt-0.5">
                                      {apt.patient.bmi ? `${apt.patient.bmi}` : "—"}
                                    </p>
                                  </div>
                                  <div className="rounded-xl bg-white border border-slate-200/70 px-3 py-2">
                                    <p className="text-[11px] font-medium uppercase tracking-wide text-[#586577]">
                                      Sleep
                                    </p>
                                    <p className="text-xs font-semibold text-[#1D1F22] mt-0.5">
                                      {apt.patient.sleepHours ? `${apt.patient.sleepHours} hrs` : "—"}
                                    </p>
                                  </div>
                                  <div className="rounded-xl bg-white border border-slate-200/70 px-3 py-2">
                                    <p className="text-[11px] font-medium uppercase tracking-wide text-[#586577]">
                                      Triage
                                    </p>
                                    <p
                                      className={`text-xs font-semibold mt-0.5 ${apt.patient.severity === "Attention"
                                        ? "text-[#C8161F]"
                                        : apt.patient.severity === "Watch"
                                          ? "text-amber-700"
                                          : apt.patient.severity === "Optimal"
                                            ? "text-emerald-700"
                                            : "text-slate-600"
                                        }`}
                                    >
                                      {apt.patient.severity}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#475569]">
                                  {apt.patient.email && (
                                    <span className="inline-flex items-center gap-1.5">
                                      <Mail className="w-3 h-3 text-[#586577]" />
                                      {apt.patient.email}
                                    </span>
                                  )}
                                  {apt.patient.phone && (
                                    <span className="inline-flex items-center gap-1.5">
                                      <Phone className="w-3 h-3 text-[#586577]" />
                                      {apt.patient.phone}
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1.5 text-[#1D1F22] font-medium">
                                    <Sparkles className="w-3 h-3 text-[#E3202B]" />
                                    {previewInsight.headline}
                                  </span>
                                </div>

                                {(apt.patient.medicalHistory || apt.patient.allergies || cleanNote) && (() => {
                                  const cleanedBooking = cleanNote
                                    .replace(/\[AETHRIZ Copilot Note[^\]]*\]:?[\s\S]*/i, "")
                                    .replace(/^(Consultation\s*\|\s*)?(Video consult|In-clinic consult|In-clinic visit)\s*\|?\s*/i, "")
                                    .trim();
                                  const hasAny =
                                    Boolean(apt.patient.medicalHistory) ||
                                    Boolean(apt.patient.allergies) ||
                                    Boolean(cleanedBooking);
                                  if (!hasAny) return null;
                                  return (
                                    <div className="space-y-2 text-[11px]">
                                      {(apt.patient.medicalHistory || apt.patient.allergies) && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                          {apt.patient.medicalHistory && (
                                            <p className="text-[#475569] bg-white rounded-xl border border-slate-200/70 px-3 py-2 line-clamp-2">
                                              <span className="font-semibold text-[#1D1F22]">History: </span>
                                              {apt.patient.medicalHistory}
                                            </p>
                                          )}
                                          {apt.patient.allergies && (
                                            <p className="text-[#475569] bg-white rounded-xl border border-slate-200/70 px-3 py-2 line-clamp-2">
                                              <span className="font-semibold text-[#1D1F22]">Allergies: </span>
                                              {apt.patient.allergies}
                                            </p>
                                          )}
                                        </div>
                                      )}
                                      {cleanedBooking && (
                                        <p className="text-[#475569] bg-white rounded-xl border border-slate-200/70 px-3 py-2 line-clamp-2 leading-relaxed">
                                          <span className="font-semibold text-[#1D1F22]">Note: </span>
                                          {cleanedBooking}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* ==================== RIGHT-SIDE SLIDE-OVER DETAIL DRAWER ==================== */}
      <AnimatePresence>
        {currentApt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeDrawer}
            className="fixed inset-0 z-50 bg-slate-900/25 backdrop-blur-[2px] flex justify-end"
          >
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 36 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Appointment details"
              className="drawer-safe w-full max-w-[460px] h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col"
            >
              <DialogBehavior onClose={closeDrawer} />
              {/* Drawer Header */}
              <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-3 flex-shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#1D1F22] text-white font-bold text-sm flex items-center justify-center flex-shrink-0">
                    {currentApt.patient.initials}
                  </div>
                  <div className="min-w-0">
                    <h2
                      className="text-lg font-semibold text-[#1D1F22] truncate"
                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                    >
                      {currentApt.patient.name}
                    </h2>
                    <p className="text-xs text-[#586577]">
                      {[
                        currentApt.patient.code,
                        currentApt.patient.age ? `${currentApt.patient.age} yrs` : null,
                        currentApt.patient.gender || null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close details"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-[#475569] cursor-pointer flex-shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {actionBanner && bannerIsError && (
                <p role="alert" className="mx-6 mt-3 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  {actionBanner}
                </p>
              )}

              {/* Drawer Scrollable Body */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {(() => {
                  const att = evaluateAppointmentAttendance({
                    scheduledAt: currentApt.appointmentDate,
                    status: currentApt.status,
                    notes: currentApt.notes,
                  });
                  const joinWindow = getJoinWindowState(currentApt.appointmentDate, nowMs, currentApt.status);
                  const badge = getStatusBadge(currentApt.status);
                  const feedbackMeta = parseAppointmentNotes(currentApt.notes).meta;
                  const scheduledDisplay = new Date(currentApt.appointmentDate).toLocaleString("en-IN", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  });

                  return (
                    <>
                      {/* Appointment Summary Box (Clean Light Surface) */}
                      <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badge.pillClass}`}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-medium text-[#586577]">
                            {currentApt.type === "online"
                              ? att.doctorJoined && att.patientJoined
                                ? "Both in room"
                                : att.patientJoined
                                  ? "Patient waiting"
                                  : "Video consult"
                              : "In-clinic visit"}
                          </span>
                        </div>

                        <p className="text-sm font-semibold text-[#1D1F22] flex items-center gap-2">
                          <Clock className="w-4 h-4 text-[#E3202B]" />
                          {scheduledDisplay}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {currentApt.type === "online" &&
                            currentApt.status !== "completed" &&
                            currentApt.status !== "cancelled" && (
                              <button
                                type="button"
                                disabled={!joinWindow.canJoin}
                                onClick={() => {
                                  if (!joinWindow.canJoin) return;
                                  setCallTargetApt(currentApt);
                                }}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>
                                  {joinWindow.canJoin
                                    ? "Join Video Call"
                                    : `Opens ${JOIN_EARLY_MINUTES}m before`}
                                </span>
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={() => setShowRescheduleModal(true)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#1D1F22] transition-colors cursor-pointer"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowRecordsModal(true)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#1D1F22] transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Records
                          </button>
                        </div>
                      </div>

                      {/* Contact Info */}
                      {(currentApt.patient.email || currentApt.patient.phone) && (
                        <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
                          {currentApt.patient.email && (
                            <span className="inline-flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-[#586577]" />
                              {currentApt.patient.email}
                            </span>
                          )}
                          {currentApt.patient.phone && (
                            <span className="inline-flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-[#586577]" />
                              {currentApt.patient.phone}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Vitals Grid */}
                      <div>
                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#586577] mb-2.5">
                          Patient Vitals
                        </h3>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-100">
                            <span className="text-[11px] text-[#586577] block">Blood Pressure</span>
                            <p className="text-sm font-semibold text-[#1D1F22] mt-0.5">
                              {currentApt.patient.bp || "—"}
                            </p>
                          </div>
                          <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-100">
                            <span className="text-[11px] text-[#586577] block">BMI</span>
                            <p className="text-sm font-semibold text-[#1D1F22] mt-0.5">
                              {currentApt.patient.bmi ?? "—"}
                            </p>
                          </div>
                          <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-100">
                            <span className="text-[11px] text-[#586577] block">Sleep</span>
                            <p className="text-sm font-semibold text-[#1D1F22] mt-0.5">
                              {currentApt.patient.sleepHours ? `${currentApt.patient.sleepHours}h / night` : "—"}
                            </p>
                          </div>
                          <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-100">
                            <span className="text-[11px] text-[#586577] block">Priority</span>
                            <p
                              className={`text-sm font-semibold mt-0.5 ${currentApt.patient.severity === "Attention"
                                ? "text-[#C8161F]"
                                : currentApt.patient.severity === "Watch"
                                  ? "text-amber-600"
                                  : currentApt.patient.severity === "Optimal"
                                    ? "text-emerald-700"
                                    : "text-slate-600"
                                }`}
                            >
                              {currentApt.patient.severity}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* AI Summary */}
                      {copilot && !copilotDismissed ? (
                        <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-200/70 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-[#C8161F] inline-flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              AI Summary
                            </span>
                            <button
                              type="button"
                              onClick={() => setCopilotDismissed(true)}
                              className="text-[11px] text-[#586577] hover:text-[#1D1F22] cursor-pointer"
                            >
                              Hide
                            </button>
                          </div>
                          <p className="text-xs font-semibold text-[#1D1F22]">{copilot.headline}</p>
                          <p className="text-xs text-[#475569] leading-relaxed">{copilot.summary}</p>
                          <button
                            type="button"
                            onClick={handleAddToNotes}
                            className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-slate-100 border border-rose-200 text-[11px] font-semibold text-[#1D1F22] transition-colors cursor-pointer"
                          >
                            {notesAdded && <Check className="w-3 h-3 text-emerald-600" />}
                            <span>{notesAdded ? "Added to notes" : "Add to visit notes"}</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCopilotDismissed(false)}
                          className="text-xs font-semibold text-[#C8161F] hover:underline cursor-pointer"
                        >
                          Show AI Summary
                        </button>
                      )}

                      {/* Feedback */}
                      {typeof feedbackMeta.patientRating === "number" && (
                        <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/70 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-amber-900">Patient Feedback</span>
                            <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                              {feedbackMeta.patientRating}/5
                            </span>
                          </div>
                          {feedbackMeta.patientFeedback && (
                            <p className="text-xs text-[#1D1F22]">&ldquo;{feedbackMeta.patientFeedback}&rdquo;</p>
                          )}
                        </div>
                      )}

                      {/* Visit Notes */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-[#1D1F22]">
                            Clinical Visit Notes
                          </label>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleSaveNotes()}
                            className="text-xs font-semibold text-[#C8161F] hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {isSaving ? "Saving…" : "Save Notes"}
                          </button>
                        </div>
                        <textarea
                          aria-label="Visit notes"
                          maxLength={5000}
                          value={clinicalNotes}
                          onChange={(e) => setClinicalNotes(e.target.value)}
                          placeholder="Write visit notes, guidance, or follow-up instructions…"
                          rows={4}
                          suppressHydrationWarning
                          className="w-full p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 focus:border-[#E3202B] focus:bg-white text-xs text-[#1D1F22] outline-none transition-colors resize-none"
                        />
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Drawer Footer Status Actions */}
              {currentApt.status !== "completed" && currentApt.status !== "cancelled" && (
                <div className="px-6 py-4 border-t border-slate-100 bg-[#FAFBFD] flex flex-col gap-2.5 flex-shrink-0">
                  {cancelDraft !== null && (
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-[#1D1F22]" htmlFor="cancel-reason">
                        Reason for cancelling (the patient will see this)
                      </label>
                      <textarea
                        id="cancel-reason"
                        value={cancelDraft}
                        onChange={(e) => setCancelDraft(e.target.value)}
                        rows={3}
                        maxLength={500}
                        placeholder="For example: emergency case, please book another time."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={isSaving || cancelDraft.trim().length === 0}
                          onClick={() => void handleStatusChange(currentApt, "cancelled", cancelDraft.trim())}
                          className="flex-1 py-2.5 rounded-full bg-[#C8161F] hover:bg-[#A8121A] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Confirm cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => setCancelDraft(null)}
                          className="px-5 py-2.5 rounded-full bg-white text-[#1D1F22] border border-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          Back
                        </button>
                      </div>
                    </div>
                  )}
                  {cancelDraft === null && currentApt.status === "pending" && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleStatusChange(currentApt, "confirmed")}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Confirm booking
                    </button>
                  )}
                  {cancelDraft === null && (
                    <div className="flex items-center justify-end gap-2.5">
                      {/* A visit cannot be finished before it starts. */}
                      {new Date(currentApt.appointmentDate).getTime() <= nowMs + 5 * 60_000 && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleStatusChange(currentApt, "completed")}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Mark Completed
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => setCancelDraft("")}
                        className="px-5 py-2.5 rounded-full bg-white hover:bg-rose-50 text-[#C8161F] border border-rose-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Video Call (Portaled at z-[9999]) */}
      {callTargetApt && (
        <ConsultationVideoRoom
          appointmentId={callTargetApt.id}
          role="doctor"
          localName={doctorName}
          remoteName={callTargetApt.patient.name}
          onClose={() => setCallTargetApt(null)}
          onCallUpdated={() => {
            void loadWorkspace();
          }}
        />
      )}

      <DoctorRescheduleModal
        open={Boolean(rescheduleTargetApt)}
        appointmentId={rescheduleTargetApt?.id || ""}
        patientName={rescheduleTargetApt?.patient.name || "Patient"}
        scheduledAt={rescheduleTargetApt?.appointmentDate || ""}
        onClose={() => setRescheduleTargetApt(null)}
        onSubmitted={() => {
          setActionBanner("Reschedule request sent to patient.");
          void loadWorkspace();
        }}
      />

      {/* Records Modal */}
      <AnimatePresence>
        {showRecordsModal && currentApt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="dialog-overlay z-[60] bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setShowRecordsModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Medical records"
              className="bg-white rounded-[28px] p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4"
            >
              <DialogBehavior onClose={() => setShowRecordsModal(false)} />
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-semibold text-[#1D1F22]">Medical Records</h3>
                  <p className="text-xs text-[#586577]">{currentApt.patient.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRecordsModal(false)}
                  aria-label="Close records"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-[#475569] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs text-[#475569]">
                <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-1">
                  <strong className="block text-[#1D1F22]">Biometrics &amp; Vitals</strong>
                  <p>
                    BP: {currentApt.patient.bp || "—"} · BMI: {currentApt.patient.bmi ?? "—"} ·
                    Height/Weight:{" "}
                    {currentApt.patient.height && currentApt.patient.weight
                      ? `${currentApt.patient.height} cm / ${currentApt.patient.weight} kg`
                      : "—"}{" "}
                    · Sleep: {currentApt.patient.sleepHours ? `${currentApt.patient.sleepHours} hrs` : "—"}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-1">
                  <strong className="block text-[#1D1F22]">History &amp; Allergies</strong>
                  <p>History: {currentApt.patient.medicalHistory || "None recorded"}</p>
                  <p>Allergies: {currentApt.patient.allergies || "Not recorded"}</p>
                  {currentApt.patient.goals.length > 0 && (
                    <p>Goals: {currentApt.patient.goals.join(", ")}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordsModal(false)}
                className="w-full py-2.5 rounded-full bg-[#1D1F22] hover:bg-black text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Close
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reschedule Modal */}
      <AnimatePresence>
        {showRescheduleModal && currentApt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="dialog-overlay z-[60] bg-slate-900/50 backdrop-blur-xs"
            onClick={() => {
              setShowRescheduleModal(false);
              setRescheduleError("");
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Reschedule appointment"
              className="bg-white rounded-[28px] p-5 sm:p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-5"
            >
              <DialogBehavior
                onClose={() => {
                  setShowRescheduleModal(false);
                  setRescheduleError("");
                }}
              />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-[#1D1F22]">Reschedule</h3>
                  <p className="text-xs text-[#586577] mt-0.5">
                    Pick a new slot for {currentApt.patient.name}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowRescheduleModal(false);
                    setRescheduleError("");
                  }}
                  aria-label="Close reschedule modal"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-[#475569] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#586577] mb-2">
                  Date
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {[0, 1, 2, 3, 4].map((offset) => {
                    const dt = new Date(nowMs);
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
                        className={`p-2 rounded-xl border text-center cursor-pointer transition-colors ${active
                          ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                          : "bg-slate-50 text-[#1D1F22] border-slate-200 hover:bg-slate-100"
                          }`}
                      >
                        <div className="text-[11px] opacity-75">
                          {offset === 0 ? "Today" : dt.toLocaleDateString("en-IN", { weekday: "short" })}
                        </div>
                        <div className="text-xs font-bold">{dt.getDate()}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#586577] mb-2">
                  Time Slot
                </p>
                <div className="flex flex-wrap gap-2">
                  {activeRescheduleSlots.map((slot, idx) => {
                    const candidate = new Date(nowMs);
                    candidate.setDate(candidate.getDate() + rescheduleDayOffset);
                    candidate.setHours(slot.hour, slot.min, 0, 0);
                    const isPast = candidate.getTime() <= nowMs + 5 * 60 * 1000;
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
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${disabled
                          ? "bg-slate-100 text-slate-300 border-slate-100 cursor-not-allowed line-through"
                          : rescheduleSlotIdx === idx
                            ? "bg-[#E3202B] text-white border-[#E3202B] cursor-pointer"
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
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#C8161F] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{rescheduleError}</span>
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
                  className="flex-1 py-2.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {isSaving ? "Saving…" : "Confirm Reschedule"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRescheduleModal(false);
                    setRescheduleError("");
                  }}
                  className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[#586577] text-xs font-medium cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
