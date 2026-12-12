"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  Camera,
  UserCheck,
  Stethoscope,
  BookOpen,
  Smartphone,
  ArrowRight,
  Sparkles,
  HeartPulse,
  Moon,
  Apple,
  Droplets,
} from "lucide-react";
import { getSession, isDemoSession, UserProfile, fetchCurrentSession, ClientCreditStatus } from "@/lib/auth";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import PatientMissedConsultBanner from "@/components/appointments/PatientMissedConsultBanner";
import { getLatestHealthReport, PatientHealthReport } from "@/lib/patientStore";

const QUICK_ACTIONS = [
  {
    href: "/health-analysis",
    title: "AI Health Check",
    subtitle: "Lifestyle & vitality report",
    icon: Activity,
    accent: "bg-rose-50 text-[#E3202B] border-rose-100",
  },
  {
    href: "/food-scanner",
    title: "Scan Food",
    subtitle: "Calories, protein & fibre",
    icon: Camera,
    accent: "bg-emerald-50 text-emerald-600 border-emerald-100",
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
  const [healthReport, setHealthReport] = useState<PatientHealthReport | null>(null);
  const [credits, setCredits] = useState<ClientCreditStatus | null>(null);

  useEffect(() => {
    const session = getSession();
    setUser(
      session || {
        id: "usr-pat-01",
        name: "Priyadarshini Rao",
        email: "patient@aethriz.com",
        role: "patient",
        diet: "Vegetarian",
        goals: ["Blood sugar", "Heart health"],
        language: "en",
      }
    );

    const rep = getLatestHealthReport();
    if (rep) setHealthReport(rep);

    fetchCurrentSession().then(({ user: serverUser, credits: serverCredits }) => {
      if (serverUser) setUser(serverUser);
      if (serverCredits) setCredits(serverCredits);
    });
  }, []);

  const firstName = (user?.name || "Friend").replace(/^Dr\.?\s+/i, "").split(" ")[0];
  const hasTelemetry = Boolean(healthReport || isDemoSession(user));

  const overallScore = healthReport
    ? healthReport.vitalityScore
    : isDemoSession(user)
    ? 86
    : 0;

  const pillars = [
    {
      label: "Heart",
      score: healthReport
        ? healthReport.bpCategory === "Normal"
          ? 92
          : healthReport.bpCategory === "Elevated"
          ? 80
          : 64
        : isDemoSession(user)
        ? 82
        : 0,
      icon: HeartPulse,
    },
    {
      label: "Sugar",
      score: healthReport
        ? healthReport.sugarCategory === "Normal"
          ? 90
          : healthReport.sugarCategory === "Borderline"
          ? 72
          : 58
        : isDemoSession(user)
        ? 74
        : 0,
      icon: Droplets,
    },
    {
      label: "Nutrition",
      score: healthReport
        ? healthReport.activityLevel === "Active" || healthReport.activityLevel === "Moderate"
          ? 92
          : 82
        : isDemoSession(user)
        ? 90
        : 0,
      icon: Apple,
    },
    {
      label: "Sleep",
      score: healthReport
        ? healthReport.sleepHours >= 7 && healthReport.sleepHours <= 9
          ? 92
          : Math.max(58, Math.round((healthReport.sleepHours / 7.5) * 86))
        : isDemoSession(user)
        ? 88
        : 0,
      icon: Moon,
    },
  ];

  const getScoreColor = (s: number) => {
    if (s >= 80) return { bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-700" };
    if (s >= 65) return { bar: "bg-amber-500", dot: "bg-amber-500", text: "text-amber-700" };
    return { bar: "bg-[#E3202B]", dot: "bg-[#E3202B]", text: "text-[#C8161F]" };
  };

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (circumference * overallScore) / 100;

  const trialExhausted = credits ? credits.availableCredits <= 0 : false;
  const appDownloadUrl = process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || "https://aethriz.com/download";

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

        {/* BENTO ROW 1: Health Score + Visual Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-5">
          {/* Card 1: Animated Health Score Ring */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="lg:col-span-5 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-base font-bold text-[#1D1F22]">Vitality Overview</h2>
                <p className="text-xs text-[#545B61]">Color-coded for quick reading</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold ${
                  hasTelemetry
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    hasTelemetry ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                {hasTelemetry ? "Updated" : "Ready"}
              </span>
            </div>

            {hasTelemetry ? (
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="relative w-32 h-32 flex-shrink-0 flex items-center justify-center">
                  <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
                    <circle
                      cx="60"
                      cy="60"
                      r={radius}
                      fill="none"
                      stroke="#F1F5F9"
                      strokeWidth="10"
                    />
                    <motion.circle
                      cx="60"
                      cy="60"
                      r={radius}
                      fill="none"
                      stroke="#E3202B"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      initial={{ strokeDashoffset: circumference }}
                      animate={{ strokeDashoffset: targetOffset }}
                      transition={{ duration: 1.1, ease: "easeOut" }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-3xl font-bold text-[#1D1F22]">{overallScore}</span>
                    <span className="text-[11px] font-medium text-[#545B61]">of 100</span>
                  </div>
                </div>

                <div className="flex-1 w-full space-y-3">
                  {pillars.map((p) => {
                    const Icon = p.icon;
                    const c = getScoreColor(p.score);
                    return (
                      <div key={p.label}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#1D1F22]">
                            <Icon className="w-3.5 h-3.5 text-slate-500" />
                            {p.label}
                          </span>
                          <span className={`font-bold ${c.text}`}>{p.score}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${p.score}%` }}
                            transition={{ duration: 0.8, ease: "easeOut" }}
                            className={`h-full rounded-full ${c.bar}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-6 text-center bg-slate-50/80 rounded-2xl border border-dashed border-slate-200 px-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#E3202B] flex items-center justify-center mx-auto mb-3">
                  <Activity className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#1D1F22] mb-1">
                  No health check yet
                </p>
                <p className="text-xs text-[#545B61] mb-4">
                  Complete a 1-minute check to see your visual score & charts.
                </p>
                <Link
                  href="/health-analysis"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                >
                  <span>Start Check</span>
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
                {trialExhausted ? "WEB TRIAL COMPLETED" : "1-TIME FREE WEB TRIAL"}
              </span>
              <h2 className="text-xl font-bold tracking-tight mb-2">
                {trialExhausted
                  ? "Continue on the Aethriz App"
                  : "Try AI Health & Food Scan Free"}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed mb-5">
                {trialExhausted
                  ? "Your one-time web trial is complete. Install the Aethriz mobile app for unlimited scans and doctor sync."
                  : "Enjoy one free AI trial on the website. For unlimited daily tracking and doctor sync, install the Aethriz mobile app."}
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
    </div>
  );
}
