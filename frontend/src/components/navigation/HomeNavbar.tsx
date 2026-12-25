"use client";

import LanguagePicker from "@/components/i18n/LanguagePicker";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useBrandHomeHref } from "@/lib/useBrandHomeHref";
import {
  fetchCurrentSession,
  getRoleHomePath,
  getSession,
  type UserProfile,
} from "@/lib/auth";
import { useDismiss } from "@/hooks/useDismiss";
import { useI18n } from "@/lib/i18n/I18nProvider";

const NAV_ITEMS = [
  { id: "technology", label: "nav.technology" },
  { id: "join-team", label: "nav.join_team", href: "/doctor/join" },
  { id: "mission", label: "nav.mission" },
  { id: "faq", label: "nav.faq" },
] as const;

export default function HomeNavbar() {
  const { t } = useI18n();
  const pathname = usePathname();
  const isHome = pathname === "/";
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const headerRef = useRef<HTMLElement>(null);
  useDismiss(mobileMenuOpen, () => setMobileMenuOpen(false), headerRef);
  const [activeSection, setActiveSection] = useState<string>("technology");
  const [sessionUser, setSessionUser] = useState<UserProfile | null>(null);
  const manualScrollLockRef = useRef<boolean>(false);
  const manualLockTimerRef = useRef<number | null>(null);
  const brandHref = useBrandHomeHref(isHome ? "#top" : "/");

  useEffect(() => {
    if (!isHome) return;
    const sectionIds = ["technology", "mission", "faq"] as const;
    let rafId: number | null = null;

    const updateActiveSection = () => {
      rafId = null;
      if (manualScrollLockRef.current) return;

      const triggerY = window.scrollY + window.innerHeight * 0.35;
      let nextActive: string = sectionIds[0];

      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top + window.scrollY;
        if (top <= triggerY) {
          nextActive = id;
        }
      }

      setActiveSection((prev) => (prev === nextActive ? prev : nextActive));
    };

    const onScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [isHome]);

  useEffect(() => {
    let active = true;

    const syncSession = () => {
      const localUser = getSession();
      if (localUser?.role) {
        if (active) setSessionUser(localUser);
        return;
      }

      let isLoggingOut = false;
      try {
        isLoggingOut = sessionStorage.getItem("aethriz_logging_out") === "1";
      } catch {
        // ignore storage errors
      }
      if (isLoggingOut) {
        if (active) setSessionUser(null);
        return;
      }

      void fetchCurrentSession({ maxAgeMs: 15_000 }).then(({ user }) => {
        if (!active) return;
        setSessionUser(user?.role ? user : null);
      });
    };

    syncSession();
    window.addEventListener("aethriz-session-change", syncSession);
    window.addEventListener("storage", syncSession);
    return () => {
      active = false;
      window.removeEventListener("aethriz-session-change", syncSession);
      window.removeEventListener("storage", syncSession);
    };
  }, []);

  const dashboardHref = sessionUser?.role ? getRoleHomePath(sessionUser.role) : "/dashboard";

  const scrollToSection = (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    if (!isHome) {
      setMobileMenuOpen(false);
      return;
    }
    e.preventDefault();
    setMobileMenuOpen(false);
    manualScrollLockRef.current = true;
    if (manualLockTimerRef.current !== null) {
      window.clearTimeout(manualLockTimerRef.current);
    }
    manualLockTimerRef.current = window.setTimeout(() => {
      manualScrollLockRef.current = false;
      manualLockTimerRef.current = null;
    }, 800);
    setActiveSection(sectionId);
    const target = document.getElementById(sectionId);
    if (target) {
      const rect = target.getBoundingClientRect();
      const navHeight = 84;
      const availableHeight = window.innerHeight - navHeight;
      const top =
        rect.height > 0 && rect.height < availableHeight - 16
          ? rect.top + window.scrollY - navHeight - Math.floor((availableHeight - rect.height) / 2)
          : rect.top + window.scrollY - navHeight - 8;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      window.history.replaceState(null, "", `#${sectionId}`);
    }
  };

  return (
    <header ref={headerRef} className="fixed nav-shell left-0 right-0 z-40 w-full">
      <nav
        aria-label={t("nav.main")}
        className="relative max-w-[900px] mx-auto p-1.5 sm:p-2 pl-3 sm:pl-5 flex items-center justify-between gap-2 sm:gap-3 rounded-full border border-slate-200/80 bg-white shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
      >
        {/* Brand Logo & Name */}
        <Link href={brandHref} className="tap flex items-center gap-2.5 group flex-shrink-0">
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
          <span className="flex flex-col leading-none max-[389px]:sr-only">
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

        {/* Direct In-Page Section Navigation Links matching landing page sections */}
        <div className="hidden lg:flex items-center gap-1.5 text-[13.5px] font-medium text-[#545B61]">
          {NAV_ITEMS.map((item) => {
            if ("href" in item && item.href) {
              const isActiveRoute = pathname === item.href;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`tap inline-flex items-center px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
                    isActiveRoute
                      ? "bg-[#1D1F22] text-white font-semibold shadow-2xs"
                      : "hover:text-[#1D1F22] hover:bg-slate-100"
                  }`}
                >
                  {t(item.label)}
                </Link>
              );
            }

            const isActiveSection = isHome && activeSection === item.id;
            const className = `tap inline-flex items-center px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
              isActiveSection
                ? "bg-[#1D1F22] text-white font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-100"
            }`;

            if (!isHome) {
              return (
                <Link
                  key={item.id}
                  href={`/#${item.id}`}
                  className={className}
                >
                  {t(item.label)}
                </Link>
              );
            }

            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToSection(e, item.id)}
                className={className}
              >
                {t(item.label)}
              </a>
            );
          })}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
          <LanguagePicker compact />
          {isHome ? (
            <a
              href="#contact"
              onClick={(e) => scrollToSection(e, "contact")}
              className="ae-btn tap hidden sm:inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-sm font-medium text-[#1D1F22] border border-black/10 shadow-[inset_0_1px_0_#FFF,0_2px_4px_rgba(29,31,34,0.04)] hover:bg-black/5 transition-all cursor-pointer"
            >
              <svg
                aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="M3.5 7l8.5 6 8.5-6" />
              </svg>
              <span>{t("nav.contact")}</span>
            </a>
          ) : (
            <Link
              href="/#contact"
              className="ae-btn tap hidden sm:inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-sm font-medium text-[#1D1F22] border border-black/10 shadow-[inset_0_1px_0_#FFF,0_2px_4px_rgba(29,31,34,0.04)] hover:bg-black/5 transition-all cursor-pointer"
            >
              <svg
                aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="M3.5 7l8.5 6 8.5-6" />
              </svg>
              <span>{t("nav.contact")}</span>
            </Link>
          )}

          {sessionUser ? (
            <Link
              href={dashboardHref}
              className="ae-btn-dark tap inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full text-xs sm:text-sm font-medium text-white shadow-[0_8px_20px_rgba(14,15,17,0.25),inset_0_1px_0_rgba(255,255,255,0.2)] whitespace-nowrap"
              style={{
                background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
              }}
            >
              <span>{t("nav.dashboard")}</span>
              <svg
                aria-hidden="true"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 17L17 7M8 7h9v9" />
              </svg>
            </Link>
          ) : (
            <Link
              href="/login"
              className="ae-btn-dark tap inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full text-xs sm:text-sm font-medium text-white shadow-[0_8px_20px_rgba(14,15,17,0.25),inset_0_1px_0_rgba(255,255,255,0.2)] whitespace-nowrap"
              style={{
                background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
              }}
            >
              <span>{t("nav.sign_in")}</span>
              <svg
                aria-hidden="true"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 17L17 7M8 7h9v9" />
              </svg>
            </Link>
          )}

          {/* Mobile & Tablet Hamburger Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white text-[#1D1F22] border border-slate-200/80 shadow-xs cursor-pointer"
            aria-label={t("nav.toggle")}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            ) : (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </nav>

      {/* Mobile & Tablet Dropdown Menu Panel */}
      {mobileMenuOpen && (
        <nav aria-label={t("nav.menu")} className="lg:hidden mt-2.5 max-w-[920px] mx-auto p-3.5 rounded-3xl bg-white border border-slate-200/80 shadow-2xl flex flex-col gap-1.5 text-sm max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain">
          {isHome ? (
            <a
              href="#technology"
              onClick={(e) => scrollToSection(e, "technology")}
              className="tap inline-flex items-center p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22]"
            >
              {t("nav.technology")}
            </a>
          ) : (
            <Link
              href="/#technology"
              onClick={() => setMobileMenuOpen(false)}
              className="tap inline-flex items-center p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22]"
            >
              {t("nav.technology")}
            </Link>
          )}

          <Link
            href="/doctor/join"
            onClick={() => setMobileMenuOpen(false)}
            className={`p-3 rounded-2xl font-medium ${
              pathname === "/doctor/join"
                ? "bg-[#1D1F22] text-white"
                : "bg-slate-50/80 text-[#1D1F22]"
            }`}
          >
            {t("nav.join_team")}
          </Link>

          {isHome ? (
            <a
              href="#mission"
              onClick={(e) => scrollToSection(e, "mission")}
              className="tap inline-flex items-center p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22]"
            >
              {t("nav.mission_vision")}
            </a>
          ) : (
            <Link
              href="/#mission"
              onClick={() => setMobileMenuOpen(false)}
              className="tap inline-flex items-center p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22]"
            >
              {t("nav.mission_vision")}
            </Link>
          )}

          {isHome ? (
            <a
              href="#faq"
              onClick={(e) => scrollToSection(e, "faq")}
              className="tap inline-flex items-center p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22]"
            >
              {t("nav.faq")}
            </a>
          ) : (
            <Link
              href="/#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="tap inline-flex items-center p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22]"
            >
              {t("nav.faq")}
            </Link>
          )}

          {isHome ? (
            <a
              href="#contact"
              onClick={(e) => scrollToSection(e, "contact")}
              className="tap p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22] flex items-center justify-between"
            >
              <span>{t("nav.contact")}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="M3.5 7l8.5 6 8.5-6" />
              </svg>
            </a>
          ) : (
            <Link
              href="/#contact"
              onClick={() => setMobileMenuOpen(false)}
              className="tap p-3 bg-slate-50/80 rounded-2xl font-medium text-[#1D1F22] flex items-center justify-between"
            >
              <span>{t("nav.contact")}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="M3.5 7l8.5 6 8.5-6" />
              </svg>
            </Link>
          )}

          {sessionUser ? (
            <Link
              href={dashboardHref}
              onClick={() => setMobileMenuOpen(false)}
              className="tap p-3 bg-[#1D1F22] text-white rounded-2xl font-medium flex items-center justify-between mt-1 shadow-sm"
            >
              <span>{t("nav.dashboard")}</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M7 17L17 7M17 7H7M17 7V17" />
              </svg>
            </Link>
          ) : (
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="tap p-3 bg-[#1D1F22] text-white rounded-2xl font-medium flex items-center justify-between mt-1 shadow-sm"
            >
              <span>{t("nav.sign_in")}</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M7 17L17 7M17 7H7M17 7V17" />
              </svg>
            </Link>
          )}
        </nav>
      )}
    </header>
  );
}
