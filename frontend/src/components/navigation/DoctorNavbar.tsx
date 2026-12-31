"use client";

import { updateDoctorSettings } from "@/lib/doctorWorkspace";
import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { clearSession, fetchCurrentSession, getSession, type UserProfile } from "@/lib/auth";
import NotificationBell from "./NotificationBell";
import { fetchDoctorById, DoctorRecord } from "@backend/lib/data";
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useDismiss(mobileMenuOpen, () => setMobileMenuOpen(false), headerRef);
  const [session, setSession] = useState<UserProfile | null>(null);
  const [doctorProfile, setDoctorProfile] = useState<DoctorRecord | null>(null);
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

        const doc = await fetchDoctorById(targetId);
        if (doc) setDoctorProfile(doc);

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
      // Signs a suspended doctor out, as the patient navbar does.
      void fetchCurrentSession({ maxAgeMs: 5000 });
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

  const acceptingBookings = doctorProfile?.acceptingBookings !== false;
  const [savingAccepting, setSavingAccepting] = useState(false);

  /** Pauses or resumes new bookings; visits already booked are not touched. */
  const toggleAccepting = async () => {
    const next = !acceptingBookings;
    setSavingAccepting(true);
    const saved = await updateDoctorSettings({ acceptingBookings: next }).catch(() => ({ success: false, error: "" }));
    setSavingAccepting(false);
    if (!saved.success) {
      window.alert(saved.error || "Could not change your availability. Please try again.");
      return;
    }
    if (!doctorProfile) return;
    const updated = { ...doctorProfile, acceptingBookings: next };
    setDoctorProfile(updated);
    // Other portal pages draw their top bar from this cache.
    const cached = readDoctorCache();
    if (cached) writeDoctorCache({ ...cached, doctorProfile: updated });
  };

  const availabilitySwitch = (className: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={acceptingBookings}
      aria-label="Accepting new bookings"
      title={acceptingBookings ? "Pause new bookings" : "Resume new bookings"}
      disabled={savingAccepting || !doctorProfile}
      onClick={() => void toggleAccepting()}
      className={`${className} tap justify-center items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border shadow-2xs cursor-pointer disabled:opacity-60 ${
        acceptingBookings ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-800 border-amber-300"
      }`}
    >
      <span className={`w-2 h-2 rounded-full ${acceptingBookings ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
      <span>{acceptingBookings ? "Available" : "Paused"}</span>
    </button>
  );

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
    <header ref={headerRef} className="nav-sticky nav-shell z-40 w-full max-lg:!top-0 max-lg:!px-0">
      <nav
        aria-label="Doctor Navigation"
        className="relative max-w-[960px] mx-auto flex items-center justify-between gap-2 sm:gap-3 bg-white border-slate-200/80 max-lg:max-w-none max-lg:border-b max-lg:pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] max-lg:pb-2 max-lg:pl-4 max-lg:pr-2 sm:max-lg:px-6 lg:p-2 lg:pl-5 lg:rounded-full lg:border lg:shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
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
          {/* Availability switch; on phones it sits in the menu and the dot on the avatar shows its state */}
          {availabilitySwitch("hidden sm:inline-flex")}

          {/* Actionable Notifications Bell (with × dismiss & 10-min waiting alerts) */}
          <NotificationBell role="doctor" />

          {/* Doctor Profile Pill: Compact Avatar + Profile label (no name/specialty overflow) */}
          <Link
            href={profileHref}
            title={`${docDisplayName} · ${specialty}`}
            className="tap relative inline-flex items-center justify-center gap-1.5 max-sm:w-10 max-sm:h-10 sm:px-1 sm:pr-2.5 sm:py-1 rounded-full sm:bg-rose-50/70 sm:hover:bg-rose-100/70 sm:border border-rose-200/70 transition-colors cursor-pointer flex-shrink-0"
          >
            {navAvatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={navAvatar}
                alt={docDisplayName}
                className="w-8 h-8 sm:w-6 sm:h-6 rounded-full object-cover shadow-2xs flex-shrink-0"
              />
            ) : (
              <span aria-hidden="true" className="w-8 h-8 sm:w-6 sm:h-6 rounded-full bg-[#E3202B] text-white flex items-center justify-center font-bold text-[11px] shadow-2xs">
                {initials}
              </span>
            )}
            <span
              aria-hidden="true"
              className={`sm:hidden absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full border-2 border-white ${acceptingBookings ? "bg-emerald-500" : "bg-amber-500"}`}
            />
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
            className="tap hidden sm:inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-xs font-semibold text-[#C8161F] shadow-2xs transition-all cursor-pointer flex-shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            <span className="hidden md:inline">Logout</span>
          </button>

          {/* Mobile & Tablet Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden w-10 h-10 rounded-full flex items-center justify-center text-[#1D1F22] hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d={mobileMenuOpen ? "M18 6L6 18M6 6l12 12" : "M4 7h16M4 12h16M4 17h16"} />
            </svg>
          </button>
        </div>
      </nav>

      {/* Mobile & Tablet Dropdown Menu, the same as the patient side */}
      {mobileMenuOpen && (
        <nav
          aria-label="Menu"
          className="lg:hidden absolute inset-x-3 sm:inset-x-6 top-full max-w-[900px] mx-auto mt-2 p-3 rounded-3xl bg-white border border-slate-200/80 shadow-xl flex flex-col gap-1.5 text-sm max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain"
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              aria-current={activeTab === item.tab ? "page" : undefined}
              className={`tap px-4 py-2.5 rounded-2xl font-medium transition-colors flex items-center justify-between ${
                activeTab === item.tab
                  ? "bg-[#1D1F22] text-white font-semibold"
                  : "bg-slate-50/80 text-[#1D1F22] hover:bg-slate-100"
              }`}
            >
              <span>{item.label}</span>
              {activeTab === item.tab && <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />}
            </Link>
          ))}
          <div className="mt-1 pt-2 border-t border-slate-100 flex items-center justify-end gap-2 px-1">
            {availabilitySwitch("inline-flex sm:hidden mr-auto")}
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-1.5 rounded-full bg-red-50 text-[#C8161F] text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
