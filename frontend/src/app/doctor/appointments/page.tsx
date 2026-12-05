"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import { getSession } from "@/lib/auth";
import {
  EMPTY_WORKSPACE,
  fetchDoctorWorkspace,
  updateDoctorAppointment,
  type DoctorAppointmentStatus,
  type DoctorWorkspaceData,
  type WorkspaceAppointment,
} from "@/lib/doctorWorkspace";

type StatusFilter = "all" | DoctorAppointmentStatus;

export default function DoctorAppointmentsPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<DoctorWorkspaceData>(EMPTY_WORKSPACE);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [noteDraft, setNoteDraft] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string>("");

  const loadWorkspace = async () => {
    setIsLoading(true);
    try {
      const data = await fetchDoctorWorkspace();
      setWorkspace(data);
      if (data.appointments.length > 0) {
        setSelectedId((prev) => prev || data.appointments[0].id);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const session = getSession();
    if (session && session.role === "patient") {
      router.push("/dashboard");
      return;
    }
    void loadWorkspace();
  }, [router]);

  const filteredAppointments = useMemo(() => {
    if (statusFilter === "all") return workspace.appointments;
    return workspace.appointments.filter((a) => a.status === statusFilter);
  }, [workspace.appointments, statusFilter]);

  const selectedAppointment: WorkspaceAppointment | null = useMemo(
    () =>
      filteredAppointments.find((a) => a.id === selectedId) ||
      filteredAppointments[0] ||
      null,
    [filteredAppointments, selectedId]
  );

  useEffect(() => {
    if (selectedAppointment) {
      setNoteDraft(selectedAppointment.notes || "");
      setFeedback("");
    }
  }, [selectedAppointment?.id, selectedAppointment?.notes]);

  const counts = useMemo(() => {
    const all = workspace.appointments;
    return {
      all: all.length,
      pending: all.filter((a) => a.status === "pending").length,
      confirmed: all.filter((a) => a.status === "confirmed").length,
      completed: all.filter((a) => a.status === "completed").length,
      cancelled: all.filter((a) => a.status === "cancelled").length,
    };
  }, [workspace.appointments]);

  const handleUpdate = async (
    appointmentId: string,
    updates: { status?: DoctorAppointmentStatus; notes?: string }
  ) => {
    setSaving(true);
    setFeedback("");
    const res = await updateDoctorAppointment({ appointmentId, ...updates });
    setSaving(false);
    if (res.success) {
      setWorkspace((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                ...(updates.status ? { status: updates.status } : {}),
                ...(typeof updates.notes === "string" ? { notes: updates.notes } : {}),
              }
            : a
        ),
      }));
      setFeedback("Saved to database.");
    } else {
      setFeedback(res.error || "Unable to update appointment.");
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-16 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <DoctorNavbar activeTab="appointments" />

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[#E3202B] font-bold">
              CONSULTATION SCHEDULE · WEBSITE.APPOINTMENTS
            </p>
            <h1
              className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Appointments
            </h1>
            <p className="text-xs text-[#64748B] mt-1">
              {isLoading
                ? "Syncing consultation queue..."
                : `${counts.all} total · ${counts.confirmed + counts.pending} active · ${counts.completed} completed`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadWorkspace()}
            className="px-4 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold text-[#1D1F22] hover:bg-slate-50 cursor-pointer self-start md:self-auto"
          >
            Refresh schedule
          </button>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(["all", "pending", "confirmed", "completed", "cancelled"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-all cursor-pointer ${
                statusFilter === st
                  ? "bg-[#1D1F22] text-white"
                  : "bg-white text-[#475569] border border-slate-200/80 hover:bg-slate-50"
              }`}
            >
              {st} ({counts[st]})
            </button>
          ))}
        </div>

        {/* Content */}
        {filteredAppointments.length === 0 ? (
          <div className="p-10 rounded-[28px] bg-white border border-dashed border-slate-200 text-center space-y-2">
            <p className="text-base font-semibold text-[#1D1F22]">
              No appointments in this queue (0)
            </p>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              When patients book a video or in-clinic consultation with you, it will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Queue */}
            <div className="lg:col-span-5 space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
              {(() => {
                const firstActiveId = filteredAppointments.find(
                  (a) => a.status === "pending" || a.status === "confirmed"
                )?.id;
                return filteredAppointments.map((apt, idx) => {
                  const isSelected = selectedAppointment?.id === apt.id;
                  const isNextUp = apt.id === firstActiveId;
                  const d = new Date(apt.appointmentDate);
                  const dateStr = Number.isNaN(d.getTime())
                    ? "Scheduled"
                    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
                  const timeStr = Number.isNaN(d.getTime())
                    ? ""
                    : d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => setSelectedId(apt.id)}
                      className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-white border-[#E3202B] shadow-sm ring-2 ring-red-100"
                          : "bg-white border-slate-200/80 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex flex-col items-center gap-1 flex-shrink-0">
                            <span className="text-[10px] font-mono font-bold text-[#64748B]">
                              #{idx + 1}
                            </span>
                            <div className="w-9 h-9 rounded-full bg-[#E3202B] text-white font-bold text-xs flex items-center justify-center">
                              {apt.patient.initials}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-sm font-bold text-[#1D1F22] truncate">
                                {apt.patient.name}
                              </h3>
                              {isNextUp && (
                                <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[9px] font-mono font-bold text-[#E3202B] uppercase">
                                  NEXT UP
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#64748B] mt-0.5">
                              {dateStr} · {timeStr} · {apt.type === "online" ? "Video" : "In-clinic"}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize flex-shrink-0 ${
                            apt.status === "completed"
                              ? "bg-emerald-100 text-emerald-700"
                              : apt.status === "cancelled"
                                ? "bg-slate-100 text-slate-600"
                                : apt.status === "pending"
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-rose-100 text-[#E3202B]"
                          }`}
                        >
                          {apt.status}
                        </span>
                      </div>
                    </button>
                  );
                });
              })()}
            </div>

            {/* Right Detail & Actions */}
            {selectedAppointment && (
              <div className="lg:col-span-7 p-5 sm:p-7 rounded-[28px] bg-white border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-[#1D1F22]">
                        {selectedAppointment.patient.name}
                      </h2>
                      <span className="text-xs font-mono text-[#64748B]">
                        {selectedAppointment.patient.code}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-1">
                      {selectedAppointment.type === "online" ? "Video Teleconsult" : "In-Clinic Visit"} ·{" "}
                      {new Date(selectedAppointment.appointmentDate).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                  </div>

                  {/* Status Actions */}
                  <div className="flex flex-wrap gap-2">
                    {selectedAppointment.status !== "confirmed" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleUpdate(selectedAppointment.id, { status: "confirmed" })
                        }
                        className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        Confirm
                      </button>
                    )}
                    {selectedAppointment.status !== "completed" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleUpdate(selectedAppointment.id, { status: "completed" })
                        }
                        className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                      >
                        Mark Completed
                      </button>
                    )}
                    {selectedAppointment.status !== "cancelled" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleUpdate(selectedAppointment.id, { status: "cancelled" })
                        }
                        className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-red-50 text-[#C8161F] border border-red-200 hover:bg-red-100 cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>

                {/* Patient Snapshot */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[10px] font-mono uppercase text-[#64748B]">BP</span>
                    <p className="text-sm font-bold text-[#1D1F22] mt-0.5">
                      {selectedAppointment.patient.bp || "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[10px] font-mono uppercase text-[#64748B]">BMI</span>
                    <p className="text-sm font-bold text-[#1D1F22] mt-0.5">
                      {selectedAppointment.patient.bmi ?? "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[10px] font-mono uppercase text-[#64748B]">LANGUAGE</span>
                    <p className="text-sm font-bold text-[#1D1F22] mt-0.5 truncate">
                      {selectedAppointment.patient.preferredLanguage}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[10px] font-mono uppercase text-[#64748B]">DIET</span>
                    <p className="text-sm font-bold text-[#1D1F22] mt-0.5 truncate">
                      {selectedAppointment.patient.diet || "—"}
                    </p>
                  </div>
                </div>

                {selectedAppointment.patient.medicalHistory && (
                  <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70">
                    <span className="text-[10.5px] font-mono uppercase text-[#64748B] font-bold block mb-1">
                      Patient Medical History
                    </span>
                    <p className="text-xs text-[#334155]">
                      {selectedAppointment.patient.medicalHistory}
                    </p>
                  </div>
                )}

                {/* Clinical Notes Editor */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[#1D1F22]">
                    Clinical Consultation Notes
                  </label>
                  <textarea
                    rows={4}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add diagnosis impressions, lifestyle plan, or follow-up instructions..."
                    className="w-full p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-xs text-[#1D1F22] focus:outline-none focus:ring-2 focus:ring-red-200"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-emerald-700 font-medium">{feedback}</span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void handleUpdate(selectedAppointment.id, { notes: noteDraft })
                      }
                      className="px-5 py-2 rounded-full text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                      style={{ background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)" }}
                    >
                      {saving ? "Saving..." : "Save clinical notes"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
