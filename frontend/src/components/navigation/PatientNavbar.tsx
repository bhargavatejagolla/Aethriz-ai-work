"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  getSession,
  logoutSession,
  fetchCurrentSession,
  UserProfile,
  ClientCreditStatus,
} from "@/lib/auth";
import { useLanguage, SUPPORTED_LANGUAGES } from "@/lib/language";
import { getSupabaseClient } from "@/lib/supabase/client";

export type PatientNavTab =
  | "dashboard"
  | "analysis"
  | "doctors"
  | "bookings"
  | "food-scanner"
  | "body-explorer"
  | "stories"
  | "subscription";

interface Props {
  activeTab?: PatientNavTab;
}

export default function PatientNavbar({ activeTab }: Props) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [credits, setCredits] = useState<ClientCreditStatus | null>(null);
  const [language, setLanguage] = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const session = getSession();
    if (session) {
      setUser(session);
    } else {
      setUser({
        id: "usr-pat-01",
        name: "Priyadarshini Rao",
        email: "patient@aethriz.com",
        role: "patient",
        diet: "Vegetarian",
        goals: ["Blood sugar", "Heart health"],
        language: "en",
      });
    }

    fetchCurrentSession().then(({ user: serverUser, credits: serverCredits }) => {
      if (serverUser) setUser(serverUser);
      if (serverCredits) setCredits(serverCredits);
    });
  }, []);

  const handleLanguageChange = async (newLang: string) => {
    setLanguage(newLang);
    try {
      const supabase = getSupabaseClient();
      if (supabase && user?.id) {
        await supabase
          .from("user_profiles")
          .update({ preferred_language: newLang })
          .eq("id", user.id);
      }
    } catch {
      // ignore if offline/unauthenticated
    }
  };

  const handleLogout = async () => {
    await logoutSession();
    router.push("/login");
  };

  const cleanName = (user?.name || "Priyadarshini Rao").replace(/^Dr\.?\s+/i, "");
  const initials =
    cleanName
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "PR";

  return (
    <header className="sticky top-3 sm:top-4 z-40 px-3 sm:px-6 w-full">
      <nav
        aria-label="Main Navigation"
        className="relative max-w-[1280px] mx-auto p-2 sm:p-2.5 pl-4 sm:pl-5 flex items-center justify-between gap-3 rounded-full border border-slate-200/80 bg-white shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
      >
        {/* Brand Logo & Name */}
        <Link href="/" className="flex items-center gap-2.5 group flex-shrink-0">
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

        {/* Center Navigation Pills */}
        <div className="hidden lg:flex items-center gap-1 text-[13px] font-medium text-[#545B61]">
          <Link
            href="/dashboard"
            className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
              activeTab === "dashboard"
                ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-50"
            }`}
          >
            AI Health
          </Link>
          <Link
            href="/health-analysis"
            className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
              activeTab === "analysis"
                ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-50"
            }`}
          >
            Analysis
          </Link>
          <Link
            href="/doctors"
            className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
              activeTab === "doctors"
                ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-50"
            }`}
          >
            Doctors
          </Link>
          <Link
            href="/booking"
            className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
              activeTab === "bookings"
                ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-50"
            }`}
          >
            Bookings
          </Link>
          <Link
            href="/food-scanner"
            className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
              activeTab === "food-scanner"
                ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-50"
            }`}
          >
            Food Scanner
          </Link>
          <Link
            href="/body-explorer"
            className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
              activeTab === "body-explorer"
                ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-50"
            }`}
          >
            Body Explorer
          </Link>
          <Link
            href="/subscription"
            className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
              activeTab === "subscription"
                ? "bg-white border border-slate-200/90 text-[#1D1F22] font-semibold shadow-2xs"
                : "hover:text-[#1D1F22] hover:bg-slate-50"
            }`}
          >
            Plans
          </Link>
        </div>

        {/* Right Action: Credits, 24+ Language Selector, Profile & Logout */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
          {credits && (
            <Link
              href="/subscription"
              title="AI Credits & Subscription"
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-all ${
                credits.availableCredits <= 1
                  ? "bg-red-50 border-red-200 text-[#C8161F]"
                  : "bg-slate-50 border-slate-200 text-[#1D1F22]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  credits.availableCredits <= 1 ? "bg-[#DC2626]" : "bg-emerald-500"
                }`}
              />
              <span>
                {credits.availableCredits}/{credits.accountType === "paid" ? 100 : 5}
              </span>
            </Link>
          )}

          {/* 24+ Language Selector */}
          <select
            data-no-translate
            aria-label="Preferred AI Language"
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            className="bg-white border border-slate-200/90 px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#1D1F22] shadow-2xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-200 max-w-[84px] sm:max-w-[115px]"
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeLabel}
              </option>
            ))}
          </select>

          {/* User Profile Pill Capsule */}
          <Link
            href={user?.role === "doctor" ? "/doctor-portal" : "/profile"}
            className="flex items-center gap-2 px-2 sm:px-3 py-1.5 rounded-full bg-[#FCECEE] hover:bg-[#F9DFE2] border border-[#F6C6CC] text-xs font-semibold text-[#1D1F22] transition-all cursor-pointer shadow-2xs group"
          >
            <div className="w-6 h-6 rounded-full bg-[#E3202B] text-white flex items-center justify-center font-bold text-[10.5px] transition-transform group-hover:scale-105">
              {initials}
            </div>
            <span className="hidden sm:inline font-medium">
              {user?.role === "doctor" ? "Doctor Portal" : "My profile"}
            </span>
          </Link>

          {/* Logout Button */}
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-slate-500 hover:text-red-600 hover:bg-red-50 transition-all cursor-pointer"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>

          {/* Mobile Hamburger Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden w-8 h-8 rounded-full flex items-center justify-center text-[#1D1F22] hover:bg-slate-100 transition-colors cursor-pointer"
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
        <div className="lg:hidden max-w-[1280px] mx-auto mt-2 p-3 rounded-3xl bg-white border border-slate-200/80 shadow-xl flex flex-col gap-1.5 text-sm max-h-[calc(100dvh-5.5rem)] overflow-y-auto">
          {[
            { href: "/dashboard", label: "AI Health", tab: "dashboard" },
            { href: "/health-analysis", label: "Analysis", tab: "analysis" },
            { href: "/doctors", label: "Doctors", tab: "doctors" },
            { href: "/booking", label: "Bookings", tab: "bookings" },
            { href: "/food-scanner", label: "Food Scanner", tab: "food-scanner" },
            { href: "/body-explorer", label: "Body Explorer", tab: "body-explorer" },
            { href: "/subscription", label: "Plans", tab: "subscription" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`px-4 py-2.5 rounded-2xl font-medium transition-colors flex items-center justify-between ${
                activeTab === item.tab
                  ? "bg-[#1D1F22] text-white font-semibold"
                  : "bg-slate-50/80 text-[#1D1F22] hover:bg-slate-100"
              }`}
            >
              <span>{item.label}</span>
              {activeTab === item.tab && <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />}
            </Link>
          ))}
          <div className="mt-1 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 px-1">
            {credits ? (
              <Link
                href="/subscription"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-xs font-semibold text-[#1D1F22]"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${credits.availableCredits <= 1 ? "bg-[#DC2626]" : "bg-emerald-500"}`} />
                <span>{credits.availableCredits}/{credits.accountType === "paid" ? 100 : 5} Credits</span>
              </Link>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-1.5 rounded-full bg-red-50 text-[#C8161F] text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
