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
} from "lucide-react";
import {
  getSession,
  getAuthHeaders,
  UserProfile,
  fetchCurrentSession,
  ClientCreditStatus,
} from "@/lib/auth";
import { getLatestHealthReport, type PatientHealthReport } from "@/lib/patientStore";
import { formatJoinOpenTime, getJoinWindowState } from "@/lib/appointmentAttendance";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import PatientMissedConsultBanner from "@/components/appointments/PatientMissedConsultBanner";
import ConsultationVideoRoom from "@/components/appointments/ConsultationVideoRoom";
import AiAssistantDrawer from "@/components/ai/AiAssistantDrawer";
import { useI18n } from "@/lib/i18n/I18nProvider";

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
    title: "dash.health_check",
    subtitle: "dash.health_check_d",
    icon: Activity,
    accent: "bg-rose-50 text-[#C8161F] border-rose-100",
  },
  {
    href: "/body-explorer",
    title: "dash.body",
    subtitle: "dash.body_d",
    icon: UserCheck,
    accent: "bg-sky-50 text-sky-600 border-sky-100",
  },
  {
    href: "/doctors",
    title: "common.book_doctor",
    subtitle: "dash.doctor_d",
    icon: Stethoscope,
    accent: "bg-violet-50 text-violet-600 border-violet-100",
  },
  {
    href: "/stories",
    title: "dash.stories",
    subtitle: "dash.stories_d",
    icon: BookOpen,
    accent: "bg-amber-50 text-amber-600 border-amber-100",
  },
] as const;

export default function DashboardPage() {
  const { t, tv, formatDate } = useI18n();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [credits, setCredits] = useState<ClientCreditStatus | null>(null);
  const [upcomingBookings, setUpcomingBookings] = useState<UpcomingAppointmentItem[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [activeVideoAppt, setActiveVideoAppt] = useState<UpcomingAppointmentItem | null>(null);
  // Ticks so the join buttons switch on by themselves at the 5-minute mark.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);
  const [healthReport, setHealthReport] = useState<PatientHealthReport | null>(null);
  /** Only readings the patient actually saved; nothing is filled in. */
  const [liveVitals, setLiveVitals] = useState<{ bp?: string; bmi?: number; sleepHours?: number } | null>(null);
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

    fetchCurrentSession({ maxAgeMs: 5000, includeCredits: true }).then(({ user: serverUser, credits: serverCredits }) => {
      if (serverUser) {
        setUser(serverUser);
        if (serverUser.id) {
          void getAuthHeaders().then((headers) => {
            if (!headers.Authorization) return;
            fetch(`/api/patient/data?userId=${encodeURIComponent(serverUser.id)}`, { headers })
              .then((r) => r.json())
              .then((pJson) => {
                const health = pJson?.health;
                if (!health) return;
                setLiveVitals({
                  bp: health.bp ? String(health.bp) : undefined,
                  bmi: Number(health.bmi) || undefined,
                  sleepHours: Number(health.sleepHours) || undefined,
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

  const firstName = (user?.name || t("common.patient")).replace(/^Dr\.?\s+/i, "").split(" ")[0];
  const trialExhausted = credits ? credits.availableCredits <= 0 : false;
  const appDownloadUrl = process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || "https://aethriz.com/download";

  const bpMatch = liveVitals?.bp?.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  const sysBp = bpMatch ? Number(bpMatch[1]) : healthReport?.systolicBp;
  const diaBp = bpMatch ? Number(bpMatch[2]) : healthReport?.diastolicBp;
  const bpCategory = !sysBp || !diaBp ? undefined : sysBp >= 140 || diaBp >= 90 ? "High (Stage 2)" : sysBp >= 130 || diaBp >= 80 ? "High (Stage 1)" : sysBp < 90 || diaBp < 60 ? "Low" : sysBp >= 120 ? "Elevated" : "Normal";
  const bmiVal = liveVitals?.bmi ?? (Number(healthReport?.bmi) || undefined);
  const bmiCategory = bmiVal === undefined ? undefined : bmiVal < 18.5 ? "Underweight" : bmiVal < 25 ? "Normal" : bmiVal < 30 ? "Overweight" : "Obese";
  const sleepHours = liveVitals?.sleepHours ?? healthReport?.sleepHours;
  const sleepScore = sleepHours ? Math.min(100, Math.max(40, Math.round((sleepHours / 8) * 100))) : undefined;

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1D1F22] pb-16 relative overflow-x-clip">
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
              {t("dash.hub")}
            </p>
            <h1
              className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              {t("dash.hello", { name: firstName })}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/health-analysis"
              className="tap inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white shadow-[0_8px_20px_rgba(227,32,43,0.24)] hover:opacity-95 transition-all"
              style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
            >
              <Sparkles className="w-4 h-4" />
              <span>{t("dash.health_check")}</span>
            </Link>
          </div>
        </motion.div>

        {/* Missed Consultation Alert & Reschedule System */}
        <PatientMissedConsultBanner />

        {/* BENTO ROW 1: Upcoming Appointments + Visual Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
          {/* Card 1: Upcoming Appointments */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="lg:col-span-5 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)] flex flex-col justify-between"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#1D1F22]">{t("dash.upcoming")}</h2>
                <p className="text-xs text-[#545B61]">{t("dash.upcoming_d")}</p>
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
                  ? t("dash.n_upcoming", { n: upcomingBookings.length })
                  : t("dash.none")}
              </span>
            </div>

            {loadingBookings ? (
              <div className="py-10 text-center text-xs font-medium text-[#545B61]">
                {t("dash.loading")}
              </div>
            ) : upcomingBookings.length > 0 ? (
              <div className="space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-2.5">
                  {upcomingBookings.slice(0, 3).map((appt) => {
                    const dt = new Date(appt.scheduledAt);
                    const dateLabel = Number.isNaN(dt.getTime())
                      ? appt.scheduledAt
                      : formatDate(dt, {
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
                              {tv(appt.doctorSpecialty)}
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide flex-shrink-0 ${
                              appt.status === "confirmed"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {tv(appt.status)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#545B61]">
                          <span className="inline-flex items-center gap-1 font-medium text-[#1D1F22]">
                            <Clock className="w-3.5 h-3.5 text-[#E3202B]" />
                            {dateLabel}
                          </span>

                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-600">
                              {isOnline ? (
                                <Video className="w-3 h-3 text-rose-500" />
                              ) : (
                                <MapPin className="w-3 h-3 text-slate-500" />
                              )}
                              {isOnline ? t("opt.video") : t("dash.clinic")}
                            </span>

                            {isOnline && (() => {
                              // Enabled from 5 minutes before the scheduled time, same as the other join buttons.
                              const joinWindow = getJoinWindowState(appt.scheduledAt, nowMs, appt.status);
                              const opensAt = formatJoinOpenTime(appt.scheduledAt);
                              return (
                                <button
                                  type="button"
                                  disabled={!joinWindow.canJoin}
                                  onClick={() => {
                                    if (joinWindow.canJoin) setActiveVideoAppt(appt);
                                  }}
                                  title={joinWindow.canJoin ? undefined : `Opens 5 minutes before (${opensAt})`}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                                    joinWindow.canJoin
                                      ? "bg-[#E3202B] hover:bg-[#C8161F] text-white cursor-pointer"
                                      : "bg-slate-200 text-slate-500 cursor-not-allowed"
                                  }`}
                                >
                                  <Video className="w-3 h-3" />
                                  <span>{joinWindow.canJoin ? t("dash.join") : `Opens ${opensAt}`}</span>
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                  <Link
                    href="/booking"
                    className="tap inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8161F] hover:underline"
                  >
                    <span>
                      {upcomingBookings.length > 3
                        ? t("dash.view_all", { n: upcomingBookings.length })
                        : t("dash.manage")}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href="/doctors"
                    className="tap inline-flex items-center text-xs font-semibold text-[#545B61] hover:text-[#1D1F22]"
                  >
                    {t("dash.new")}
                  </Link>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center bg-slate-50/80 rounded-2xl border border-dashed border-slate-200 px-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#C8161F] flex items-center justify-center mx-auto mb-3">
                  <Calendar className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#1D1F22] mb-1">
                  {t("dash.no_up")}
                </p>
                <p className="text-xs text-[#545B61] mb-4">
                  {t("dash.no_up_d")}
                </p>
                <Link
                  href="/doctors"
                  className="tap inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  <span>{t("common.book_doctor")}</span>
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
                <h2 className="text-base font-bold text-[#1D1F22]">{t("dash.what")}</h2>
                <p className="text-xs text-[#545B61]">{t("dash.what_d")}</p>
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

                    <Link href={item.href} className="tap block after:absolute after:inset-0 after:rounded-[inherit]">
                      <h3 className="text-sm font-bold text-[#1D1F22] group-hover:text-[#E3202B] transition-colors flex items-center justify-between">
                        <span>{t(item.title)}</span>
                        <ArrowRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                      </h3>
                      <p className="text-xs text-[#545B61] mt-0.5">{t(item.subtitle)}</p>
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
                <h2 className="text-base font-bold text-[#1D1F22]">{t("dash.guide")}</h2>
                <p className="text-xs text-[#545B61]">{t("home.lang_count")}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  step: "1",
                  title: t("dash.s1"),
                  desc: t("dash.s1_d"),
                },
                {
                  step: "2",
                  title: t("dash.s2"),
                  desc: t("dash.s2_d"),
                },
                {
                  step: "3",
                  title: t("dash.s3"),
                  desc: t("dash.s3_d"),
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
                {trialExhausted ? t("dash.trial_done") : t("dash.trial")}
              </span>
              <h2 className="text-xl font-bold tracking-tight mb-2">
                {trialExhausted
                  ? t("dash.cont_app")
                  : t("dash.try_ai")}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed mb-5">
                {trialExhausted
                  ? t("dash.done_d")
                  : t("dash.try_d")}
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-2.5">
              <a
                href={appDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tap inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white text-[#1D1F22] text-xs font-bold hover:bg-rose-50 transition-colors"
              >
                <Smartphone className="w-4 h-4 text-[#E3202B]" />
                <span>{t("dash.install")}</span>
              </a>
              <Link
                href="/doctors"
                className="tap inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
              >
                <span>{t("dash.book_doc")}</span>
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
          overallScore: healthReport?.vitalityScore,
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
