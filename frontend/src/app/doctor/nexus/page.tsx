"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { NexusView } from "@/components/anatomy/NexusBodyScanner3D";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import { getSession } from "@/lib/auth";
import {
  EMPTY_WORKSPACE,
  fetchDoctorWorkspace,
  type DoctorWorkspaceData,
} from "@/lib/doctorWorkspace";

const NexusBodyScanner3D = dynamic(
  () => import("@/components/anatomy/NexusBodyScanner3D"),
  { ssr: false }
);

type CohortFilter = "All" | "Metabolic" | "Cardiovascular" | "Thyroid";

export default function DoctorNexusPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<DoctorWorkspaceData>(EMPTY_WORKSPACE);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCohort, setSelectedCohort] = useState<CohortFilter>("All");
  const [cameraView, setCameraView] = useState<NexusView>("front");
  const [activeOrgan, setActiveOrgan] = useState<"brain" | "lungs" | "heart" | "metabolic" | null>("heart");
  const [reviewedIds, setReviewedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const session = getSession();
    if (session && session.role === "patient") {
      router.push("/health-analysis");
      return;
    }

    void (async () => {
      try {
        const data = await fetchDoctorWorkspace();
        setWorkspace(data);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [router]);

  const cohortPatients = useMemo(() => {
    const list = workspace.consultPatients;
    if (selectedCohort === "All") return list;
    const kw = selectedCohort.toLowerCase();
    return list.filter((p) => {
      const hay = `${p.medicalHistory} ${p.goals.join(" ")} ${p.diet}`.toLowerCase();
      if (kw === "metabolic") return hay.includes("sugar") || hay.includes("diabet") || hay.includes("metabol") || hay.includes("weight");
      if (kw === "cardiovascular") return hay.includes("heart") || hay.includes("bp") || hay.includes("cardio") || hay.includes("cholest") || Boolean(p.bp);
      if (kw === "thyroid") return hay.includes("thyroid") || hay.includes("hormon");
      return true;
    });
  }, [workspace.consultPatients, selectedCohort]);

  const stats = useMemo(() => {
    const sleeps = cohortPatients
      .map((p) => p.sleepHours)
      .filter((v): v is number => typeof v === "number");
    const bmis = cohortPatients
      .map((p) => p.bmi)
      .filter((v): v is number => typeof v === "number");
    const flagged = cohortPatients.filter((p) => p.severity !== "Optimal");
    const withBp = cohortPatients.filter((p) => Boolean(p.bp));

    return {
      avgSleep: sleeps.length > 0 ? `${(sleeps.reduce((a, b) => a + b, 0) / sleeps.length).toFixed(1)} h` : "—",
      avgBmi: bmis.length > 0 ? (bmis.reduce((a, b) => a + b, 0) / bmis.length).toFixed(1) : "—",
      latestBp: withBp[0]?.bp || "—",
      flaggedCount: flagged.length,
    };
  }, [cohortPatients]);

  const upcomingAppointments = useMemo(
    () =>
      workspace.appointments.filter(
        (a) => a.status === "pending" || a.status === "confirmed"
      ),
    [workspace.appointments]
  );

  const triageList = useMemo(
    () =>
      cohortPatients.map((p) => ({
        id: p.id,
        patient: p.name,
        condition:
          p.medicalHistory ||
          (p.bp ? `BP ${p.bp}` : p.goals.length > 0 ? p.goals.slice(0, 2).join(", ") : "Routine check"),
        severity:
          p.severity === "Attention"
            ? ("ATTENTION" as const)
            : p.severity === "Watch"
              ? ("WATCH" as const)
              : ("OPTIMAL" as const),
        reviewed: Boolean(reviewedIds[p.id]),
      })),
    [cohortPatients, reviewedIds]
  );

  const toggleTriageReview = (id: string) => {
    setReviewedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const { metrics } = workspace;

  return (
    <div className="min-h-screen bg-[#F4F5F8] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-24 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <DoctorNavbar activeTab="nexus" />

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* SUBHEADER & COHORT SWITCHER */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1
              className="text-2xl sm:text-4xl font-light tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              AI analysis centre
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono tracking-wider font-bold bg-red-100/80 text-[#E3202B] border border-red-200 uppercase">
              LIVE
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["All", "Metabolic", "Cardiovascular", "Thyroid"] as const).map((cohort) => {
              const isActive = selectedCohort === cohort;
              return (
                <button
                  key={cohort}
                  type="button"
                  onClick={() => setSelectedCohort(cohort)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? "bg-[#E3202B] text-white shadow-xs"
                      : "bg-white text-[#475569] hover:bg-slate-100 border border-slate-200/80"
                  }`}
                >
                  {cohort === "All" ? "All cohorts" : cohort}
                </button>
              );
            })}

            <div className="px-3.5 py-1.5 rounded-full text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 flex items-center gap-1.5">
              <span>✓</span>
              <span>{cohortPatients.length} patients</span>
            </div>
          </div>
        </div>

        {/* 5-PHASE PIPELINE (LIVE METRICS) */}
        <div className="bg-white rounded-[28px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#E3202B] to-[#B91C1C] text-white flex items-center justify-center shadow-xs">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
                  <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
                </svg>
              </div>
              <div>
                <span className="text-[10px] font-mono tracking-widest text-[#94A3B8] font-bold uppercase block">
                  AI INTAKE ACCELERATOR
                </span>
                <h3 className="text-sm font-bold text-[#1D1F22]">
                  5-phase clinical pipeline
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-semibold text-[#1D1F22]">
                {isLoading ? "Syncing..." : "Live DB sync"}
              </span>
              <span>· {metrics.activePatients} assigned</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-[#94A3B8]">
                <span>01 // PATIENTS</span>
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-[#1D1F22]">{metrics.platformPatients}</span>
                <span className="text-[10px] text-[#64748B]">registered</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FFF8F8] border border-red-200/80 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-[#E3202B]">
                <span>02 // ASSIGNED</span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-[#E3202B]">{metrics.activePatients}</span>
                <span className="text-[10px] text-[#E3202B] font-semibold">in care</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-amber-700">
                <span>03 // FLAGGED</span>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-[#1D1F22]">{metrics.flaggedTriage}</span>
                <span className="text-[10px] text-amber-600 font-semibold">triage</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-sky-700">
                <span>04 // ACTIVE</span>
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-[#1D1F22]">{metrics.pendingConsults}</span>
                <span className="text-[10px] text-sky-600 font-semibold">consults</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-emerald-700">
                <span>05 // DONE</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-emerald-700">{metrics.completedConsults}</span>
                <span className="text-[10px] text-emerald-600 font-semibold">signed off</span>
              </div>
            </div>
          </div>
        </div>

        {/* MIDDLE SECTION: 3D SCANNER & TELECONSULTS / TRIAGE */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* LEFT COLUMN: 3D HEALTH SCANNER (7 COLS) */}
          <div className="lg:col-span-7 bg-white rounded-[28px] p-5 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] flex flex-col justify-between relative overflow-hidden">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-mono tracking-widest text-[#94A3B8] uppercase font-bold">
                      BODY MAP // COHORT AVERAGE
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-semibold text-[#E3202B] bg-red-50 border border-red-200/70 font-mono">
                      {selectedCohort}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#1D1F22] mt-0.5">
                    Whole-body health scanner
                  </h3>
                </div>

                <div className="flex items-center bg-slate-100 p-0.5 rounded-full text-xs font-semibold">
                  {(["front", "side", "back"] as const).map((view) => (
                    <button
                      key={view}
                      type="button"
                      onClick={() => setCameraView(view)}
                      className={`px-3 py-1 rounded-full capitalize transition-all cursor-pointer ${
                        cameraView === view
                          ? "bg-white text-[#1D1F22] shadow-2xs font-bold"
                          : "text-[#64748B] hover:text-[#1D1F22]"
                      }`}
                    >
                      {view}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative h-[340px] sm:h-[400px] w-full mt-4 flex items-center justify-center">
                <div className="absolute inset-0">
                  <NexusBodyScanner3D
                    currentView={cameraView}
                    activeHotspot={activeOrgan}
                    onSelectHotspot={setActiveOrgan}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setActiveOrgan("lungs")}
                  className={`hidden sm:block text-left absolute top-4 left-4 z-20 p-3 rounded-2xl bg-white/95 border shadow-md min-w-[140px] transition-all cursor-pointer ${
                    activeOrgan === "lungs" ? "border-emerald-500 ring-2 ring-emerald-200" : "border-slate-200/80"
                  }`}
                >
                  <span className="text-[10px] font-mono font-bold text-[#64748B] block">
                    COHORT SIZE
                  </span>
                  <div className="text-xs font-bold text-[#1D1F22] mt-0.5">
                    {cohortPatients.length} patients
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveOrgan("brain")}
                  className={`hidden sm:block text-left absolute top-4 right-4 z-20 p-3 rounded-2xl bg-white/95 border shadow-md min-w-[140px] transition-all cursor-pointer ${
                    activeOrgan === "brain" ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200/80"
                  }`}
                >
                  <span className="text-[10px] font-mono font-bold text-[#64748B] block">
                    BRAIN · SLEEP
                  </span>
                  <div className="text-xs font-bold text-[#1D1F22] mt-0.5">
                    Avg <span className="text-blue-600">{stats.avgSleep}</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveOrgan("metabolic")}
                  className={`hidden sm:block text-left absolute bottom-4 left-4 z-20 p-3 rounded-2xl bg-white/95 border shadow-md min-w-[140px] transition-all cursor-pointer ${
                    activeOrgan === "metabolic" ? "border-amber-500 ring-2 ring-amber-200" : "border-amber-200/80"
                  }`}
                >
                  <span className="text-[10px] font-mono font-bold text-[#64748B] block">
                    METABOLIC · BMI
                  </span>
                  <div className="text-xs font-bold text-[#1D1F22] mt-0.5">
                    Avg <span className="text-amber-600">{stats.avgBmi}</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveOrgan("heart")}
                  className={`hidden sm:block text-left absolute bottom-4 right-4 z-20 p-3 rounded-2xl bg-white/95 border shadow-md min-w-[140px] transition-all cursor-pointer ${
                    activeOrgan === "heart" ? "border-[#E3202B] ring-2 ring-red-200" : "border-red-200/80"
                  }`}
                >
                  <span className="text-[10px] font-mono font-bold text-[#64748B] block">
                    HEART · BP
                  </span>
                  <div className="text-xs font-bold text-[#1D1F22] mt-0.5">
                    Latest <span className="text-[#E3202B]">{stats.latestBp}</span>
                  </div>
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-[#94A3B8] font-bold block">
                  AVERAGE SLEEP
                </span>
                <span className="text-xl font-bold text-[#1D1F22] block mt-0.5">
                  {stats.avgSleep}
                </span>
              </div>

              <div>
                <span className="text-[10px] font-mono uppercase text-[#94A3B8] font-bold block">
                  AVERAGE BMI
                </span>
                <span className="text-xl font-bold text-[#1D1F22] block mt-0.5">
                  {stats.avgBmi}
                </span>
              </div>

              <div>
                <span className="text-[10px] font-mono uppercase text-[#94A3B8] font-bold block">
                  FLAGGED TRIAGE
                </span>
                <span className="text-xl font-bold text-[#E3202B] block mt-0.5">
                  {stats.flaggedCount}
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: TELECONSULTS & TRIAGE RADAR (5 COLS) */}
          <div className="lg:col-span-5 space-y-5 flex flex-col justify-between">
            {/* URGENT TELECONSULTS */}
            <div className="bg-white rounded-[28px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#E3202B] animate-pulse" />
                  <h4 className="font-bold text-sm text-[#1D1F22]">Active consultations</h4>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold text-[#64748B] bg-slate-100">
                  {upcomingAppointments.length} active
                </span>
              </div>

              {upcomingAppointments.length === 0 ? (
                <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center space-y-1.5">
                  <p className="text-xs font-semibold text-[#1D1F22]">
                    No active consultations (0)
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Booked patient visits will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {upcomingAppointments.slice(0, 3).map((apt) => (
                    <div
                      key={apt.id}
                      className="p-3.5 rounded-2xl bg-[#FFF8F8] border border-red-200/70 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1D1F22] truncate">
                          {apt.patient.name}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {new Date(apt.appointmentDate).toLocaleString("en-IN", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}{" "}
                          · {apt.type === "online" ? "Video" : "In-clinic"}
                        </p>
                      </div>
                      <Link
                        href="/doctor/appointments"
                        className="px-3.5 py-1.5 rounded-full bg-[#E3202B] text-white text-[11px] font-bold flex-shrink-0"
                      >
                        Open
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* REAL-TIME TRIAGE RADAR */}
            <div className="bg-white rounded-[28px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="text-sm">⦿</span>
                  <h4 className="font-bold text-sm text-[#1D1F22]">Real-time triage radar</h4>
                </div>
                <span className="text-[11px] font-mono text-[#94A3B8]">
                  {triageList.length} records
                </span>
              </div>

              {triageList.length === 0 ? (
                <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-200 text-center">
                  <p className="text-xs font-semibold text-[#1D1F22]">0 triage flags</p>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    Patient risk signals appear here once patients book with you.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {triageList.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => toggleTriageReview(item.id)}
                      className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between text-xs ${
                        item.reviewed
                          ? "bg-slate-50 border-slate-200 opacity-60"
                          : item.severity === "ATTENTION"
                            ? "bg-red-50/50 border-red-200/80 hover:bg-red-50"
                            : item.severity === "WATCH"
                              ? "bg-amber-50/50 border-amber-200/80 hover:bg-amber-50"
                              : "bg-emerald-50/50 border-emerald-200/80 hover:bg-emerald-50"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full flex-shrink-0 ${
                            item.severity === "ATTENTION"
                              ? "bg-[#E3202B]"
                              : item.severity === "WATCH"
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                          }`}
                        />
                        <span className="text-[#1D1F22] truncate">
                          <strong>{item.patient}</strong> · {item.condition}
                        </span>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold font-mono uppercase flex-shrink-0 ml-2 ${
                          item.severity === "ATTENTION"
                            ? "bg-red-100 text-[#E3202B]"
                            : item.severity === "WATCH"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {item.reviewed ? "REVIEWED ✓" : item.severity}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[10.5px] text-[#94A3B8] pt-1">
                Tap a flag to mark it reviewed.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
