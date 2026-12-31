"use client";

import LanguagePicker from "@/components/i18n/LanguagePicker";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  getSession,
  getRoleHomePath,
  logoutSession,
  fetchCurrentSession,
  UserProfile,
} from "@/lib/auth";
import { useDismiss } from "@/hooks/useDismiss";
import NotificationBell from "./NotificationBell";
import { useI18n } from "@/lib/i18n/I18nProvider";

export type PatientNavTab =
  | "dashboard"
  | "analysis"
  | "doctors"
  | "bookings"
  | "body-explorer"
  | "stories"
  | "subscription";

const NAV_ITEMS = [
  { href: "/dashboard", label: "nav.ai_health", tab: "dashboard" },
  { href: "/health-analysis", label: "nav.analysis", tab: "analysis" },
  { href: "/doctors", label: "nav.doctors", tab: "doctors" },
  { href: "/booking", label: "nav.bookings", tab: "bookings" },
  { href: "/body-explorer", label: "nav.body_explorer", tab: "body-explorer" },
  { href: "/stories", label: "nav.stories", tab: "stories" },
] as const;

interface Props {
  activeTab?: PatientNavTab;
}

export default function PatientNavbar({ activeTab }: Props) {
  const { t } = useI18n();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useDismiss(mobileMenuOpen, () => setMobileMenuOpen(false), headerRef);

  useEffect(() => {
    const syncLocal = () => {
      const session = getSession();
      if (session) setUser(session);
    };
    syncLocal();

    fetchCurrentSession({ maxAgeMs: 5000 }).then(({ user: serverUser }) => {
      if (serverUser) setUser(serverUser);
    });

    window.addEventListener("aethriz-session-change", syncLocal);
    window.addEventListener("storage", syncLocal);
    return () => {
      window.removeEventListener("aethriz-session-change", syncLocal);
      window.removeEventListener("storage", syncLocal);
    };
  }, []);

  const handleLogout = () => {
    try {
      sessionStorage.setItem("aethriz_logging_out", "1");
      sessionStorage.removeItem("aethriz_verified_guard_v1");
      sessionStorage.removeItem("aethriz_verified_doctor_v1");
    } catch {
      // ignore
    }
    void logoutSession().catch(() => {});
    window.location.replace("/login");
  };

  const cleanName = (user?.name || "").replace(/^Dr\.?\s+/i, "");
  const initials =
    cleanName
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "–";

  return (
    <header ref={headerRef} className="nav-sticky nav-shell z-40 w-full max-lg:!top-0 max-lg:!px-0">
      <nav
        aria-label={t("nav.main_navigation")}
        className="relative max-w-[900px] lg:max-w-[1000px] xl:max-w-[1120px] mx-auto flex items-center justify-between gap-2 sm:gap-3 bg-white border-slate-200/80 max-lg:max-w-none max-lg:border-b max-lg:pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] max-lg:pb-2 max-lg:pl-4 max-lg:pr-2 sm:max-lg:px-6 lg:p-2 lg:pl-5 lg:rounded-full lg:border lg:shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
      >
        {/* Brand Logo & Name */}
        <Link href={user?.role ? getRoleHomePath(user.role) : "/dashboard"} className="tap flex items-center gap-2.5 group flex-shrink-0">
          <div className="relative w-8 h-8 rounded-[9px] overflow-hidden shadow-2xs flex-shrink-0 transition-transform group-hover:scale-105">
            <Image
              src="/brand/aethriz-hero-logo.png"
              alt="AETHRIZ logo"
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

        {/* Center Navigation Pills */}
        <div className="hidden lg:flex items-center gap-0.5 text-[12.5px] font-medium text-[#545B61] whitespace-nowrap">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={activeTab === item.tab ? "page" : undefined}
              className={`tap inline-flex items-center px-2.5 py-1.5 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                activeTab === item.tab
                  ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                  : "hover:text-[#1D1F22] hover:bg-slate-50"
              }`}
            >
              {t(item.label)}
            </Link>
          ))}
        </div>

        {/* Right Action: Notifications, Profile & Logout */}
        <div className="flex items-center gap-1 sm:gap-2.5 flex-shrink-0">
          <LanguagePicker compact className="max-sm:!h-10 max-sm:!w-10 max-sm:!border-0" />

          {/* Actionable Notifications Bell (with × dismiss & reschedule requests) */}
          <NotificationBell role="patient" />

          {/* User Profile Pill Capsule */}
          <Link
            href={user?.role === "doctor" ? "/doctor-portal" : "/profile"}
            className="tap flex items-center justify-center gap-2 max-sm:h-10 max-sm:w-10 sm:px-3 sm:py-1.5 rounded-full sm:bg-[#FCECEE] sm:hover:bg-[#F9DFE2] sm:border border-[#F6C6CC] text-xs font-semibold text-[#1D1F22] transition-all cursor-pointer shadow-2xs group"
          >
            {user?.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatar}
                alt={cleanName}
                className="w-8 h-8 sm:w-6 sm:h-6 rounded-full object-cover transition-transform group-hover:scale-105 flex-shrink-0"
              />
            ) : (
              <div aria-hidden="true" className="w-8 h-8 sm:w-6 sm:h-6 rounded-full bg-[#E3202B] text-white flex items-center justify-center font-bold text-[11px] transition-transform group-hover:scale-105">
                {initials}
              </div>
            )}
            <span className="sr-only sm:not-sr-only font-medium">
              {user?.role === "doctor" ? t("nav.doctor_portal") : t("nav.my_profile")}
            </span>
          </Link>

          {/* Logout Button */}
          <button
            type="button"
            onClick={handleLogout}
            title={t("nav.sign_out")}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-xs font-semibold text-[#C8161F] shadow-2xs transition-all cursor-pointer flex-shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            <span>{t("nav.logout")}</span>
          </button>

          {/* Mobile Hamburger Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={t("nav.toggle")}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden w-10 h-10 rounded-full flex items-center justify-center text-[#1D1F22] hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </nav>

      {/* Mobile & Tablet Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label={t("nav.menu")}
          className="lg:hidden absolute inset-x-3 sm:inset-x-6 top-full max-w-[900px] mx-auto mt-2 p-3 rounded-3xl bg-white border border-slate-200/80 shadow-xl flex flex-col gap-1.5 text-sm max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain"
        >
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              aria-current={activeTab === item.tab ? "page" : undefined}
              className={`tap px-4 py-2.5 rounded-2xl font-medium transition-colors flex items-center justify-between ${activeTab === item.tab
                ? "bg-[#1D1F22] text-white font-semibold"
                : "bg-slate-50/80 text-[#1D1F22] hover:bg-slate-100"
                }`}
            >
              <span>{t(item.label)}</span>
              {activeTab === item.tab && <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />}
            </Link>
          ))}
          <div className="mt-1 pt-2 border-t border-slate-100 flex items-center justify-end gap-2 px-1">
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-1.5 rounded-full bg-red-50 text-[#C8161F] text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
            >
              {t("nav.sign_out")}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
