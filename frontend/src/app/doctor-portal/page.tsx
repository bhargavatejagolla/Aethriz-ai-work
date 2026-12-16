"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSession, saveSession } from "@/lib/auth";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import DoctorMissedConsultPanel from "@/components/appointments/DoctorMissedConsultPanel";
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
} from "@/lib/doctorWorkspace";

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

export default function DoctorPortalPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<DoctorWorkspaceData>(EMPTY_WORKSPACE);
  const [isLoading, setIsLoading] = useState(true);
  const [triageAcknowledged, setTriageAcknowledged] = useState(false);
  const [greeting, setGreeting] = useState("Welcome");
  const [dateLabel, setDateLabel] = useState("Today");
  const [timeLabel, setTimeLabel] = useState("Live IST");
  const [doctorName, setDoctorName] = useState("Doctor");
  const [doctorSpecialty, setDoctorSpecialty] = useState("Clinical Specialist");
  const [videoFeeInput, setVideoFeeInput] = useState<string>("800");
  const [clinicFeeInput, setClinicFeeInput] = useState<string>("1000");
  const [scheduleSlots, setScheduleSlots] = useState<string[]>([...DEFAULT_DOCTOR_SLOTS]);
  const [customTimeInput, setCustomTimeInput] = useState<string>("10:30");
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const session = getSession();
    if (session && session.role === "patient") {
      router.push("/dashboard");
      return;
    }

    if (session?.name) setDoctorName(session.name);
    if (session?.specialty) setDoctorSpecialty(session.specialty);

    const now = new Date();
    setGreeting(getGreeting());
    setDateLabel(
      now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
    );
    setTimeLabel(
      now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) + " IST"
    );

    void (async () => {
      try {
        const data = await fetchDoctorWorkspace();
        setWorkspace(data);
        if (data.doctor) {
          if (data.doctor.name) setDoctorName(data.doctor.name);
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
      } finally {
        setIsLoading(false);
      }
    })();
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

  const flaggedPatients = useMemo(
    () =>
      consultPatients.filter(
        (p) => p.severity === "Attention" || p.severity === "Watch"
      ),
    [consultPatients]
  );

  const topTriagePatient = flaggedPatients[0] || consultPatients[0] || null;

  const cohortAverages = useMemo(() => {
    if (consultPatients.length === 0) {
      return { avgBmi: "—", avgSleep: "—", attentionCount: 0 };
    }
    const bmis = consultPatients.map((p) => p.bmi).filter((v): v is number => typeof v === "number");
    const sleeps = consultPatients
      .map((p) => p.sleepHours)
      .filter((v): v is number => typeof v === "number");

    const avgBmi =
      bmis.length > 0 ? (bmis.reduce((s, v) => s + v, 0) / bmis.length).toFixed(1) : "—";
    const avgSleep =
      sleeps.length > 0 ? `${(sleeps.reduce((s, v) => s + v, 0) / sleeps.length).toFixed(1)}h` : "—";
    const attentionCount = consultPatients.filter((p) => p.severity === "Attention").length;
    return { avgBmi, avgSleep, attentionCount };
  }, [consultPatients]);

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
      const refreshed = await fetchDoctorWorkspace();
      setWorkspace(refreshed);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-14 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <DoctorNavbar activeTab="dashboard" />

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* ============ SUBHEADER: GREETING & TRIAGE RADAR ============ */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold mb-1">
              <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-[#E3202B] border border-red-200 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B] ae-pulse-glow" />
                AI triage live
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {isLoading ? "Syncing records..." : "Website records synced"}
              </span>
            </div>

            <h1
              className="text-2xl sm:text-4xl lg:text-[40px] font-semibold tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              {greeting}, {doctorName}.
            </h1>
            <p className="text-xs text-[#64748B] mt-1">
              {doctorSpecialty} · Video and in-clinic
            </p>
            <div className="text-xs font-semibold text-[#1D1F22] mt-2 flex flex-wrap items-center gap-1.5">
              <svg
                className="w-3.5 h-3.5 text-[#E3202B] flex-shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span>
                Today: {metrics.consultsToday} consultations ({metrics.videoConsultsToday} video),{" "}
                {metrics.flaggedTriage} triage flags and {metrics.pendingConsults} active bookings.
              </span>
              <Link href="/doctor/appointments" className="text-[#E3202B] hover:underline font-bold ml-1">
                View appointments →
              </Link>
            </div>
          </div>

          {/* Right Top Status Cards */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="p-3 px-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
              <div className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-wider text-[#E3202B] font-bold">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                </svg>
                <span>Triage Radar</span>
              </div>
              <p className="text-xs font-bold text-[#1D1F22] mt-0.5">
                {metrics.flaggedTriage} {metrics.flaggedTriage === 1 ? "pattern flagged" : "patterns flagged"}
              </p>
            </div>

            <div className="p-3 px-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
              <div className="text-[10.5px] font-mono uppercase tracking-wider text-[#64748B] font-bold">
                {dateLabel}
              </div>
              <p className="text-xs font-bold text-[#1D1F22] mt-0.5">{timeLabel}</p>
            </div>
          </div>
        </div>

        {/* ============ VERIFICATION WORKFLOW BANNER ============ */}
        {workspace.doctor && workspace.doctor.verificationStatus !== "verified" && (
          <div
            className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              workspace.doctor.verificationStatus === "rejected"
                ? "bg-red-50 border-red-200 text-red-900"
                : "bg-amber-50 border-amber-200 text-amber-900"
            }`}
          >
            <div className="text-xs sm:text-sm">
              <strong className="font-bold block">
                {workspace.doctor.verificationStatus === "rejected"
                  ? "Clinician Verification Declined"
                  : "Clinician Verification Pending Admin Approval"}
              </strong>
              <span className="text-xs opacity-90">
                {workspace.doctor.verificationStatus === "rejected"
                  ? "Your medical registration was not approved. Please update your credentials in Profile or contact AETHRIZ Admin."
                  : "Once an Admin approves your uploaded medical credentials in /admin, your profile will appear in the live patient directory and article publishing will unlock."}
              </span>
            </div>
            <Link
              href="/doctor/profile"
              className="px-4 py-2 rounded-full bg-white border border-black/10 text-xs font-semibold text-[#1D1F22] hover:bg-slate-50 transition-colors flex-shrink-0 w-fit"
            >
              Review Credentials →
            </Link>
          </div>
        )}

        {/* Missed Consultation Alert & Doctor Reason Sender */}
        <DoctorMissedConsultPanel
          appointments={workspace.appointments}
          onUpdated={() => {
            void fetchDoctorWorkspace().then(setWorkspace);
          }}
        />

        {/* ============ 4 TOP METRIC CARDS (ALL START AT 0) ============ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-[24px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
              <span>ACTIVE PATIENTS</span>
              <span className="w-2 h-2 rounded-full bg-red-400" />
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-extrabold text-[#1D1F22]">
                  {metrics.activePatients.toLocaleString("en-IN")}
                </span>
                <span className="text-xs text-[#64748B]">in your care</span>
              </div>
              <span className="text-xs font-semibold text-emerald-600">
                {metrics.platformPatients} registered on platform
              </span>
            </div>
            <div className="h-1 rounded-full bg-slate-100 overflow-hidden mt-1">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${Math.min(100, metrics.activePatients * 10)}%` }}
              />
            </div>
          </div>

          <div className="p-5 rounded-[24px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
              <span>TODAY&apos;S CONSULTS</span>
              <span className="text-[#E3202B]">⏰</span>
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-extrabold text-[#1D1F22]">{metrics.consultsToday}</span>
                <span className="text-xs text-[#64748B]">
                  sessions ({metrics.videoConsultsToday} video)
                </span>
              </div>
              <span className="text-xs font-semibold text-[#E3202B] truncate block">
                {nextAppointment
                  ? `Next: ${nextAppointment.patient.name} · ${formatApptTime(nextAppointment.appointmentDate)}`
                  : "No upcoming consults scheduled"}
              </span>
            </div>
            <div className="h-1 rounded-full bg-slate-100 overflow-hidden mt-1">
              <div
                className="h-full bg-[#E3202B] rounded-full transition-all"
                style={{ width: `${Math.min(100, metrics.consultsToday * 15)}%` }}
              />
            </div>
          </div>

          <div className="p-5 rounded-[24px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
              <span>ACTIVE BOOKINGS</span>
              <svg className="w-3.5 h-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-extrabold text-[#1D1F22]">{metrics.pendingConsults}</span>
                <span className="text-xs text-[#64748B]">pending / confirmed</span>
              </div>
              <span className="text-xs text-[#64748B]">{metrics.completedConsults} completed</span>
            </div>
            <div className="h-1 rounded-full bg-slate-100 overflow-hidden mt-1">
              <div
                className="h-full bg-slate-500 rounded-full transition-all"
                style={{ width: `${Math.min(100, metrics.pendingConsults * 15)}%` }}
              />
            </div>
          </div>

          <div className="p-5 rounded-[24px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
              <span>TRIAGE &amp; ARTICLES</span>
              <svg className="w-3.5 h-3.5 text-[#E3202B]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
              </svg>
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-extrabold text-[#1D1F22]">{metrics.flaggedTriage}</span>
                <span className="text-xs text-[#64748B]">flagged patients</span>
              </div>
              <span className="text-xs font-semibold text-[#E3202B]">
                {metrics.articlesPublished} published · {metrics.articlesPending} pending articles
              </span>
            </div>
            <div className="h-1 rounded-full bg-slate-100 overflow-hidden mt-1">
              <div
                className="h-full bg-[#E3202B] rounded-full transition-all"
                style={{ width: `${Math.min(100, metrics.flaggedTriage * 20)}%` }}
              />
            </div>
          </div>
        </div>

        {/* ============ AETHRIZ AI REPORT PIPELINE (LIVE COUNTS) ============ */}
        <div className="p-5 sm:p-6 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#E3202B]">
                AETHRIZ AI · CLINICAL PIPELINE
              </span>
              <span className="text-sm font-semibold text-[#1D1F22]">
                Live patient &amp; consultation flow
              </span>
            </div>
            <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {metrics.totalConsults} total bookings
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                <span>01 · PATIENTS</span>
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
              </div>
              <p className="text-2xl font-bold text-[#1D1F22] my-1">{metrics.platformPatients}</p>
              <div className="h-1 bg-slate-200 rounded-full mb-1.5" />
              <p className="text-[11px] text-[#64748B]">Registered records</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                <span>02 · BOOKED</span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />
              </div>
              <p className="text-2xl font-bold text-[#1D1F22] my-1">{metrics.activePatients}</p>
              <div className="h-1 bg-[#E3202B] rounded-full mb-1.5" />
              <p className="text-[11px] text-[#64748B]">Assigned to you</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                <span>03 · TRIAGE</span>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              </div>
              <p className="text-2xl font-bold text-[#1D1F22] my-1">{metrics.flaggedTriage}</p>
              <div className="h-1 bg-amber-500 rounded-full mb-1.5" />
              <p className="text-[11px] text-[#64748B]">Needs review</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                <span>04 · ACTIVE</span>
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
              </div>
              <p className="text-2xl font-bold text-[#1D1F22] my-1">{metrics.pendingConsults}</p>
              <div className="h-1 bg-sky-500 rounded-full mb-1.5" />
              <p className="text-[11px] text-[#64748B]">Upcoming consults</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                <span>05 · COMPLETED</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              </div>
              <p className="text-2xl font-bold text-[#1D1F22] my-1">{metrics.completedConsults}</p>
              <div className="h-1 bg-emerald-500 rounded-full mb-1.5" />
              <p className="text-[11px] text-[#64748B]">Signed off visits</p>
            </div>
          </div>
        </div>

        {/* ============ 2-COLUMN MAIN CONTENT ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: CONSULTATIONS & FEED (8 COLS) */}
          <div className="lg:col-span-8 space-y-5">
            {/* UPCOMING CONSULTATIONS */}
            <div className="p-5 sm:p-6 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-[#E3202B]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                  </svg>
                  <h3 className="text-sm font-semibold text-[#1D1F22]">Upcoming consultations</h3>
                </div>
                <span className="text-xs font-semibold text-[#64748B]">
                  {upcomingAppointments.length} remaining
                </span>
              </div>

              {upcomingAppointments.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#1D1F22]">
                    No upcoming consultations yet (0)
                  </p>
                  <p className="text-xs text-[#64748B] max-w-md mx-auto">
                    When patients book an online or in-clinic appointment with you, their profile and health summary will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingAppointments.slice(0, 5).map((apt) => (
                    <div
                      key={apt.id}
                      className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#E3202B] text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                          {apt.patient.initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-xs font-bold text-[#1D1F22] truncate">
                              {apt.patient.name}
                            </h4>
                            <span className="text-[11px] text-[#64748B]">
                              {[
                                apt.patient.age !== null ? `${apt.patient.age}y` : null,
                                apt.patient.gender || null,
                                apt.patient.preferredLanguage || null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#E3202B] font-semibold mt-0.5 truncate">
                            {formatApptDate(apt.appointmentDate)} · {formatApptTime(apt.appointmentDate)} ·{" "}
                            {apt.type === "online" ? "Video" : "In-clinic"}
                            {parseAppointmentNotes(apt.notes).cleanNotes ? ` · ${parseAppointmentNotes(apt.notes).cleanNotes}` : ""}
                          </p>
                        </div>
                      </div>
                      <Link
                        href="/doctor/appointments"
                        className="px-4 py-2 rounded-full text-xs font-semibold text-white shadow-xs hover:opacity-95 text-center cursor-pointer flex-shrink-0"
                        style={{ background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)" }}
                      >
                        Open consult
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* SCHEDULE & BOOKING FEE SETTINGS */}
            <form
              id="schedule-settings"
              onSubmit={handleSaveScheduleAndFees}
              className="p-5 sm:p-6 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#1D1F22]">
                    Schedule &amp; Booking Fees
                  </h3>
                  <p className="text-[11.5px] text-[#64748B]">
                    Configure your consultation booking amount (₹) and available meeting time slots
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-[#E3202B] border border-rose-200">
                  {scheduleSlots.length} active slots
                </span>
              </div>

              {settingsNotice && (
                <div
                  className={`p-3 rounded-2xl text-xs font-semibold border ${
                    settingsNotice.type === "success"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-[#E3202B]"
                  }`}
                >
                  {settingsNotice.text}
                </div>
              )}

              {/* Booking Fee Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1D1F22] mb-1">
                    Video Consultation Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={videoFeeInput}
                    onChange={(e) => setVideoFeeInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white text-sm font-semibold text-[#1D1F22] focus:outline-none focus:border-[#E3202B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1D1F22] mb-1">
                    In-Clinic Booking Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={clinicFeeInput}
                    onChange={(e) => setClinicFeeInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white text-sm font-semibold text-[#1D1F22] focus:outline-none focus:border-[#E3202B]"
                  />
                </div>
              </div>

              {/* Meeting Time Slots Picker */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#1D1F22]">
                    Available Meeting Times
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={customTimeInput}
                      onChange={(e) => setCustomTimeInput(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#1D1F22]"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomSlot}
                      className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1D1F22] cursor-pointer transition-colors"
                    >
                      + Add Time
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {sortSlotLabels([...DEFAULT_DOCTOR_SLOTS, ...scheduleSlots]).map((slot) => {
                    const active = scheduleSlots.includes(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => toggleScheduleSlot(slot)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                          active
                            ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                            : "bg-[#F8FAFC] text-[#64748B] border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2.5 rounded-full text-xs font-semibold text-white shadow-xs hover:opacity-95 disabled:opacity-60 transition-all cursor-pointer"
                  style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
                >
                  {savingSettings ? "Saving..." : "Save Schedule & Fees"}
                </button>
              </div>
            </form>

            {/* AI PATIENT ANALYSIS FEED */}
            <div className="p-5 sm:p-6 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#1D1F22]">Patient health feed</h3>
                  <p className="text-[11.5px] text-[#64748B]">
                    Live vitals &amp; profile summaries from your booked patients
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live
                </span>
              </div>

              {consultPatients.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#1D1F22]">
                    No patient summaries synced yet (0)
                  </p>
                  <p className="text-xs text-[#64748B] max-w-md mx-auto">
                    Patient vitals (BP, BMI, diet, sleep, medical history) appear here as soon as patients book a visit with you.
                  </p>
                </div>
              ) : (
                consultPatients.slice(0, 4).map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#1D1F22]">{p.name}</span>
                        <span className="text-[11px] text-[#64748B] font-mono">{p.code}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            p.severity === "Attention"
                              ? "bg-red-100 text-[#E3202B]"
                              : p.severity === "Watch"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {p.severity}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#94A3B8]">
                        {p.appointmentCount} {p.appointmentCount === 1 ? "visit" : "visits"}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                        <span className="text-[11px] text-[#64748B]">Blood Pressure</span>
                        <p className="text-sm font-bold text-[#1D1F22]">{p.bp || "Not recorded"}</p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                        <span className="text-[11px] text-[#64748B]">BMI</span>
                        <p className="text-sm font-bold text-[#1D1F22]">
                          {p.bmi !== null ? `${p.bmi} kg/m²` : "Not recorded"}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200/80">
                        <span className="text-[11px] text-[#64748B]">Sleep &amp; Diet</span>
                        <p className="text-sm font-bold text-[#1D1F22] truncate">
                          {p.sleepHours ? `${p.sleepHours}h` : "—"} · {p.diet || "Standard"}
                        </p>
                      </div>
                    </div>

                    {p.medicalHistory && (
                      <p className="text-xs text-[#475569]">History: {p.medicalHistory}</p>
                    )}

                    <Link
                      href="/doctor/patients"
                      className="block w-full py-2.5 rounded-xl text-center text-xs font-semibold text-white cursor-pointer hover:opacity-95 transition-all shadow-xs"
                      style={{ background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)" }}
                    >
                      Open patient record
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: TRIAGE & COHORT (4 COLS) */}
          <div className="lg:col-span-4 space-y-5">
            {/* CARD: AI TRIAGE */}
            <div className="p-6 rounded-[28px] bg-[#111216] text-white border border-white/10 shadow-[0_24px_50px_rgba(0,0,0,0.3)] relative overflow-hidden">
              <div
                className="absolute -right-12 -top-12 w-48 h-48 rounded-full pointer-events-none"
                style={{
                  background: "radial-gradient(circle, rgba(227,32,43,0.35) 0%, transparent 70%)",
                }}
              />

              <div className="relative z-10 flex items-center justify-between mb-4">
                <span className="text-xs font-mono uppercase tracking-wider text-[#E3202B] font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#E3202B] ae-pulse-glow" />
                  AI triage
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-950 text-red-300 border border-red-800">
                  {topTriagePatient ? topTriagePatient.severity : "Clear"}
                </span>
              </div>

              {topTriagePatient ? (
                <div className="relative z-10 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-red-500/20 text-[#E3202B] flex items-center justify-center flex-shrink-0 mt-0.5">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white">{topTriagePatient.name}</h4>
                      <p className="text-[11px] text-white/60">
                        {topTriagePatient.code} · {topTriagePatient.preferredLanguage}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-white/80 leading-relaxed">
                    BP: <span className="text-[#FF8A90] font-semibold">{topTriagePatient.bp || "Not set"}</span>
                    {topTriagePatient.medicalHistory
                      ? ` · History: ${topTriagePatient.medicalHistory}`
                      : ""}
                    {topTriagePatient.allergies
                      ? ` · Allergies: ${topTriagePatient.allergies}`
                      : ""}
                  </p>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setTriageAcknowledged((v) => !v)}
                      className={`flex-1 py-2.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        triageAcknowledged
                          ? "bg-emerald-600 text-white"
                          : "bg-white text-[#1D1F22] hover:bg-slate-100 shadow-xs"
                      }`}
                    >
                      {triageAcknowledged ? "✓ Acknowledged" : "Acknowledge"}
                    </button>
                    <Link
                      href="/doctor/appointments"
                      className="flex-1 py-2.5 rounded-full text-xs font-semibold border border-white/20 text-white hover:bg-white/10 text-center transition-all cursor-pointer"
                    >
                      View Appointments
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="relative z-10 space-y-2 py-2">
                  <p className="text-xs font-semibold text-white">0 triage alerts right now</p>
                  <p className="text-[11px] text-white/60 leading-relaxed">
                    Flagged vitals and patient risk patterns from your consultations will surface here automatically.
                  </p>
                </div>
              )}
            </div>

            {/* CARD: QUICK ACTIONS */}
            <div className="p-6 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-3">
                Quick actions
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  href="/doctor/appointments"
                  className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 hover:bg-slate-100 transition-all cursor-pointer block"
                >
                  <svg className="w-4 h-4 text-[#E3202B]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  <h4 className="text-xs font-bold text-[#1D1F22] mt-1.5">Appointments</h4>
                  <p className="text-[10px] text-[#64748B]">{metrics.pendingConsults} active</p>
                </Link>

                <a
                  href="#schedule-settings"
                  className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 hover:bg-slate-100 transition-all cursor-pointer block"
                >
                  <svg className="w-4 h-4 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <h4 className="text-xs font-bold text-[#1D1F22] mt-1.5">Schedule &amp; Fees</h4>
                  <p className="text-[10px] text-[#64748B]">Slots &amp; pricing</p>
                </a>

                <Link
                  href="/doctor/articles"
                  className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 hover:bg-slate-100 transition-all cursor-pointer block"
                >
                  <svg className="w-4 h-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                  <h4 className="text-xs font-bold text-[#1D1F22] mt-1.5">Write article</h4>
                  <p className="text-[10px] text-[#64748B]">{metrics.articlesTotal} submitted</p>
                </Link>

                <Link
                  href="/doctor/patients"
                  className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 hover:bg-slate-100 transition-all cursor-pointer block"
                >
                  <svg className="w-4 h-4 text-[#E3202B]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  <h4 className="text-xs font-bold text-[#1D1F22] mt-1.5">Patient directory</h4>
                  <p className="text-[10px] text-[#64748B]">{metrics.activePatients} assigned</p>
                </Link>
              </div>
            </div>

            {/* CARD: COHORT SNAPSHOT */}
            <div className="p-6 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] text-center">
              <h3 className="text-xs font-semibold text-[#1D1F22]">Cohort snapshot</h3>
              <p className="text-[11px] text-[#64748B]">
                Your {metrics.activePatients} active {metrics.activePatients === 1 ? "patient" : "patients"}
              </p>

              <div className="relative w-28 h-28 mx-auto my-4 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="38" className="stroke-slate-100" strokeWidth="6" fill="none" />
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    stroke="#E3202B"
                    strokeWidth="6"
                    strokeDasharray={2 * Math.PI * 38}
                    strokeDashoffset={
                      metrics.activePatients > 0 ? 2 * Math.PI * 38 * 0.25 : 2 * Math.PI * 38
                    }
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-extrabold text-[#1D1F22]">
                    {metrics.activePatients}
                  </span>
                  <span className="text-[10px] text-[#64748B] font-mono">assigned</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                <div>
                  <p className="text-xs font-bold text-[#1D1F22]">{cohortAverages.avgBmi}</p>
                  <span className="text-[10px] text-[#64748B]">avg BMI</span>
                </div>
                <div>
                  <p className="text-xs font-bold text-amber-600">{cohortAverages.avgSleep}</p>
                  <span className="text-[10px] text-[#64748B]">avg sleep</span>
                </div>
                <div>
                  <p className="text-xs font-bold text-[#E3202B]">{cohortAverages.attentionCount}</p>
                  <span className="text-[10px] text-[#64748B]">attention</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-[#94A3B8] pt-4">
          AI outputs support clinical judgement and are never used to diagnose or prescribe without a doctor&apos;s review.
        </p>
      </main>
    </div>
  );
}
