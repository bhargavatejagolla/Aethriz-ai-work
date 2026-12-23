"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  Calendar,
  Clock,
  UserCheck,
  Stethoscope,
  BookOpen,
  Smartphone,
  ArrowRight,
  Sparkles,
  Video,
  MapPin,
  HeartPulse,
  Moon,
  Scale,
} from "lucide-react";
import {
  getSession,
  getAuthHeaders,
  UserProfile,
  fetchCurrentSession,
  ClientCreditStatus,
} from "@/lib/auth";
import { getLatestHealthReport, type PatientHealthReport } from "@/lib/patientStore";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import PatientMissedConsultBanner from "@/components/appointments/PatientMissedConsultBanner";
import ConsultationVideoRoom from "@/components/appointments/ConsultationVideoRoom";
import AiAssistantDrawer from "@/components/ai/AiAssistantDrawer";

interface UpcomingAppointmentItem {
  id: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  scheduledAt: string;
  type: string;
  status: string;
  notes: string;
}

const QUICK_ACTIONS = [
  {
    href: "/health-analysis",
    title: "AI Health Check",
    subtitle: "Lifestyle & vitality report",
    icon: Activity,
    accent: "bg-rose-50 text-[#E3202B] border-rose-100",
  },
  {
    href: "/body-explorer",
    title: "3D Body Explorer",
    subtitle: "Interactive organs & age view",
    icon: UserCheck,
    accent: "bg-sky-50 text-sky-600 border-sky-100",
  },
  {
    href: "/doctors",
    title: "Book a Doctor",
    subtitle: "Video or clinic visit",
    icon: Stethoscope,
    accent: "bg-violet-50 text-violet-600 border-violet-100",
  },
  {
    href: "/stories",
    title: "Patient Stories",
    subtitle: "Real recovery journeys",
    icon: BookOpen,
    accent: "bg-amber-50 text-amber-600 border-amber-100",
  },
];

export default function DashboardPage() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [credits, setCredits] = useState<ClientCreditStatus | null>(null);
  const [upcomingBookings, setUpcomingBookings] = useState<UpcomingAppointmentItem[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [activeVideoAppt, setActiveVideoAppt] = useState<UpcomingAppointmentItem | null>(null);
  const [healthReport, setHealthReport] = useState<PatientHealthReport | null>(null);
  const [liveVitals, setLiveVitals] = useState<{
    systolicBp: number;
    diastolicBp: number;
    bpCategory: string;
    bmi: number;
    sleepHours: number;
  } | null>(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);

  const loadUpcomingBookings = React.useCallback(async () => {
    setLoadingBookings(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setUpcomingBookings([]);
        return;
      }
      const res = await fetch("/api/appointments", {
        headers,
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success && Array.isArray(json.appointments)) {
        const cutoffMs = Date.now() - 15 * 60 * 1000;
        const upcoming = (json.appointments as UpcomingAppointmentItem[])
          .filter((a) => {
            if (a.status === "cancelled" || a.status === "completed") return false;
            const ms = new Date(a.scheduledAt).getTime();
            return Number.isFinite(ms) && ms >= cutoffMs;
          })
          .sort(
            (a, b) =>
              new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
          );
        setUpcomingBookings(upcoming);
      }
    } catch {
      // ignore fetch error
    } finally {
      setLoadingBookings(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const latestReport = getLatestHealthReport();
    void Promise.resolve().then(() => {
      if (!active) return;
      const session = getSession();
      if (session) setUser(session);
      if (latestReport) setHealthReport(latestReport);
    });

    fetchCurrentSession().then(({ user: serverUser, credits: serverCredits }) => {
      if (serverUser) {
        setUser(serverUser);
        if (serverUser.id) {
          void getAuthHeaders().then((headers) => {
            if (!headers.Authorization) return;
            fetch(`/api/patient/data?userId=${encodeURIComponent(serverUser.id)}`, { headers })
              .then((r) => r.json())
              .then((pJson) => {
                const pd = pJson?.data;
                if (!pd) return;
                const bpStr = String(pd.bp || "");
                const bpMatch = bpStr.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
                const sys = bpMatch ? Number(bpMatch[1]) : latestReport?.systolicBp ?? 118;
                const dia = bpMatch ? Number(bpMatch[2]) : latestReport?.diastolicBp ?? 76;
                const other = (pd.other_details || {}) as Record<string, unknown>;
                const bmiVal = pd.bmi ? Number(pd.bmi) : latestReport ? Number(latestReport.bmi) : 23.1;
                const sleepVal = other.sleep_hours ? Number(other.sleep_hours) : latestReport?.sleepHours ?? 7.2;
                const cat =
                  sys >= 140 || dia >= 90
                    ? "High (Stage 2)"
                    : sys >= 130 || dia >= 80
                    ? "High (Stage 1)"
                    : sys >= 120 && dia < 80
                    ? "Elevated"
                    : sys < 90 || dia < 60
                    ? "Low"
                    : "Normal";
                setLiveVitals({
                  systolicBp: sys,
                  diastolicBp: dia,
                  bpCategory: cat,
                  bmi: Number.isFinite(bmiVal) ? bmiVal : 23.1,
                  sleepHours: Number.isFinite(sleepVal) ? sleepVal : 7.2,
                });
              })
              .catch(() => {});
          });
        }
      }
      if (serverCredits) setCredits(serverCredits);
      void loadUpcomingBookings();
    });

    return () => {
      active = false;
    };
  }, [loadUpcomingBookings]);

  const firstName = (user?.name || "Friend").replace(/^Dr\.?\s+/i, "").split(" ")[0];
  const trialExhausted = credits ? credits.availableCredits <= 0 : false;
  const appDownloadUrl = process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || "https://aethriz.com/download";

  const sysBp = liveVitals?.systolicBp ?? healthReport?.systolicBp ?? 118;
  const diaBp = liveVitals?.diastolicBp ?? healthReport?.diastolicBp ?? 76;
  const bpCategory =
    liveVitals?.bpCategory ??
    healthReport?.bpCategory ??
    (sysBp >= 130 || diaBp >= 80 ? "Elevated" : "Normal");
  const bmiVal = liveVitals?.bmi ?? (healthReport ? Number(healthReport.bmi) : 23.1);
  const bmiCategory =
    bmiVal < 18.5 ? "Underweight" : bmiVal < 25 ? "Normal" : bmiVal < 30 ? "Overweight" : "Obese";
  const sleepHours = liveVitals?.sleepHours ?? healthReport?.sleepHours ?? 7.2;
  const sleepScore = Math.min(100, Math.max(40, Math.round((sleepHours / 8) * 100)));
  const suggestDoctor = bpCategory !== "Normal" || bmiVal < 18.5 || bmiVal >= 25 || sleepHours < 6.5;

  const vitalsNextSteps = [
    bpCategory === "Normal"
      ? "Keep blood pressure steady with 150 min/week of brisk walking and moderate sodium."
      : "Your BP is outside optimal (<120/80 mmHg) — log morning readings and consider booking a doctor.",
    bmiVal >= 18.5 && bmiVal < 25
      ? "BMI is in the healthy range — maintain balanced protein, fiber, and hydration."
      : "Adjust meal portions with high-fiber vegetables and lean protein, or review with a clinician.",
    sleepHours >= 7
      ? "Sleep duration supports recovery — keep a consistent bedtime and wake window."
      : "Aim for 7–8 hours of sleep; limit screens 45 minutes before bed and caffeine after 2 PM.",
  ];

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1D1F22] pb-16 relative overflow-x-hidden">
      {/* Subtle Ambient Top Glow */}
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 h-72 opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% 0%, rgba(227, 32, 43, 0.12), transparent 70%)",
        }}
      />

      <PatientNavbar activeTab="dashboard" />

      <main className="relative z-10 max-w-[1220px] mx-auto px-4 sm:px-6 pt-8">
        {/* Clean Greeting Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C8161F] mb-1">
              AETHRIZ PATIENT HUB
            </p>
            <h1
              className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Hello, {firstName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/health-analysis"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white shadow-[0_8px_20px_rgba(227,32,43,0.24)] hover:opacity-95 transition-all"
              style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
            >
              <Sparkles className="w-4 h-4" />
              <span>AI Health Check</span>
            </Link>
          </div>
        </motion.div>

        {/* Missed Consultation Alert & Reschedule System */}
        <PatientMissedConsultBanner />

        {/* Vitals, BP, BMI & Sleep Score Explanation Card */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.03 }}
          className="mb-5 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)] space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2
                className="text-base sm:text-lg font-bold text-[#1D1F22]"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                Vitals, BP, BMI &amp; Sleep Scores
              </h2>
              <p className="text-xs text-[#545B61]">
                Plain-language explanation of your latest readings with simple next steps
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAiDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-rose-50 hover:bg-rose-100 text-[#C8161F] border border-rose-200/80 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Explain Vitals with AI</span>
              </button>
              <Link
                href="/doctors"
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
                  suggestDoctor
                    ? "bg-[#1D1F22] hover:bg-black text-white"
                    : "bg-slate-100 hover:bg-slate-200 text-[#1D1F22]"
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5 text-[#E3202B]" />
                <span>{suggestDoctor ? "Suggested: Book a Doctor" : "Book a Doctor"}</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="rounded-2xl bg-[#FAFBFD] border border-slate-200/80 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#545B61]">
                  <HeartPulse className="w-4 h-4 text-[#E3202B]" />
                  Blood Pressure
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    bpCategory === "Normal"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : bpCategory === "Elevated"
                      ? "bg-amber-50 text-amber-800 border border-amber-200"
                      : "bg-rose-50 text-[#C8161F] border border-rose-200"
                  }`}
                >
                  {bpCategory}
                </span>
              </div>
              <p className="text-xl font-bold text-[#1D1F22]">
                {sysBp}/{diaBp} <span className="text-xs font-medium text-[#545B61]">mmHg</span>
              </p>
              <p className="text-xs text-[#545B61] leading-relaxed">
                {bpCategory === "Normal"
                  ? "Healthy arterial pressure (<120/80). Supports heart and kidney longevity."
                  : "Above optimal (<120/80). Monitor daily and review with a physician."}
              </p>
            </div>

            <div className="rounded-2xl bg-[#FAFBFD] border border-slate-200/80 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#545B61]">
                  <Scale className="w-4 h-4 text-sky-600" />
                  BMI Score
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-[#1D1F22]">
                  {bmiCategory}
                </span>
              </div>
              <p className="text-xl font-bold text-[#1D1F22]">
                {bmiVal} <span className="text-xs font-medium text-[#545B61]">kg/m²</span>
              </p>
              <p className="text-xs text-[#545B61] leading-relaxed">
                {bmiCategory === "Normal"
                  ? "Balanced body mass index (18.5–24.9) for metabolic and joint health."
                  : "Outside 18.5–24.9 — pair nutrition adjustments with regular movement."}
              </p>
            </div>

            <div className="rounded-2xl bg-[#FAFBFD] border border-slate-200/80 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#545B61]">
                  <Moon className="w-4 h-4 text-indigo-600" />
                  Sleep Score
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {sleepHours} hrs/night
                </span>
              </div>
              <p className="text-xl font-bold text-[#1D1F22]">
                {sleepScore} <span className="text-xs font-medium text-[#545B61]">/ 100</span>
              </p>
              <p className="text-xs text-[#545B61] leading-relaxed">
                {sleepHours >= 7
                  ? "Good nightly recovery window supporting hormone and glucose balance."
                  : "Under 7 hours — prioritize earlier wind-down to lower daily fatigue."}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#C8161F]">
                Simple Next Steps
              </p>
              <ul className="text-xs text-[#475569] space-y-1">
                {vitalsNextSteps.map((step, idx) => (
                  <li key={idx}>• {step}</li>
                ))}
              </ul>
            </div>
            <Link
              href="/health-analysis"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E3202B] hover:underline flex-shrink-0"
            >
              <span>Update vitals</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </motion.section>

        {/* BENTO ROW 1: Upcoming Appointments + Visual Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
          {/* Card 1: Upcoming Appointments */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="lg:col-span-5 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-[#1D1F22]">Upcoming Bookings</h2>
                <p className="text-xs text-[#545B61]">Your scheduled doctor consultations</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold ${
                  upcomingBookings.length > 0
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    upcomingBookings.length > 0 ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                {upcomingBookings.length > 0
                  ? `${upcomingBookings.length} Upcoming`
                  : "None Scheduled"}
              </span>
            </div>

            {loadingBookings ? (
              <div className="py-10 text-center text-xs font-medium text-[#545B61]">
                Loading your upcoming bookings…
              </div>
            ) : upcomingBookings.length > 0 ? (
              <div className="space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-2.5">
                  {upcomingBookings.slice(0, 3).map((appt) => {
                    const dt = new Date(appt.scheduledAt);
                    const dateLabel = Number.isNaN(dt.getTime())
                      ? appt.scheduledAt
                      : dt.toLocaleString("en-IN", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        });
                    const isOnline = appt.type !== "offline";

                    return (
                      <div
                        key={appt.id}
                        className="rounded-2xl border border-slate-200/80 bg-[#FAFBFD] p-3.5 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#1D1F22] truncate">
                              {appt.doctorName}
                            </p>
                            <p className="text-[11px] text-[#545B61] truncate">
                              {appt.doctorSpecialty}
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide flex-shrink-0 ${
                              appt.status === "confirmed"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {appt.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#545B61]">
                          <span className="inline-flex items-center gap-1 font-medium text-[#1D1F22]">
                            <Clock className="w-3.5 h-3.5 text-[#E3202B]" />
                            {dateLabel}
                          </span>

                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">
                              {isOnline ? (
                                <Video className="w-3 h-3 text-rose-500" />
                              ) : (
                                <MapPin className="w-3 h-3 text-slate-500" />
                              )}
                              {isOnline ? "Video" : "Clinic"}
                            </span>

                            {isOnline && (
                              <button
                                type="button"
                                onClick={() => setActiveVideoAppt(appt)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-[10px] font-semibold transition-colors cursor-pointer"
                              >
                                <Video className="w-3 h-3" />
                                <span>Join Call</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                  <Link
                    href="/booking"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E3202B] hover:underline"
                  >
                    <span>
                      {upcomingBookings.length > 3
                        ? `View all ${upcomingBookings.length} bookings`
                        : "Manage bookings"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href="/doctors"
                    className="text-xs font-semibold text-[#545B61] hover:text-[#1D1F22]"
                  >
                    + New booking
                  </Link>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center bg-slate-50/80 rounded-2xl border border-dashed border-slate-200 px-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#E3202B] flex items-center justify-center mx-auto mb-3">
                  <Calendar className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#1D1F22] mb-1">
                  No upcoming bookings
                </p>
                <p className="text-xs text-[#545B61] mb-4">
                  Book an online video or clinic visit with a verified Aethriz doctor.
                </p>
                <Link
                  href="/doctors"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  <span>Book a Doctor</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </motion.section>

          {/* Card 2: Visual-First Quick Actions (Accessible for everyone) */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.1 }}
            className="lg:col-span-7 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)]"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-[#1D1F22]">What would you like to do?</h2>
                <p className="text-xs text-[#545B61]">Choose a service to get started</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {QUICK_ACTIONS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.href}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08 + idx * 0.04 }}
                    whileHover={{ y: -3 }}
                    className="group relative rounded-2xl border border-slate-200/80 bg-[#FAFBFD] hover:bg-white hover:shadow-md transition-all p-4 flex flex-col justify-between"
                  >
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div
                        className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${item.accent}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                    </div>

                    <Link href={item.href} className="block">
                      <h3 className="text-sm font-bold text-[#1D1F22] group-hover:text-[#E3202B] transition-colors flex items-center justify-between">
                        <span>{item.title}</span>
                        <ArrowRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                      </h3>
                      <p className="text-xs text-[#545B61] mt-0.5">{item.subtitle}</p>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          </motion.section>
        </div>

        {/* BENTO ROW 2: How It Works + 1-Time Free Trial & Mobile App */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Card 3: 3-Step Visual Guide */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.15 }}
            className="lg:col-span-7 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)]"
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-base font-bold text-[#1D1F22]">Easy 3-Step Guide</h2>
                <p className="text-xs text-[#545B61]">Available in 24+ languages</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  step: "1",
                  title: "Pick Your Language",
                  desc: "Switch the entire site to your preferred language.",
                },
                {
                  step: "2",
                  title: "Check Health or Food",
                  desc: "Enter simple numbers or snap a meal photo.",
                },
                {
                  step: "3",
                  title: "Explore or Book",
                  desc: "View 3D body parts or book a doctor visit.",
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="rounded-2xl bg-slate-50/90 border border-slate-200/60 p-4"
                >
                  <span className="w-7 h-7 rounded-full bg-[#1D1F22] text-white text-xs font-bold inline-flex items-center justify-center mb-2.5">
                    {s.step}
                  </span>
                  <h3 className="text-sm font-bold text-[#1D1F22] mb-1">{s.title}</h3>
                  <p className="text-xs text-[#545B61] leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </motion.section>

          {/* Card 4: One-Time Free AI Trial & App Handoff */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.2 }}
            className="lg:col-span-5 rounded-[28px] p-6 sm:p-7 text-white relative overflow-hidden flex flex-col justify-between"
            style={{
              background: "linear-gradient(145deg, #1D1F22 0%, #2C1216 65%, #4A1219 100%)",
            }}
          >
            <div className="relative z-10">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-white/10 border border-white/15 text-rose-200 mb-3">
                <Sparkles className="w-3 h-3" />
                {trialExhausted ? "FREE AI TRIAL COMPLETED" : "3 FREE AI ANALYSES"}
              </span>
              <h2 className="text-xl font-bold tracking-tight mb-2">
                {trialExhausted
                  ? "Continue on the Aethriz App"
                  : "Try AI Health & Food Scan Free"}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed mb-5">
                {trialExhausted
                  ? "Your 3 free AI analyses on the website are complete. Install the Aethriz mobile app for unlimited scans and doctor sync."
                  : "Enjoy 3 free AI analyses on the website. For unlimited daily tracking and doctor sync, install the Aethriz mobile app."}
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-2.5">
              <a
                href={appDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white text-[#1D1F22] text-xs font-bold hover:bg-rose-50 transition-colors"
              >
                <Smartphone className="w-4 h-4 text-[#E3202B]" />
                <span>Install Mobile App</span>
              </a>
              <Link
                href="/doctors"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
              >
                <span>Book Doctor</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </motion.section>
        </div>
      </main>

      {activeVideoAppt && (
        <ConsultationVideoRoom
          appointmentId={activeVideoAppt.id}
          role="patient"
          localName={user?.name || "Patient"}
          remoteName={activeVideoAppt.doctorName}
          onClose={() => setActiveVideoAppt(null)}
          onCallUpdated={() => {
            void loadUpcomingBookings();
          }}
        />
      )}

      <AiAssistantDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        title="Vitals & Health Assistant"
        subtitle="Personalized BP, BMI & sleep explanation"
        initialPrompt="Explain my vitals, BP, BMI, and sleep scores, and give me simple next steps or suggest booking a doctor."
        context={{
          systolicBP: sysBp,
          diastolicBP: diaBp,
          bpCategory,
          bmi: bmiVal,
          bmiCategory,
          sleepHours,
          sleepScore,
          overallScore: healthReport?.vitalityScore ?? 84,
        }}
        quickPrompts={[
          "Is my blood pressure normal?",
          "How can I improve my sleep score?",
          "Should I book a doctor?",
        ]}
      />
    </div>
  );
}
