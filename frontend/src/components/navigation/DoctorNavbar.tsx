"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { clearSession, getSession, type UserProfile } from "@/lib/auth";
import { fetchDoctorById, fetchAppointments, DoctorRecord, AppointmentRecord } from "@backend/lib/data";
import { supabase } from "@backend/lib/supabase";
import DoctorPendingConfirmation from "@/components/auth/DoctorPendingConfirmation";
import AethrizLoader from "@/components/common/AethrizLoader";
import { useDismiss } from "@/hooks/useDismiss";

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
  const [showNotifications, setShowNotifications] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);
  useDismiss(showNotifications, () => setShowNotifications(false), notificationsRef);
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
        let loggingOut = false;
        try {
          loggingOut = sessionStorage.getItem("aethriz_logging_out") === "1";
        } catch {
          // ignore
        }
        if (loggingOut) {
          writeDoctorCache(null);
          router.replace("/login");
          return;
        }

        const s = getSession();
        if (s) setSession(s);
        let targetId = s?.id;

        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        if (!targetId && sessionData?.session?.user?.id) {
          targetId = sessionData.session.user.id;
        }

        if (!targetId || !accessToken) {
          writeDoctorCache(null);
          clearSession();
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
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store",
          }
        );

        // Unauthorized / expired session must redirect to login, never show pending approval gate
        if (statusRes.status === 401 || statusRes.status === 403) {
          writeDoctorCache(null);
          clearSession();
          router.replace("/login");
          return;
        }

        const statusJson = await statusRes.json().catch(() => ({}));
        if (!statusRes.ok || !statusJson.success) {
          // Transient API error: don't cache a false "pending" approval state
          console.warn("[DoctorNavbar] Failed to verify doctor status:", statusRes.status);
          return;
        }

        let nextVerification: "verified" | "pending" | "rejected" = "pending";
        let nextMeta: { name?: string; specialization?: string; registrationNo?: string } = {};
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
    const syncSession = () => {
      const latest = getSession();
      if (latest) setSession(latest);
    };
    window.addEventListener("aethriz-session-change", syncSession);
    window.addEventListener("storage", syncSession);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("aethriz-session-change", syncSession);
      window.removeEventListener("storage", syncSession);
    };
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
  const navAvatar =
    session?.avatar ||
    (doctorProfile as { profileImage?: string | null; avatar?: string | null } | null)?.profileImage ||
    (doctorProfile as { avatar?: string | null } | null)?.avatar ||
    null;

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

  const navItems: Array<{ href: string; label: string; tab: DoctorNavTab }> = [
    { href: "/doctor-portal", label: "Dashboard", tab: "dashboard" },
    { href: "/doctor/patients", label: "Patients", tab: "patients" },
    { href: "/doctor/appointments", label: "Appointments", tab: "appointments" },
    { href: "/doctor/articles", label: "Articles", tab: "articles" },
  ];

  return (
    <header className="nav-sticky nav-shell z-40 w-full">
      <nav
        aria-label="Doctor Navigation"
        className="relative max-w-[960px] mx-auto p-1.5 sm:p-2 pl-3 sm:pl-5 flex items-center justify-between gap-2 sm:gap-3 rounded-full border border-slate-200/80 bg-white shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
      >
        {/* Left: Brand Logo */}
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <Link href="/" className="tap flex items-center gap-2.5 group">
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
            <span className="flex flex-col leading-none max-[359px]:sr-only">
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

        {/* Center Navigation Links */}
        <div className="hidden lg:flex items-center gap-1 text-[13px] font-medium text-[#545B61] whitespace-nowrap">
          {navItems.map((item) => {
            const isActive = activeTab === item.tab;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`tap inline-flex items-center px-3.5 py-1.5 rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? "bg-slate-100/90 text-[#1D1F22] font-semibold"
                    : "hover:text-[#1D1F22] hover:bg-slate-50"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        {/* Right Action: Status Pill, Notifications & Doctor Profile with Logout */}
        <div className="flex items-center gap-1 sm:gap-3 flex-shrink-0">
          {/* Status pill; on phones the dot on the avatar shows the same status */}
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Available</span>
          </span>

          {/* Notification Bell */}
          <div ref={notificationsRef} className="sm:relative">
            <button
              type="button"
              onClick={() => setShowNotifications(!showNotifications)}
              title="Notifications"
              aria-label={alerts.length > 0 ? `Notifications, ${alerts.length} pending` : "Notifications"}
              aria-expanded={showNotifications}
              className="tap relative inline-flex items-center justify-center p-2 rounded-full text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {alerts.length > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#E3202B] animate-pulse" />
              )}
            </button>

            {/* Dropdown Notification Menu */}
            {showNotifications && (
              <div className="absolute inset-x-0 sm:left-auto top-full mt-2 sm:w-80 rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 z-50 animate-fade-in text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 font-bold text-[#1D1F22]">
                  <span>Clinical Alerts</span>
                  <span className={`text-[11px] ${alerts.length > 0 ? "text-[#C8161F] font-semibold" : "text-[#586577]"}`}>
                    {alerts.length > 0 ? `${alerts.length} Pending` : "Queue Clear"}
                  </span>
                </div>
                <div className="py-2 space-y-2 max-h-[min(18rem,50dvh)] overflow-y-auto">
                  {alerts.length > 0 ? (
                    alerts.slice(0, 5).map((apt) => (
                      <Link
                        key={apt.id}
                        href="/doctor/appointments"
                        onClick={() => setShowNotifications(false)}
                        className="block p-2.5 rounded-xl bg-rose-50/60 hover:bg-rose-100/70 border border-rose-100 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="block min-w-0 text-[#1D1F22]">{apt.patientName}</strong>
                          <span className="text-[11px] uppercase font-mono px-1.5 py-0.5 rounded bg-rose-100 text-[#C8161F] font-bold">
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
                    <div className="py-5 text-center text-[#586577]">
                      <p className="text-xs font-semibold text-[#1D1F22]">No pending clinical alerts</p>
                      <p className="text-[11px] text-[#586577] mt-1">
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
                      className="tap inline-flex items-center text-[11px] font-bold text-[#C8161F] hover:underline"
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
            className="tap relative inline-flex items-center justify-center gap-1.5 px-1 sm:pr-2.5 py-1 rounded-full bg-rose-50/70 hover:bg-rose-100/70 border border-rose-200/70 transition-colors cursor-pointer flex-shrink-0"
          >
            {navAvatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={navAvatar}
                alt={docDisplayName}
                className="w-6 h-6 rounded-full object-cover shadow-2xs flex-shrink-0"
              />
            ) : (
              <span aria-hidden="true" className="w-6 h-6 rounded-full bg-[#E3202B] text-white flex items-center justify-center font-bold text-[11px] shadow-2xs">
                {initials}
              </span>
            )}
            <span aria-hidden="true" className="sm:hidden absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
            <span className="sr-only sm:not-sr-only text-xs font-semibold text-[#1D1F22]">
              Profile
            </span>
          </Link>

          {/* Logout Button */}
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out of doctor portal"
            aria-label="Sign out"
            className="tap inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-xs font-semibold text-[#C8161F] shadow-2xs transition-all cursor-pointer flex-shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            <span className="hidden md:inline">Logout</span>
          </button>
        </div>
      </nav>

      {/* Mobile & Tablet Horizontal Scrollable Navigation Strip */}
      <nav aria-label="Doctor sections" className="lg:hidden max-w-[900px] mx-auto mt-2 overflow-x-auto no-scrollbar rounded-full">
        <div className="flex w-max min-w-full sm:min-w-0 items-center gap-1 p-1 rounded-full bg-white/95 border border-slate-200/80 shadow-xs text-xs font-medium text-[#545B61] whitespace-nowrap">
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
              aria-current={activeTab === item.tab ? "page" : undefined}
              className={`tap flex-1 inline-flex items-center justify-center px-1.5 min-[360px]:px-2.5 sm:px-3 max-[359px]:text-[11px] py-1.5 rounded-full transition-all ${activeTab === item.tab
                  ? "bg-[#1D1F22] text-white font-semibold"
                  : "hover:text-[#1D1F22] hover:bg-slate-100"
                }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
