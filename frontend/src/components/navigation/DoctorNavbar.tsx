"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  FileText,
  ChevronDown,
  ArrowUpRight,
} from "lucide-react";
import { clearSession, getSession, type UserProfile } from "@/lib/auth";
import { fetchDoctorById, fetchAppointments, DoctorRecord, AppointmentRecord } from "@backend/lib/data";
import { supabase } from "@backend/lib/supabase";
import DoctorPendingConfirmation from "@/components/auth/DoctorPendingConfirmation";
import AethrizLoader from "@/components/common/AethrizLoader";

const DOCTOR_CACHE_TTL_MS = 120_000;
const DOCTOR_CACHE_KEY = "aethriz_verified_doctor_v1";
type DoctorCacheEntry = {
  userId: string;
  verificationState: "verified" | "pending" | "rejected";
  doctorProfile: DoctorRecord | null;
  statusMeta: { name?: string; specialization?: string; registrationNo?: string };
  checkedAt: number;
};
let verifiedDoctorCache: DoctorCacheEntry | null = null;

function readDoctorCache(userId?: string): DoctorCacheEntry | null {
  if (
    verifiedDoctorCache &&
    Date.now() - verifiedDoctorCache.checkedAt < DOCTOR_CACHE_TTL_MS &&
    (!userId || verifiedDoctorCache.userId === userId)
  ) {
    return verifiedDoctorCache;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(DOCTOR_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DoctorCacheEntry;
    if (
      parsed?.userId &&
      Date.now() - parsed.checkedAt < DOCTOR_CACHE_TTL_MS &&
      (!userId || parsed.userId === userId)
    ) {
      verifiedDoctorCache = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function writeDoctorCache(entry: DoctorCacheEntry | null) {
  verifiedDoctorCache = entry;
  if (typeof window === "undefined") return;
  try {
    if (entry) {
      sessionStorage.setItem(DOCTOR_CACHE_KEY, JSON.stringify(entry));
    } else {
      sessionStorage.removeItem(DOCTOR_CACHE_KEY);
    }
  } catch {
    // ignore
  }
}

export type DoctorNavTab = "dashboard" | "patients" | "appointments" | "nexus" | "articles";

interface Props {
  activeTab: DoctorNavTab;
}

export default function DoctorNavbar({ activeTab }: Props) {
  const router = useRouter();
  // Deterministic initial state for SSR/CSR hydration parity; cache is read in checkVerification effect
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [session, setSession] = useState<UserProfile | null>(null);
  const [doctorProfile, setDoctorProfile] = useState<DoctorRecord | null>(null);
  const [alerts, setAlerts] = useState<AppointmentRecord[]>([]);
  const [verificationState, setVerificationState] = useState<
    "checking" | "verified" | "pending" | "rejected"
  >("checking");
  const [statusMeta, setStatusMeta] = useState<{
    name?: string;
    specialization?: string;
    registrationNo?: string;
  }>({});
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);

  const checkVerification = useCallback(
    async (manualRefresh = false) => {
      if (typeof window !== "undefined" && sessionStorage.getItem("aethriz_logging_out") === "1") {
        return;
      }
      if (manualRefresh) {
        writeDoctorCache(null);
        setIsRefreshingStatus(true);
      }
      try {
        const s = getSession();
        if (s) setSession(s);
        let targetId = s?.id;

        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        if (!targetId && sessionData?.session?.user?.id) {
          targetId = sessionData.session.user.id;
        }

        if (!targetId) {
          router.replace("/login");
          return;
        }

        const freshEntry = !manualRefresh ? readDoctorCache(targetId) : null;
        if (freshEntry) {
          setVerificationState(freshEntry.verificationState);
          setDoctorProfile(freshEntry.doctorProfile);
          setStatusMeta(freshEntry.statusMeta);
          const apts = await fetchAppointments({ userId: targetId, role: "doctor", status: "confirmed" }).catch(() => []);
          if (apts) setAlerts(apts);
          return;
        }

        const statusRes = await fetch(
          `/api/doctor/status?userId=${encodeURIComponent(targetId)}`,
          {
            headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
            cache: "no-store",
          }
        );
        const statusJson = await statusRes.json().catch(() => ({}));
        let nextVerification: "verified" | "pending" | "rejected" = "pending";
        let nextMeta: { name?: string; specialization?: string; registrationNo?: string } = {};
        if (statusRes.ok && statusJson.success) {
          if (statusJson.doctor) {
            nextMeta = {
              name: statusJson.doctor.name,
              specialization: statusJson.doctor.specialization,
              registrationNo: statusJson.doctor.registrationNo,
            };
            setStatusMeta(nextMeta);
          }
          const v = statusJson.verificationStatus;
          if (v === "verified") {
            nextVerification = "verified";
          } else if (v === "rejected") {
            nextVerification = "rejected";
          }
        }
        setVerificationState(nextVerification);

        const [doc, apts] = await Promise.all([
          fetchDoctorById(targetId),
          fetchAppointments({ userId: targetId, role: "doctor", status: "confirmed" }),
        ]);
        if (doc) setDoctorProfile(doc);
        if (apts) setAlerts(apts);

        writeDoctorCache({
          userId: targetId,
          verificationState: nextVerification,
          doctorProfile: doc || null,
          statusMeta: nextMeta,
          checkedAt: Date.now(),
        });
      } catch (err) {
        console.warn("[DoctorNavbar] Error loading doctor data:", err);
        setVerificationState("pending");
      } finally {
        if (manualRefresh) setIsRefreshingStatus(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkVerification(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [checkVerification]);

  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    writeDoctorCache(null);
    try {
      sessionStorage.setItem("aethriz_logging_out", "1");
      sessionStorage.removeItem("aethriz_verified_guard_v1");
      sessionStorage.removeItem("aethriz_verified_doctor_v1");
    } catch {
      // ignore
    }
    clearSession();
    // Use local scope signOut (instant, non-blocking) so slow network never freezes logout
    void supabase.auth.signOut({ scope: "local" }).catch(() => {});
    window.location.replace("/login");
  };

  // Formatted doctor display values
  const docDisplayName = doctorProfile?.name
    ? doctorProfile.name.startsWith("Dr.")
      ? doctorProfile.name
      : `Dr. ${doctorProfile.name}`
    : session?.name
      ? session.name.startsWith("Dr.")
        ? session.name
        : `Dr. ${session.name}`
      : "Dr. Clinician";

  const initials = doctorProfile?.name
    ? doctorProfile.name
      .replace(/^Dr\.?\s*/i, "")
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "DR"
    : session?.name
      ? session.name
        .replace(/^Dr\.?\s*/i, "")
        .split(" ")
        .filter(Boolean)
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "DR"
      : "DR";

  const specialty = doctorProfile?.specialty || session?.specialty || "Clinical Specialist";
  const profileHref = doctorProfile?.id ? `/doctor/profile?id=${doctorProfile.id}` : "/doctor/profile";

  if (verificationState === "checking") {
    return <AethrizLoader label="Verifying clinician status..." />;
  }

  if (verificationState !== "verified") {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-[#F4F6F9]">
        <DoctorPendingConfirmation
          doctorName={statusMeta.name || docDisplayName}
          specialty={statusMeta.specialization || specialty}
          registrationNo={statusMeta.registrationNo || session?.medicalRegNo}
          status={verificationState === "rejected" ? "rejected" : "pending"}
          mode="gate"
          isRefreshing={isRefreshingStatus}
          onRefreshStatus={() => void checkVerification(true)}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  const navItems: Array<{
    href: string;
    label: string;
    tab: DoctorNavTab;
    icon: React.ComponentType<{ className?: string }>;
    description: string;
    links: Array<{ label: string; href: string; sub: string }>;
  }> = [
    {
      href: "/doctor-portal",
      label: "Dashboard",
      tab: "dashboard",
      icon: LayoutDashboard,
      description: "Live overview, triage alerts, and practice settings.",
      links: [
        { label: "Overview", href: "/doctor-portal", sub: "KPIs, queue & triage" },
        { label: "Patient Feed", href: "/doctor-portal", sub: "Individual vitals & graphs" },
        { label: "Schedule & Fees", href: "/doctor-portal", sub: "Slots & consultation pricing" },
      ],
    },
    {
      href: "/doctor/patients",
      label: "Patients",
      tab: "patients",
      icon: Users,
      description: "Directory of assigned patients and synced health records.",
      links: [
        { label: "Patient Directory", href: "/doctor/patients", sub: "Browse all assigned patients" },
        { label: "Medical Profiles", href: "/doctor/patients", sub: "BP, BMI, sleep & history" },
      ],
    },
    {
      href: "/doctor/appointments",
      label: "Appointments",
      tab: "appointments",
      icon: CalendarDays,
      description: "Manage video teleconsults and in-clinic visits.",
      links: [
        { label: "Upcoming Schedule", href: "/doctor/appointments", sub: "Day-grouped consultation list" },
        { label: "Video Calls", href: "/doctor/appointments", sub: "Join 5 min before start" },
      ],
    },
    {
      href: "/doctor/articles",
      label: "Articles",
      tab: "articles",
      icon: FileText,
      description: "Publish and manage patient-facing health articles.",
      links: [
        { label: "Manage Articles", href: "/doctor/articles", sub: "Drafts & published posts" },
        { label: "Write New Article", href: "/doctor/articles", sub: "Share clinical insights" },
      ],
    },
  ];

  return (
    <header className="sticky top-3 sm:top-4 z-40 px-3 sm:px-6 w-full">
      <nav
        aria-label="Doctor Navigation"
        onMouseLeave={() => setHoveredNav(null)}
        className="relative max-w-[960px] mx-auto p-1.5 sm:p-2 pl-4 sm:pl-5 flex items-center justify-between gap-3 rounded-full border border-slate-200/80 bg-white shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
      >
        {/* Left: Brand Logo */}
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="relative w-8 h-8 rounded-[9px] overflow-hidden shadow-xs flex-shrink-0 transition-transform group-hover:scale-105">
              <Image
                src="/brand/aethriz-hero-logo.png"
                alt="AETHRIZ"
                width={32}
                height={32}
                className="w-full h-full object-cover"
                priority
              />
            </div>
            <span className="flex flex-col leading-none">
              <span
                className="font-bold text-[16px] tracking-[0.14em] text-[#1D1F22]"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                AETHRIZ
              </span>
              <span className="text-[8.5px] tracking-[0.22em] text-[#C8161F] mt-[2px] font-mono">
                BIO-HEALTH AI
              </span>
            </span>
          </Link>
        </div>

        {/* Center Navigation Links with Hover Dropdown Details */}
        <div className="hidden lg:flex items-center gap-0.5 text-[13px] font-medium text-[#545B61] whitespace-nowrap">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isHovered = hoveredNav === item.tab;
            const isActive = activeTab === item.tab;
            return (
              <div
                key={item.href}
                className="relative"
                onMouseEnter={() => setHoveredNav(item.tab)}
              >
                <Link
                  href={item.href}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-slate-100/90 text-[#1D1F22] font-semibold"
                      : isHovered
                      ? "bg-slate-50 text-[#1D1F22]"
                      : "hover:text-[#1D1F22] hover:bg-slate-50"
                  }`}
                >
                  <span>{item.label}</span>
                  <ChevronDown
                    className={`w-3 h-3 opacity-50 transition-transform duration-200 ${
                      isHovered ? "rotate-180 opacity-90" : ""
                    }`}
                  />
                </Link>

                <AnimatePresence>
                  {isHovered && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute left-1/2 -translate-x-1/2 top-full pt-3 z-50 w-72 whitespace-normal"
                    >
                      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-[0_18px_40px_rgba(15,23,42,0.12)] p-3 space-y-2">
                        <div className="flex items-start gap-2.5 pb-2 border-b border-slate-100">
                          <span className="w-8 h-8 rounded-xl bg-rose-50 text-[#E3202B] flex items-center justify-center flex-shrink-0">
                            <Icon className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1D1F22]">{item.label}</p>
                            <p className="text-[11px] text-[#64748B] leading-snug mt-0.5">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1">
                          {item.links.map((sub) => (
                            <Link
                              key={sub.label}
                              href={sub.href}
                              onClick={() => setHoveredNav(null)}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-slate-50 transition-colors group"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#1D1F22] group-hover:text-[#E3202B] transition-colors">
                                  {sub.label}
                                </p>
                                <p className="text-[10.5px] text-[#64748B] truncate">{sub.sub}</p>
                              </div>
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#CBD5E1] group-hover:text-[#E3202B] flex-shrink-0 transition-colors" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>

        {/* Right Action: Status Pill, Notifications & Doctor Profile with Logout */}
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          {/* Green Status Pill */}
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="hidden sm:inline">Available</span>
          </span>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowNotifications(!showNotifications)}
              title="Notifications"
              className="relative p-2 rounded-full text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {alerts.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E3202B] animate-pulse" />
              )}
            </button>

            {/* Dropdown Notification Menu */}
            {showNotifications && (
              <div className="absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] sm:w-80 max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 z-50 animate-fade-in text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 font-bold text-[#1D1F22]">
                  <span>Clinical Alerts</span>
                  <span className={`text-[10px] ${alerts.length > 0 ? "text-[#E3202B] font-semibold" : "text-slate-400"}`}>
                    {alerts.length > 0 ? `${alerts.length} Pending` : "Queue Clear"}
                  </span>
                </div>
                <div className="py-2 space-y-2 max-h-72 overflow-y-auto">
                  {alerts.length > 0 ? (
                    alerts.slice(0, 5).map((apt) => (
                      <Link
                        key={apt.id}
                        href="/doctor/appointments"
                        onClick={() => setShowNotifications(false)}
                        className="block p-2.5 rounded-xl bg-rose-50/60 hover:bg-rose-100/70 border border-rose-100 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <strong className="block text-[#1D1F22]">{apt.patientName}</strong>
                          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-rose-100 text-[#E3202B] font-bold">
                            {apt.type}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#475569] mt-0.5">
                          {new Date(apt.appointmentDate).toLocaleDateString([], { month: "short", day: "numeric" })} at{" "}
                          {new Date(apt.appointmentDate).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          {apt.notes ? ` · Note: ${apt.notes}` : ""}
                        </p>
                      </Link>
                    ))
                  ) : (
                    <div className="py-5 text-center text-[#64748B]">
                      <p className="text-xs font-semibold text-[#1D1F22]">No pending clinical alerts</p>
                      <p className="text-[11px] text-[#94A3B8] mt-1">
                        Upcoming consultations booked by patients will appear here in real-time.
                      </p>
                    </div>
                  )}
                </div>
                {alerts.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 text-center">
                    <Link
                      href="/doctor/appointments"
                      onClick={() => setShowNotifications(false)}
                      className="text-[11px] font-bold text-[#E3202B] hover:underline"
                    >
                      View all consultations in calendar →
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Doctor Profile Pill: Compact Avatar + Profile label (no name/specialty overflow) */}
          <Link
            href={profileHref}
            title={`${docDisplayName} · ${specialty}`}
            className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full bg-rose-50/70 hover:bg-rose-100/70 border border-rose-200/70 transition-colors cursor-pointer flex-shrink-0"
          >
            <span className="w-6 h-6 rounded-full bg-[#E3202B] text-white flex items-center justify-center font-bold text-[10px] shadow-2xs">
              {initials}
            </span>
            <span className="hidden sm:inline text-xs font-semibold text-[#1D1F22]">
              Profile
            </span>
          </Link>

          {/* Logout Button */}
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out of doctor portal"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-xs font-semibold text-[#C8161F] shadow-2xs transition-all cursor-pointer flex-shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            <span className="hidden md:inline">Logout</span>
          </button>
        </div>
      </nav>

      {/* Mobile & Tablet Horizontal Scrollable Navigation Strip */}
      <div className="lg:hidden max-w-[900px] mx-auto mt-2 overflow-x-auto no-scrollbar">
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/95 border border-slate-200/80 shadow-xs text-xs font-medium text-[#545B61] whitespace-nowrap">
          {(
            [
              { tab: "dashboard", href: "/doctor-portal", label: "Dashboard" },
              { tab: "patients", href: "/doctor/patients", label: "Patients" },
              { tab: "appointments", href: "/doctor/appointments", label: "Appointments" },
              { tab: "articles", href: "/doctor/articles", label: "Articles" },
            ] as const
          ).map((item) => (
            <Link
              key={item.tab}
              href={item.href}
              className={`px-3 py-1.5 rounded-full transition-all ${activeTab === item.tab
                  ? "bg-[#1D1F22] text-white font-semibold"
                  : "hover:text-[#1D1F22] hover:bg-slate-100"
                }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </header>
  );
}
