"use client";

import LoadError from "@/components/common/LoadError";
import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Users,
  Video,
  CalendarCheck,
  Activity,
  Clock,
  FileText,
  ArrowRight,
  Check,
  Plus,
  Sparkles,
  Stethoscope,
  Search,
  X,
  ChevronRight,
  Mail,
  Phone,
} from "lucide-react";
import { getSession, saveSession } from "@/lib/auth";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import DoctorMissedConsultPanel from "@/components/appointments/DoctorMissedConsultPanel";
import PatientSummaryCard from "@/components/doctor/PatientSummaryCard";
import {
  DEFAULT_DOCTOR_SLOTS,
  format24hToSlotLabel,
  parseAppointmentNotes,
  sortSlotLabels,
} from "@/lib/appointmentAttendance";
import {
  EMPTY_WORKSPACE,
  fetchDoctorWorkspace,
  updateDoctorSettings,
  type DoctorWorkspaceData,
  fetchTriageAcks,
  saveTriageAck,
} from "@/lib/doctorWorkspace";
import { emergencyTriagePatient, triageAckKey } from "@/lib/triageAlerts";

type WorkspaceTab = "overview" | "patients" | "schedule";

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatApptTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Scheduled";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function formatApptDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function parseBpSystolic(bp: string): number | null {
  const match = bp?.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  if (!match) return null;
  const sys = Number(match[1]);
  return Number.isFinite(sys) ? sys : null;
}

function clampPct(value: number, min: number, max: number): number {
  return Math.max(4, Math.min(100, Math.round(((value - min) / (max - min)) * 100)));
}

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

export default function DoctorPortalPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<DoctorWorkspaceData>(EMPTY_WORKSPACE);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [patientSearch, setPatientSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"All" | "Attention" | "Watch" | "Optimal" | "Unknown">("All");
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [greeting, setGreeting] = useState("Welcome");
  const [dateLabel, setDateLabel] = useState("Today");
  const [doctorName, setDoctorName] = useState("Doctor");
  const [doctorSpecialty, setDoctorSpecialty] = useState("Clinical Specialist");
  const [videoFeeInput, setVideoFeeInput] = useState<string>("800");
  const [clinicFeeInput, setClinicFeeInput] = useState<string>("1000");
  const [scheduleSlots, setScheduleSlots] = useState<string[]>([...DEFAULT_DOCTOR_SLOTS]);
  const [customTimeInput, setCustomTimeInput] = useState<string>("10:30");
  const [savingSettings, setSavingSettings] = useState(false);
  const [daysOff, setDaysOff] = useState<number[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const session = getSession();
    if (session && session.role === "patient") {
      router.push("/dashboard");
      return;
    }

    queueMicrotask(() => {
      if (cancelled) return;
      if (session?.name) setDoctorName(session.name);
      if (session?.specialty) setDoctorSpecialty(session.specialty);
      const now = new Date();
      setGreeting(getGreeting());
      setDateLabel(
        now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
      );
    });

    void (async () => {
      try {
        const data = await fetchDoctorWorkspace();
        if (cancelled) return;
        setWorkspace(data);
        if (data.doctor) {
          if (data.doctor.name) setDoctorName(data.doctor.name);
          setDaysOff(data.doctor.daysOff || []);
          if (data.doctor.specialization) setDoctorSpecialty(data.doctor.specialization);
          if (typeof data.doctor.videoFee === "number") {
            setVideoFeeInput(String(data.doctor.videoFee));
          }
          if (typeof data.doctor.clinicFee === "number") {
            setClinicFeeInput(String(data.doctor.clinicFee));
          }
          if (Array.isArray(data.doctor.scheduleSlots) && data.doctor.scheduleSlots.length > 0) {
            setScheduleSlots(sortSlotLabels(data.doctor.scheduleSlots));
          }
          if (session) {
            saveSession({
              ...session,
              name: data.doctor.name || session.name,
              specialty: data.doctor.specialization || session.specialty,
              medicalRegNo: data.doctor.registrationNo || session.medicalRegNo,
              bio: data.doctor.bio || session.bio,
            });
          }
        }
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const { metrics, appointments, consultPatients } = workspace;

  const upcomingAppointments = useMemo(
    () =>
      appointments.filter(
        (a) => a.status === "pending" || a.status === "confirmed"
      ),
    [appointments]
  );

  const nextAppointment = upcomingAppointments[0] || null;

  // Emergency readings the doctor has acknowledged, loaded from the server.
  const [triageAcks, setTriageAcks] = useState<Set<string>>(new Set());
  const [triageAckFailed, setTriageAckFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchTriageAcks().then((keys) => {
      // Merge, so a click made while this was loading is not lost.
      if (!cancelled) setTriageAcks((prev) => new Set([...prev, ...keys]));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const topTriagePatient = emergencyTriagePatient(consultPatients, triageAcks);

  const acknowledgeTriage = async (patient: { id: string; bp: string }) => {
    const key = triageAckKey(patient);
    setTriageAckFailed(false);
    // Hide it straight away, and bring it back if the server did not save it.
    setTriageAcks((prev) => new Set(prev).add(key));
    if (await saveTriageAck(patient.id, key)) return;
    setTriageAcks((prev) => new Set([...prev].filter((k) => k !== key)));
    setTriageAckFailed(true);
  };

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    return consultPatients.filter((p) => {
      if (severityFilter !== "All" && p.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.email || "").toLowerCase().includes(q) ||
        (p.phone || "").toLowerCase().includes(q) ||
        (p.medicalHistory || "").toLowerCase().includes(q) ||
        (p.allergies || "").toLowerCase().includes(q)
      );
    });
  }, [consultPatients, patientSearch, severityFilter]);

  const activePatient = useMemo(() => {
    if (selectedPatientId) {
      const match = filteredPatients.find((p) => p.id === selectedPatientId);
      if (match) return match;
    }
    return filteredPatients[0] || null;
  }, [filteredPatients, selectedPatientId]);

  const toggleScheduleSlot = (label: string) => {
    setSettingsNotice(null);
    setScheduleSlots((prev) =>
      prev.includes(label)
        ? prev.filter((s) => s !== label)
        : sortSlotLabels([...prev, label])
    );
  };

  const handleAddCustomSlot = () => {
    const formatted = format24hToSlotLabel(customTimeInput);
    if (!formatted) {
      setSettingsNotice({ type: "error", text: "Please select a valid meeting time." });
      return;
    }
    setSettingsNotice(null);
    setScheduleSlots((prev) => sortSlotLabels([...prev, formatted]));
  };

  const handleSaveScheduleAndFees = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsNotice(null);
    const parsedVideo = Math.max(0, Math.round(Number(videoFeeInput)));
    const parsedClinic = Math.max(0, Math.round(Number(clinicFeeInput)));
    if (!Number.isFinite(parsedVideo) || !Number.isFinite(parsedClinic)) {
      setSettingsNotice({ type: "error", text: "Please enter valid consultation amounts." });
      return;
    }
    if (scheduleSlots.length === 0) {
      setSettingsNotice({ type: "error", text: "Please select at least one meeting time slot." });
      return;
    }

    setSavingSettings(true);
    try {
      const res = await updateDoctorSettings({
        videoFee: parsedVideo,
        clinicFee: parsedClinic,
        scheduleSlots: sortSlotLabels(scheduleSlots),
        daysOff,
      });
      if (!res.success) {
        setSettingsNotice({
          type: "error",
          text: res.error || "Unable to save schedule & booking fees.",
        });
        return;
      }
      setSettingsNotice({
        type: "success",
        text: "Meeting times and booking fees saved for patients.",
      });
      await fetchDoctorWorkspace().then(setWorkspace).catch(() => setLoadFailed(true));
    } finally {
      setSavingSettings(false);
    }
  };

  const displayName = doctorName.startsWith("Dr.") ? doctorName : `Dr. ${doctorName}`;

  const kpiCards = [
    {
      label: "Active Patients",
      value: metrics.activePatients.toLocaleString("en-IN"),
      meta: `${metrics.platformPatients} registered on platform`,
      icon: Users,
      tint: "bg-slate-100 text-[#1D1F22]",
    },
    {
      label: "Today's Consults",
      value: String(metrics.consultsToday),
      meta: nextAppointment
        ? `Next · ${nextAppointment.patient.name} (${formatApptTime(nextAppointment.appointmentDate)})`
        : `${metrics.videoConsultsToday} video scheduled`,
      icon: Video,
      tint: "bg-rose-50 text-[#C8161F]",
    },
    {
      label: "Active Bookings",
      value: String(metrics.pendingConsults),
      meta: `${metrics.completedConsults} completed visits`,
      icon: CalendarCheck,
      tint: "bg-sky-50 text-sky-600",
    },
    {
      label: "Triage Flags",
      value: String(metrics.flaggedTriage),
      meta: "Patients with urgent vitals",
      icon: Activity,
      tint: "bg-amber-50 text-amber-600",
    },
  ];

  const tabs: { id: WorkspaceTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview", count: upcomingAppointments.length || undefined },
    { id: "patients", label: "Patient Feed", count: consultPatients.length || undefined },
    { id: "schedule", label: "Schedule & Fees" },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-16 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <DoctorNavbar activeTab="dashboard" />

      <main className="max-w-[1160px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* Clean Header */}
        <motion.header
          initial="hidden"
          animate="visible"
          variants={fadeUp}
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-4"
        >
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-medium text-[#586577] mb-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-slate-200/80 text-emerald-700 font-semibold shadow-2xs">
                <span className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${isLoading ? "animate-pulse" : ""}`} />
                {isLoading ? "Syncing…" : "Synced"}
              </span>
              <span>{dateLabel}</span>
            </div>

            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              {greeting}, {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-0.5">
              {doctorSpecialty} · Video &amp; in-clinic practice
            </p>
          </div>

          <Link
            href="/doctor/appointments"
            className="tap inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#1D1F22] hover:bg-black text-white text-xs font-semibold shadow-sm transition-all w-fit"
          >
            <span>Open Appointments</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </motion.header>

        {loadFailed && <LoadError />}

        {/* Verification Status Banner (only if not yet verified) */}
        {workspace.doctor && workspace.doctor.verificationStatus !== "verified" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              workspace.doctor.verificationStatus === "rejected"
                ? "bg-red-50 border-red-200 text-red-900"
                : "bg-amber-50 border-amber-200 text-amber-900"
            }`}
          >
            <div className="text-xs sm:text-sm">
              <strong className="font-semibold block">
                {workspace.doctor.verificationStatus === "rejected"
                  ? "Clinician Verification Declined"
                  : "Verification Pending Admin Approval"}
              </strong>
              <span className="text-xs opacity-90">
                {workspace.doctor.verificationStatus === "rejected"
                  ? "Correct your details in Profile, then send them again for review."
                  : "Once approved, your profile will appear in the patient directory and article publishing will unlock."}
              </span>
            </div>
            <Link
              href="/doctor/profile"
              className="tap inline-flex items-center justify-center px-4 py-2 rounded-full bg-white border border-black/10 text-xs font-semibold text-[#1D1F22] hover:bg-slate-50 transition-colors flex-shrink-0 w-fit"
            >
              Review Credentials →
            </Link>
          </motion.div>
        )}

        {workspace.doctor?.verificationStatus === "rejected" && (
          <button
            type="button"
            onClick={async () => {
              const res = await updateDoctorSettings({ reapply: true });
              if (res.success) window.location.reload();
              else setSettingsNotice({ type: "error", text: res.error || "Unable to request another review." });
            }}
            className="w-fit px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold cursor-pointer"
          >
            Send for review again
          </button>
        )}

        {/* Missed Consultation Alerts */}
        <DoctorMissedConsultPanel
          appointments={workspace.appointments}
          onUpdated={() => {
            void fetchDoctorWorkspace().then(setWorkspace).catch(() => setLoadFailed(true));
          }}
        />

        {/* 4 Clean KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {kpiCards.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.label}
                custom={idx}
                initial="hidden"
                animate="visible"
                variants={fadeUp}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.2 }}
                className="p-4 sm:p-5 rounded-3xl bg-white border border-slate-200/80 shadow-[0_6px_20px_rgba(29,31,34,0.03)] flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#586577]">{card.label}</span>
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${card.tint}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div>
                  <p
                    className="text-2xl sm:text-3xl font-semibold text-[#1D1F22] tracking-tight"
                    style={{ fontFamily: "'Inter Tight', sans-serif" }}
                  >
                    {card.value}
                  </p>
                  <p className="text-[11px] text-[#586577] mt-0.5 truncate">{card.meta}</p>
                </div>
              </motion.div>
            );
          })}
        </section>

        {/* Clean Tabbed Workspace Navigation */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
          <div className="inline-flex items-center p-1 rounded-full bg-white border border-slate-200/80 shadow-2xs gap-0.5">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  suppressHydrationWarning
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative px-4 max-[359px]:px-2 py-1.5 rounded-full text-xs max-[319px]:text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1.5 max-[319px]:gap-1 ${
                    active ? "text-white" : "text-[#586577] hover:text-[#1D1F22]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="doc-tab-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[#1D1F22]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className={`relative z-10 px-1.5 py-0.2 rounded-full text-[11px] font-mono ${
                        active ? "bg-white/20 text-white" : "bg-slate-100 text-[#586577]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <span className="hidden sm:inline text-xs text-[#586577]">
            {metrics.totalConsults} total bookings
          </span>
        </div>

        {/* Tabbed Content with Smooth Transitions */}
        <AnimatePresence mode="wait">
          {activeTab === "overview" && (
            <motion.div
              key="overview"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
            >
              {/* Left: Upcoming Consultations */}
              <div className="lg:col-span-8 bg-white rounded-[28px] border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2
                      className="text-base font-semibold text-[#1D1F22]"
                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                    >
                      Upcoming Consultations
                    </h2>
                    <p className="text-xs text-[#586577]">
                      Your next scheduled video and in-clinic visits
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#586577] bg-slate-100 px-2.5 py-1 rounded-full">
                    {upcomingAppointments.length} remaining
                  </span>
                </div>

                {upcomingAppointments.length === 0 ? (
                  <div className="py-12 px-6 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center space-y-2">
                    <div className="w-10 h-10 rounded-2xl bg-white border border-slate-200/80 flex items-center justify-center mx-auto text-[#586577]">
                      <Stethoscope className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-[#1D1F22]">Your queue is clear</p>
                    <p className="text-xs text-[#586577] max-w-sm mx-auto">
                      New patient bookings will appear here automatically with their profile summary.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab("schedule")}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold text-[#1D1F22] hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5 text-[#E3202B]" />
                      <span>Manage availability</span>
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {upcomingAppointments.slice(0, 6).map((apt) => (
                      <div
                        key={apt.id}
                        className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-[#C8161F] flex items-center justify-center font-bold text-xs flex-shrink-0">
                            {apt.patient.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-semibold text-[#1D1F22] truncate">
                                {apt.patient.name}
                              </h4>
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-[#475569]">
                                {apt.type === "online" ? "Video" : "In-clinic"}
                              </span>
                            </div>
                            <p className="text-xs text-[#586577] mt-0.5 truncate">
                              {formatApptDate(apt.appointmentDate)} · {formatApptTime(apt.appointmentDate)}
                              {apt.patient.age !== null ? ` · ${apt.patient.age}y` : ""}
                              {parseAppointmentNotes(apt.notes).cleanNotes
                                ? ` · ${parseAppointmentNotes(apt.notes).cleanNotes}`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <Link
                          href="/doctor/appointments"
                          className="tap inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-slate-100 hover:bg-[#1D1F22] hover:text-white text-xs font-semibold text-[#1D1F22] transition-colors flex-shrink-0"
                        >
                          <span>Open</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: Priority Triage + Clean Quick Links */}
              <div className="lg:col-span-4 space-y-5">
                {/* Refined Obsidian AI Triage Card */}
                <div className="p-5 sm:p-6 rounded-[28px] bg-[#111318] text-white border border-white/10 shadow-[0_18px_40px_rgba(17,19,24,0.2)] relative overflow-clip">
                  <div
                    className="absolute -right-10 -top-10 w-40 h-40 rounded-full pointer-events-none"
                    style={{
                      background: "radial-gradient(circle, rgba(227,32,43,0.32) 0%, transparent 70%)",
                    }}
                  />

                  <div className="relative z-10 flex items-center justify-between mb-4">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Needs review
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-white/90">
                      {topTriagePatient ? topTriagePatient.severity : "Clear"}
                    </span>
                  </div>

                  {triageAckFailed && (
                    <p role="alert" className="relative z-10 mb-3 text-xs text-rose-300">
                      The acknowledgement could not be saved. Please try again.
                    </p>
                  )}
                  {topTriagePatient ? (
                    <div className="relative z-10 space-y-3">
                      <div>
                        <h4 className="text-sm font-semibold text-white">{topTriagePatient.name}</h4>
                        <p className="text-xs text-white/60 mt-0.5">
                          {topTriagePatient.code} · {topTriagePatient.preferredLanguage}
                        </p>
                      </div>
                      <p className="text-xs text-white/80 leading-relaxed bg-white/5 border border-white/10 rounded-xl p-3">
                        BP: <strong className="text-rose-300">{topTriagePatient.bp || "Not set"}</strong>
                        {topTriagePatient.medicalHistory ? ` · ${topTriagePatient.medicalHistory}` : ""}
                        {topTriagePatient.allergies ? ` · Allergies: ${topTriagePatient.allergies}` : ""}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void acknowledgeTriage(topTriagePatient)}
                          className="flex-1 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 bg-white text-[#1D1F22] hover:bg-slate-100"
                        >
                          <span>Acknowledge</span>
                        </button>
                        <Link
                          href="/doctor/patients"
                          className="tap inline-flex items-center justify-center flex-1 py-2 rounded-full text-xs font-semibold border border-white/20 text-white hover:bg-white/10 text-center transition-all"
                        >
                          View Record
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="relative z-10 py-1 space-y-1.5">
                      <p className="text-sm font-semibold text-white">No alerts right now</p>
                      <p className="text-xs text-white/60 leading-relaxed">
                        Flagged vitals from booked patients will appear here automatically.
                      </p>
                    </div>
                  )}
                </div>

                {/* Clean Quick Links */}
                <div className="bg-white rounded-[28px] border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] p-5 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#586577] px-1 mb-2">
                    Quick Access
                  </h3>

                  {[
                    {
                      href: "/doctor/patients",
                      title: "Patient Directory",
                      sub: `${metrics.activePatients} assigned`,
                      icon: Users,
                    },
                    {
                      href: "/doctor/articles",
                      title: "Write an Article",
                      sub: `${metrics.articlesTotal} submitted`,
                      icon: FileText,
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="tap flex items-center justify-between p-3 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100/80 border border-slate-100 transition-colors group"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center text-[#1D1F22] group-hover:text-[#E3202B] transition-colors">
                            <Icon className="w-4 h-4" />
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-[#1D1F22]">{item.title}</p>
                            <p className="text-[11px] text-[#586577]">{item.sub}</p>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#586577] group-hover:text-[#1D1F22] group-hover:translate-x-0.5 transition-all" />
                      </Link>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setActiveTab("schedule")}
                    className="w-full flex items-center justify-between p-3 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100/80 border border-slate-100 transition-colors group cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center text-[#1D1F22] group-hover:text-[#E3202B] transition-colors">
                        <Clock className="w-4 h-4" />
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-[#1D1F22]">Schedule &amp; Fees</p>
                        <p className="text-[11px] text-[#586577]">
                          {scheduleSlots.length} active slots
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[#586577] group-hover:text-[#1D1F22] group-hover:translate-x-0.5 transition-all" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === "patients" && (
            <motion.div
              key="patients"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {consultPatients.length === 0 ? (
                <div className="bg-white rounded-[28px] border border-slate-200/80 p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#1D1F22]">No patient summaries yet</p>
                  <p className="text-xs text-[#586577] max-w-md mx-auto">
                    Individual patient vitals (BP, BMI, sleep, history) appear here automatically once patients book with you.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* LEFT: Scalable Searchable Patient List */}
                  <div className="lg:col-span-5 bg-white rounded-[28px] border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] overflow-hidden flex flex-col">
                    <div className="p-4 border-b border-slate-100 space-y-3">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#586577] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          aria-label="Search patients"
                          value={patientSearch}
                          onChange={(e) => setPatientSearch(e.target.value)}
                          placeholder="Search name, ID, history…"
                          suppressHydrationWarning
                          className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-[#1D1F22] placeholder:text-[#586577] focus:bg-white focus:outline-none focus:border-[#E3202B] transition-colors"
                        />
                        {patientSearch && (
                          <button
                            type="button"
                            onClick={() => setPatientSearch("")}
                            aria-label="Clear search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#586577] hover:text-[#1D1F22] p-0.5 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["All", "Attention", "Watch", "Optimal", "Unknown"] as const).map((lvl) => {
                          const active = severityFilter === lvl;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => setSeverityFilter(lvl)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? "bg-[#1D1F22] text-white"
                                  : "bg-slate-100 text-[#586577] hover:text-[#1D1F22]"
                              }`}
                            >
                              {lvl}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Scrollable Compact Rows */}
                    <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100">
                      {filteredPatients.length === 0 ? (
                        <div className="p-8 text-center text-xs text-[#586577]">
                          No patients match your filter.
                        </div>
                      ) : (
                        filteredPatients.map((p) => {
                          const isSelected = activePatient?.id === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setSelectedPatientId(p.id)}
                              className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer border-l-[3px] ${
                                isSelected
                                  ? "bg-rose-50/70 border-l-[#E3202B]"
                                  : "bg-white hover:bg-slate-50 border-l-transparent"
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 transition-colors ${
                                    isSelected
                                      ? "bg-[#E3202B] text-white"
                                      : "bg-slate-100 text-[#1D1F22]"
                                  }`}
                                >
                                  {p.initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-[#1D1F22] truncate">
                                      {p.name}
                                    </span>
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                        p.severity === "Attention"
                                          ? "bg-[#E3202B]"
                                          : p.severity === "Unknown"
                                          ? "bg-slate-500"
                                          : p.severity === "Watch"
                                          ? "bg-amber-500"
                                          : "bg-emerald-500"
                                      }`}
                                      title={p.severity}
                                    />
                                  </div>
                                  <p className="text-[11px] text-[#586577] truncate mt-0.5">
                                    {p.code} · {p.appointmentCount}{" "}
                                    {p.appointmentCount === 1 ? "visit" : "visits"}
                                  </p>
                                </div>
                              </div>
                              <ChevronRight
                                className={`w-4 h-4 flex-shrink-0 transition-transform ${
                                  isSelected ? "text-[#E3202B] translate-x-0.5" : "text-[#CBD5E1]"
                                }`}
                              />
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-slate-100 text-[11px] text-[#586577] flex items-center justify-between">
                      <span>
                        Showing <strong className="text-[#1D1F22]">{filteredPatients.length}</strong> of{" "}
                        {consultPatients.length}
                      </span>
                      <span>Click to view details</span>
                    </div>
                  </div>

                  {/* RIGHT: Selected Individual Patient Details & Graphs */}
                  <div className="lg:col-span-7 lg:sticky lg:top-24">
                    <AnimatePresence mode="wait">
                      {activePatient ? (() => {
                        const p = activePatient;
                        const sysBp = parseBpSystolic(p.bp);
                        const bpPct = sysBp !== null ? clampPct(sysBp, 80, 180) : 0;
                        const bpColor =
                          sysBp === null
                            ? "bg-slate-200"
                            : sysBp < 120
                            ? "bg-emerald-500"
                            : sysBp < 140
                            ? "bg-amber-500"
                            : "bg-[#E3202B]";

                        const bmiVal = typeof p.bmi === "number" ? p.bmi : null;
                        const bmiPct = bmiVal !== null ? clampPct(bmiVal, 14, 36) : 0;
                        const bmiColor =
                          bmiVal === null
                            ? "bg-slate-200"
                            : bmiVal >= 18.5 && bmiVal <= 24.9
                            ? "bg-emerald-500"
                            : bmiVal < 30
                            ? "bg-amber-500"
                            : "bg-[#E3202B]";

                        const sleepVal = typeof p.sleepHours === "number" ? p.sleepHours : null;
                        const sleepPct = sleepVal !== null ? clampPct(sleepVal, 0, 10) : 0;
                        const sleepColor =
                          sleepVal === null
                            ? "bg-slate-200"
                            : sleepVal >= 7 && sleepVal <= 9
                            ? "bg-emerald-500"
                            : sleepVal >= 5
                            ? "bg-amber-500"
                            : "bg-[#E3202B]";

                        const vitalsGraph = [
                          {
                            label: "Blood Pressure",
                            display: p.bp || "Not recorded",
                            range: "Target <120/80",
                            pct: bpPct,
                            color: bpColor,
                            hasData: sysBp !== null,
                          },
                          {
                            label: "BMI",
                            display: bmiVal !== null ? `${bmiVal} kg/m²` : "Not recorded",
                            range: "Target 18.5–24.9",
                            pct: bmiPct,
                            color: bmiColor,
                            hasData: bmiVal !== null,
                          },
                          {
                            label: "Sleep",
                            display: sleepVal !== null ? `${sleepVal}h / night` : "Not recorded",
                            range: "Target 7–9h",
                            pct: sleepPct,
                            color: sleepColor,
                            hasData: sleepVal !== null,
                          },
                        ];

                        return (
                          <motion.article
                            key={p.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="p-5 sm:p-6 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] space-y-5"
                          >
                            {/* Patient Header */}
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100">
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-12 h-12 rounded-2xl bg-[#1D1F22] text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
                                  {p.initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3
                                      className="text-lg font-semibold text-[#1D1F22] truncate"
                                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                                    >
                                      {p.name}
                                    </h3>
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                        p.severity === "Attention"
                                          ? "bg-red-50 text-[#C8161F] border border-red-100"
                                          : p.severity === "Unknown"
                                          ? "bg-slate-50 text-slate-700 border border-slate-100"
                                          : p.severity === "Watch"
                                          ? "bg-amber-50 text-amber-700 border border-amber-100"
                                          : "bg-emerald-50 text-emerald-700 border border-emerald-100"
                                      }`}
                                    >
                                      {p.severity}
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#586577] mt-0.5">
                                    {[
                                      p.code,
                                      p.age !== null ? `${p.age} yrs` : null,
                                      p.gender || null,
                                      p.preferredLanguage || null,
                                      `${p.appointmentCount} ${p.appointmentCount === 1 ? "visit" : "visits"}`,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </p>
                                </div>
                              </div>

                              <Link
                                href="/doctor/patients"
                                className="tap inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] hover:bg-black text-white text-xs font-semibold transition-colors flex-shrink-0 w-fit"
                              >
                                <span>Full Record</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Link>
                            </div>

                            {/* Contact Line */}
                            {(p.email || p.phone) && (
                              <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
                                {p.email && (
                                  <span className="inline-flex items-center gap-1.5">
                                    <Mail className="w-3.5 h-3.5 text-[#586577]" />
                                    {p.email}
                                  </span>
                                )}
                                {p.phone && (
                                  <span className="inline-flex items-center gap-1.5">
                                    <Phone className="w-3.5 h-3.5 text-[#586577]" />
                                    {p.phone}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* One-Click AI Clinical Summary */}
                            <PatientSummaryCard
                              patient={{
                                id: p.id,
                                name: p.name,
                                age: p.age ?? undefined,
                                gender: p.gender,
                                bp: p.bp,
                                bmi: p.bmi,
                                sleepHours: p.sleepHours,
                                diet: p.diet,
                                activity: p.activity,
                                allergies: p.allergies,
                                medicalHistory: p.medicalHistory,
                                goals: p.goals,
                              }}
                            />

                            {/* Individual Vitals Bar Graphs */}
                            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-100 space-y-3.5">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#586577] block">
                                Individual Vitals
                              </span>
                              {vitalsGraph.map((metric) => (
                                <div key={metric.label} className="space-y-1.5">
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-medium text-[#1D1F22]">
                                      {metric.label}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] text-[#586577] hidden sm:inline">
                                        {metric.range}
                                      </span>
                                      <span className="font-semibold text-[#1D1F22]">
                                        {metric.display}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="h-2.5 rounded-full bg-white border border-slate-200/70 overflow-hidden">
                                    {metric.hasData ? (
                                      <motion.div
                                        initial={{ width: 0 }}
                                        animate={{ width: `${metric.pct}%` }}
                                        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                                        className={`h-full rounded-full ${metric.color}`}
                                      />
                                    ) : null}
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Lifestyle & Clinical Notes */}
                            <div className="space-y-3 text-xs">
                              {(p.diet || p.activity || p.goals?.length > 0) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {p.diet && (
                                    <span className="px-3 py-1 rounded-full bg-slate-100 text-[#475569] font-medium">
                                      Diet: {p.diet}
                                    </span>
                                  )}
                                  {p.activity && (
                                    <span className="px-3 py-1 rounded-full bg-slate-100 text-[#475569] font-medium">
                                      Activity: {p.activity}
                                    </span>
                                  )}
                                  {p.goals?.map((g) => (
                                    <span
                                      key={g}
                                      className="px-3 py-1 rounded-full bg-rose-50 text-[#C8161F] font-medium"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {p.allergies && (
                                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70 text-[#475569]">
                                  <strong className="text-amber-900">Allergies:</strong> {p.allergies}
                                </div>
                              )}

                              {p.medicalHistory && (
                                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70 text-[#475569] leading-relaxed">
                                  <strong className="text-[#1D1F22]">Medical History:</strong>{" "}
                                  {p.medicalHistory}
                                </div>
                              )}
                            </div>
                          </motion.article>
                        );
                      })() : (
                        <motion.div
                          key="no-selection"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="bg-white rounded-[28px] border border-slate-200/80 p-10 text-center text-xs text-[#586577]"
                        >
                          Select a patient from the list to inspect their details and vitals graph.
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === "schedule" && (
            <motion.form
              key="schedule"
              id="schedule-settings"
              onSubmit={handleSaveScheduleAndFees}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="bg-white rounded-[28px] border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] p-5 sm:p-7 space-y-6 max-w-3xl"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h2
                    className="text-base font-semibold text-[#1D1F22]"
                    style={{ fontFamily: "'Inter Tight', sans-serif" }}
                  >
                    Schedule &amp; Consultation Fees
                  </h2>
                  <p className="text-xs text-[#586577] mt-0.5">
                    Update your booking fees (₹) and available patient time slots.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-[#C8161F] border border-rose-100">
                  {scheduleSlots.length} active slots
                </span>
              </div>

              <AnimatePresence>
                {settingsNotice && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className={`p-3 rounded-2xl text-xs font-semibold border ${
                      settingsNotice.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-rose-50 border-rose-200 text-[#C8161F]"
                    }`}
                  >
                    {settingsNotice.text}
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="doctor-portal-video-consultation-fee" className="block text-xs font-semibold text-[#1D1F22] mb-1.5">
                    Video Consultation Fee (₹)
                  </label>
                  <input id="doctor-portal-video-consultation-fee"
                    type="number"
                    min={0}
                    step={50}
                    suppressHydrationWarning
                    value={videoFeeInput}
                    onChange={(e) => setVideoFeeInput(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white text-sm font-semibold text-[#1D1F22] focus:outline-none focus:border-[#E3202B] transition-colors"
                  />
                </div>
                <div>
                  <label htmlFor="doctor-portal-in-clinic-consultation-f" className="block text-xs font-semibold text-[#1D1F22] mb-1.5">
                    In-Clinic Consultation Fee (₹)
                  </label>
                  <input id="doctor-portal-in-clinic-consultation-f"
                    type="number"
                    min={0}
                    step={50}
                    suppressHydrationWarning
                    value={clinicFeeInput}
                    onChange={(e) => setClinicFeeInput(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white text-sm font-semibold text-[#1D1F22] focus:outline-none focus:border-[#E3202B] transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="doctor-portal-available-time-slots" className="text-xs font-semibold text-[#1D1F22]">
                    Available Time Slots
                  </label>
                  <div className="flex items-center gap-2">
                    <input id="doctor-portal-available-time-slots"
                      type="time"
                      suppressHydrationWarning
                      value={customTimeInput}
                      onChange={(e) => setCustomTimeInput(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#1D1F22]"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomSlot}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1D1F22] cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Slot</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {sortSlotLabels([...DEFAULT_DOCTOR_SLOTS, ...scheduleSlots]).map((slot) => {
                    const active = scheduleSlots.includes(slot);
                    return (
                      <motion.button
                        key={slot}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => toggleScheduleSlot(slot)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                            : "bg-[#F8FAFC] text-[#586577] border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {slot}
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              <fieldset>
                <legend className="text-xs font-semibold text-[#475569] mb-2">Days you do not consult</legend>
                <div className="flex flex-wrap gap-3">
                  {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((label, day) => (
                    <label key={label} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D1F22]">
                      <input
                        type="checkbox"
                        checked={daysOff.includes(day)}
                        onChange={() =>
                          setDaysOff((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]))
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={!workspace.doctor || savingSettings}
                  suppressHydrationWarning
                  className="px-6 py-2.5 rounded-full text-xs font-semibold text-white bg-[#E3202B] hover:bg-[#C8161F] disabled:opacity-60 shadow-sm transition-colors cursor-pointer"
                >
                  {savingSettings ? "Saving…" : "Save Schedule & Fees"}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        <p className="text-center text-[11px] text-[#586577] pt-2">
          AI outputs support clinical judgement and do not diagnose or prescribe without a doctor&apos;s review.
        </p>
      </main>
    </div>
  );
}
