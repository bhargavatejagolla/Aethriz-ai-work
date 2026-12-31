"use client";

import LoadError from "@/components/common/LoadError";
import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import PatientSummaryCard from "@/components/doctor/PatientSummaryCard";
import { getSession } from "@/lib/auth";
import { getLanguageName } from "@/lib/languages-shared";
import {
  EMPTY_WORKSPACE,
  fetchDoctorWorkspace,
  type DoctorWorkspaceData,
  type WorkspacePatient,
} from "@/lib/doctorWorkspace";

type SeverityFilter = "All" | "Attention" | "Watch" | "Optimal" | "Unknown";
type ScopeTab = "consult" | "all";

export default function DoctorPatientsPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<DoctorWorkspaceData>(EMPTY_WORKSPACE);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [scopeTab, setScopeTab] = useState<ScopeTab>("consult");
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState<string>("");

  useEffect(() => {
    const session = getSession();
    if (session && session.role === "patient") {
      router.push("/dashboard");
      return;
    }

    void (async () => {
      try {
        const data = await fetchDoctorWorkspace();
        setWorkspace(data);
        const initialList =
          data.consultPatients.length > 0 ? data.consultPatients : data.allPatients;
        if (data.consultPatients.length === 0 && data.allPatients.length > 0) {
          setScopeTab("all");
        }
        if (initialList.length > 0) {
          setSelectedPatientId(initialList[0].id);
        }
      } catch {
        setLoadFailed(true);
      } finally {
        setIsLoading(false);
      }
    })();
  }, [router]);

  const sourcePatients: WorkspacePatient[] = useMemo(
    () => (scopeTab === "consult" ? workspace.consultPatients : workspace.allPatients),
    [scopeTab, workspace.consultPatients, workspace.allPatients]
  );

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourcePatients.filter((p) => {
      if (severityFilter !== "All" && p.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.medicalHistory.toLowerCase().includes(q)
      );
    });
  }, [sourcePatients, severityFilter, searchQuery]);

  const selectedPatient = useMemo(
    () =>
      filteredPatients.find((p) => p.id === selectedPatientId) ||
      filteredPatients[0] ||
      null,
    [filteredPatients, selectedPatientId]
  );

  const severityCounts = useMemo(() => {
    return {
      All: sourcePatients.length,
      Attention: sourcePatients.filter((p) => p.severity === "Attention").length,
      Watch: sourcePatients.filter((p) => p.severity === "Watch").length,
      Optimal: sourcePatients.filter((p) => p.severity === "Optimal").length,
      Unknown: sourcePatients.filter((p) => p.severity === "Unknown").length,
    };
  }, [sourcePatients]);

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-16 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <DoctorNavbar activeTab="patients" />

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {loadFailed && <LoadError />}

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[#C8161F] font-bold">
              CLINICAL COHORT · WEBSITE.PATIENTS
            </p>
            <h1
              className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Patient directory
            </h1>
            <p className="text-xs text-[#586577] mt-1">
              {isLoading
                ? "Loading patient records..."
                : `${workspace.consultPatients.length} assigned consult patients · ${workspace.allPatients.length} total registered`}
            </p>
          </div>

          {/* Scope Tabs */}
          <div className="inline-flex items-center bg-white border border-slate-200/80 p-1 rounded-full shadow-2xs self-start md:self-auto">
            <button
              type="button"
              onClick={() => setScopeTab("consult")}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                scopeTab === "consult"
                  ? "bg-[#1D1F22] text-white"
                  : "text-[#545B61] hover:text-[#1D1F22]"
              }`}
            >
              My Patients ({workspace.consultPatients.length})
            </button>
            <button
              type="button"
              onClick={() => setScopeTab("all")}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                scopeTab === "all"
                  ? "bg-[#1D1F22] text-white"
                  : "text-[#545B61] hover:text-[#1D1F22]"
              }`}
            >
              All Registered ({workspace.allPatients.length})
            </button>
          </div>
        </div>

        {/* Search & Severity Filters */}
        <div className="p-4 rounded-[24px] bg-white border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="search"
            aria-label="Search patients"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by patient name, ID, email, phone, or history..."
            className="w-full sm:max-w-sm px-4 py-2 rounded-full bg-[#F8FAFC] border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-red-200"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {(["All", "Attention", "Watch", "Optimal", "Unknown"] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  severityFilter === sev
                    ? "bg-[#E3202B] text-white"
                    : "bg-slate-100 text-[#475569] hover:bg-slate-200/70"
                }`}
              >
                {sev} ({severityCounts[sev]})
              </button>
            ))}
          </div>
        </div>

        {/* Main Split Layout */}
        {filteredPatients.length === 0 ? (
          <div className="p-10 rounded-[28px] bg-white border border-dashed border-slate-200 text-center space-y-2">
            <p className="text-base font-semibold text-[#1D1F22]">
              {scopeTab === "consult"
                ? "No booked patients assigned to you yet (0)"
                : "No matching patient records found (0)"}
            </p>
            <p className="text-xs text-[#586577] max-w-md mx-auto">
              {scopeTab === "consult"
                ? "When patients book a consultation with your profile, their live vitals, goals, and medical history will appear here."
                : "Try clearing your search or severity filter."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left List */}
            <div className="lg:col-span-5 space-y-2.5">
              {filteredPatients.map((p) => {
                const isSelected = selectedPatient?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPatientId(p.id)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-white border-[#E3202B] shadow-sm ring-2 ring-red-100"
                        : "bg-white border-slate-200/80 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-rose-100 text-[#C8161F] font-bold text-xs flex items-center justify-center flex-shrink-0">
                          {p.initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2">
                            <h3 className="max-w-full text-sm font-bold text-[#1D1F22] truncate">{p.name}</h3>
                            <span className="text-[11px] font-mono text-[#586577] whitespace-nowrap">{p.code}</span>
                          </div>
                          <p className="text-[11px] text-[#586577] truncate">
                            {[
                              p.age !== null ? `${p.age}y` : null,
                              p.gender || null,
                              p.preferredLanguage ? getLanguageName(p.preferredLanguage) : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Profile synced"}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0 ${
                          p.severity === "Attention"
                            ? "bg-red-100 text-[#C8161F]"
                            : p.severity === "Unknown"
                              ? "bg-slate-100 text-slate-700"
                                          : p.severity === "Watch"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {p.severity}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Detail Panel */}
            {selectedPatient && (
              <div className="lg:col-span-7 p-5 sm:p-7 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 flex-shrink-0 rounded-2xl bg-[#E3202B] text-white font-bold text-sm flex items-center justify-center">
                      {selectedPatient.initials}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold text-[#1D1F22]">
                          {selectedPatient.name}
                        </h2>
                        <span className="text-xs font-mono text-[#586577]">
                          {selectedPatient.code}
                        </span>
                      </div>
                      <p className="text-xs text-[#586577] mt-0.5">
                        {[
                          selectedPatient.email || null,
                          selectedPatient.phone || null,
                          selectedPatient.preferredLanguage ? getLanguageName(selectedPatient.preferredLanguage) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href="/doctor/appointments"
                      className="tap inline-flex items-center justify-center px-4 py-2 rounded-full text-xs font-semibold text-white cursor-pointer"
                      style={{ background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)" }}
                    >
                      View consults ({selectedPatient.appointmentCount})
                    </Link>
                  </div>
                </div>

                {/* One-Click AI Clinical Summary */}
                <PatientSummaryCard
                  patient={{
                    id: selectedPatient.id,
                    name: selectedPatient.name,
                    age: selectedPatient.age ?? undefined,
                    gender: selectedPatient.gender,
                    bp: selectedPatient.bp,
                    bmi: selectedPatient.bmi,
                    sleepHours: selectedPatient.sleepHours,
                    diet: selectedPatient.diet,
                    activity: selectedPatient.activity,
                    allergies: selectedPatient.allergies,
                    medicalHistory: selectedPatient.medicalHistory,
                    goals: selectedPatient.goals,
                  }}
                />

                {/* Vitals Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[11px] font-mono uppercase text-[#586577]">BP</span>
                    <p className="text-base font-bold text-[#1D1F22] mt-0.5">
                      {selectedPatient.bp || "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[11px] font-mono uppercase text-[#586577]">BMI</span>
                    <p className="text-base font-bold text-[#1D1F22] mt-0.5">
                      {selectedPatient.bmi !== null ? `${selectedPatient.bmi}` : "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[11px] font-mono uppercase text-[#586577]">
                      HEIGHT / WEIGHT
                    </span>
                    <p className="text-sm font-bold text-[#1D1F22] mt-0.5">
                      {selectedPatient.height ? `${selectedPatient.height} cm` : "—"} /{" "}
                      {selectedPatient.weight ? `${selectedPatient.weight} kg` : "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[11px] font-mono uppercase text-[#586577]">SLEEP</span>
                    <p className="text-base font-bold text-[#1D1F22] mt-0.5">
                      {selectedPatient.sleepHours ? `${selectedPatient.sleepHours} hrs` : "—"}
                    </p>
                  </div>
                </div>

                {/* Lifestyle & Clinical Notes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-1">
                    <span className="text-[11px] font-mono uppercase text-[#586577] font-bold">
                      Diet &amp; Activity
                    </span>
                    <p className="text-xs text-[#1D1F22] font-medium">
                      {selectedPatient.diet || "Not specified"} ·{" "}
                      {selectedPatient.activity || "Activity not set"}
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-1">
                    <span className="text-[11px] font-mono uppercase text-[#586577] font-bold">
                      Allergies
                    </span>
                    <p className="text-xs text-[#1D1F22] font-medium">
                      {selectedPatient.allergies || "Not recorded"}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-1.5">
                  <span className="text-[11px] font-mono uppercase text-[#586577] font-bold">
                    Medical History
                  </span>
                  <p className="text-xs text-[#334155] leading-relaxed">
                    {selectedPatient.medicalHistory || "No medical history recorded yet."}
                  </p>
                </div>

                {selectedPatient.goals.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[11px] font-mono uppercase text-[#586577] font-bold block">
                      Health Goals
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPatient.goals.map((g) => (
                        <span
                          key={g}
                          className="px-3 py-1 rounded-full bg-rose-50 text-[#C8161F] border border-rose-200/70 text-xs font-medium"
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
