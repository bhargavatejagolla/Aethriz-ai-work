"use client";

import { isPersonName } from "@/lib/nameRule";
import { isAcceptablePassword } from "@/lib/passwordRule";
import { ageGroupFor } from "@backend/lib/safety";
import LanguagePicker from "@/components/i18n/LanguagePicker";
import SafetyText from "@/components/i18n/SafetyText";
import React, { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { saveSession, UserProfile } from "@/lib/auth";
import { useBrandHomeHref } from "@/lib/useBrandHomeHref";
import { invokeEdgeFunction } from "@/lib/supabase/client";
import {
  formatToE164,
  savePatientDatabaseProfile,
  sendPhoneOtp,
  verifyPhoneOtp,
} from "@backend/lib/supabase";
import MobileOtpSection from "@/components/auth/MobileOtpSection";
import { getLanguageLabel, isWebsiteLanguage, SUPPORTED_LANGUAGES } from "@/lib/languages-shared";
import { useI18n } from "@/lib/i18n/I18nProvider";

const LANGUAGE_GROUPS = [
  { title: "lang.launch_group", languages: SUPPORTED_LANGUAGES.filter((l) => isWebsiteLanguage(l.code)) },
  { title: "lang.other_group", languages: SUPPORTED_LANGUAGES.filter((l) => !isWebsiteLanguage(l.code)) },
] as const;

export default function RegisterPage() {
  const { t, tv, te, preference, choose } = useI18n();
  const router = useRouter();
  const brandHref = useBrandHomeHref("/");
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  /** A code works once. If saving fails afterwards, retrying must not verify it again. */
  const verified = useRef<{ phone: string; result: Awaited<ReturnType<typeof verifyPhoneOtp>> } | null>(null);

  // Step 1: Account fields (clean empty defaults for real registration)
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Step 2: Health Profile fields
  const [diet, setDiet] = useState("Vegetarian");
  const [goals, setGoals] = useState<string[]>(["Blood sugar", "Heart health"]);
  const [ageGroup, setAgeGroup] = useState("28-40 years");
  const [gender, setGender] = useState<"Male" | "Female" | "Other">("Female");
  const [activity, setActivity] = useState("Light");
  const [sleepHours, setSleepHours] = useState(7.0);
  const [heightCm, setHeightCm] = useState("");
  const [weightKg, setWeightKg] = useState("");

  // Step 3: Language & Compliance
  const [agreedTerms, setAgreedTerms] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [otp, setOtp] = useState("");
  const [otpStatusMessage, setOtpStatusMessage] = useState("");

  const [showPassword, setShowPassword] = useState(false);

  // Password strength calculation
  const getPasswordStrength = () => {
    if (!password) return 0;
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 8) score++;
    if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
    return Math.max(score, 1);
  };

  const strength = getPasswordStrength();

  // Profile completion % based on current step and fields
  const calculateProgress = () => {
    if (currentStep === 1) return 25;
    if (currentStep === 2) return 50;
    if (currentStep === 3) return 75;
    return 100;
  };

  const toggleGoal = (goal: string) => {
    if (goals.includes(goal)) {
      if (goals.length > 1) {
        setGoals(goals.filter((g) => g !== goal));
      }
    } else {
      setGoals([...goals, goal]);
    }
  };

  const handleNext = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg("");

    if (currentStep === 1) {
      if (!fullName.trim() || !email.trim() || !password) {
        setErrorMsg(t("reg.e_account"));
        return;
      }
      if (!isPersonName(fullName)) {
        setErrorMsg(t("common.v_name"));
        return;
      }
      if (!isAcceptablePassword(password)) {
        setErrorMsg(t("reg.pw_hint"));
        return;
      }
      if (mobile.replace(/\D/g, "").length < 10) {
        setErrorMsg(t("reg.e_mobile"));
        return;
      }
      setIsLoading(true);
      try {
        const res = await fetch("/api/auth/check-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            phone: formatToE164(mobile),
          }),
        });
        const checkData = await res.json().catch(() => ({}));
        if (checkData?.exists) {
          setErrorMsg(
            te(checkData.message, "reg.e_exists")
          );
          setIsLoading(false);
          return;
        }
      } catch {
        // Proceed if check-email is temporarily unreachable
      } finally {
        setIsLoading(false);
      }
      setCurrentStep(2);
    } else if (currentStep === 2) {
      setCurrentStep(3);
    } else if (currentStep === 3) {
      if (!agreedTerms) {
        setErrorMsg(t("reg.e_terms"));
        return;
      }

      setIsLoading(true);
      try {
        // Clear any prior demo health report/bookings so a new account starts with clean state
        try {
          localStorage.removeItem("aethriz_health_report_v1");
          localStorage.removeItem("aethriz_patient_bookings_v1");
        } catch {
          // ignore
        }

        const otpRes = await sendPhoneOtp(mobile, {
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          role: "patient",
        });

        if (!otpRes.success) {
          setErrorMsg(te(otpRes.error, "reg.e_sms"));
          setIsLoading(false);
          return;
        }

        setOtpStatusMessage(
          te(otpRes.message, "reg.new_code")
        );
        setOtp("");
        setCurrentStep(4);
      } catch {
        setErrorMsg(t("common.e_network"));
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleVerifyAndComplete = async () => {
    setErrorMsg("");
    if (otp.trim().length !== 6) {
      setErrorMsg(t("reg.e_code"));
      return;
    }

    setIsLoading(true);
    try {
      const e164Phone = formatToE164(mobile);
      const verifyRes = verified.current?.phone === e164Phone ? verified.current.result : await verifyPhoneOtp(mobile, otp.trim(), {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        role: "patient",
        phone: e164Phone,
      });
      if (!verifyRes.success || !verifyRes.user) {
        setErrorMsg(te(verifyRes.error, "reg.e_code_bad"));
        setIsLoading(false);
        return;
      }

      verified.current = { phone: e164Phone, result: verifyRes };
      const langCode = preference;
      const mappedAnatomyProfile =
        gender === "Female" ? "female" : gender === "Male" ? "male" : undefined;
      const mappedAgeGroup = ageGroupFor(ageGroup);
      const parsedHeight = heightCm.trim() ? Number(heightCm) : null;
      const parsedWeight = weightKg.trim() ? Number(weightKg) : null;

      const saveRes = await savePatientDatabaseProfile(verifyRes.user.id, {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: e164Phone,
        password,
        gender,
        diet,
        goals,
        ageGroup,
        ageCohort: mappedAgeGroup,
        activity,
        sleepHours,
        language: langCode,
        height: parsedHeight && Number.isFinite(parsedHeight) && parsedHeight > 0 ? parsedHeight : null,
        weight: parsedWeight && Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : null,
      });

      if (!saveRes.success) {
        setErrorMsg(te(saveRes.error, "reg.e_save"));
        setIsLoading(false);
        return;
      }

      invokeEdgeFunction("check-user-credits", {
        method: "POST",
        body: { action: "claim_trial", phone: e164Phone },
      }).catch(() => {});

      const userProfile: UserProfile = {
        id: verifyRes.user.id,
        name: fullName.trim() || "Early User",
        email: email.trim().toLowerCase(),
        phone: e164Phone,
        role: "patient",
        diet,
        goals,
        language: langCode,
        gender,
        anatomyProfile: mappedAnatomyProfile,
        ageGroup: mappedAgeGroup,
      };

      saveSession(userProfile);
      router.push("/dashboard");
    } catch {
      setErrorMsg(t("common.e_network"));
      setIsLoading(false);
    }
  };

  const handleBack = () => {
    setErrorMsg("");
    if (currentStep > 1) {
      setCurrentStep((prev) => (prev - 1) as 1 | 2 | 3 | 4);
    } else {
      router.push("/login");
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white flex flex-col justify-between">
      {/* ============ TOP FLOATING NAVBAR ============ */}
      <header className="sticky top-4 z-40 px-4 sm:px-6">
        <nav
          aria-label={t("nav.main")}
          className="relative max-w-[900px] mx-auto p-1.5 sm:p-2 pl-4 sm:pl-5 flex items-center justify-between gap-4 rounded-full border border-slate-200/80 bg-white shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
        >
          {/* Brand Logo & Name */}
          <Link href={brandHref} className="tap flex items-center gap-3 group">
            <div className="relative w-9 h-9 rounded-[10px] overflow-hidden shadow-xs flex-shrink-0 transition-transform group-hover:scale-105">
              <Image
                src="/brand/aethriz-hero-logo.png"
                alt="AETHRIZ logo"
                width={36}
                height={36}
                className="w-full h-full object-cover"
                priority
              />
            </div>
            <span className="flex flex-col leading-none">
              <span
                className="font-semibold text-[17px] tracking-[0.14em] text-[#1D1F22]"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                AETHRIZ
              </span>
              <span className="text-[9px] tracking-[0.22em] text-[#C8161F] mt-[2px] font-mono">
                BIO-HEALTH AI
              </span>
            </span>
          </Link>

          {/* Right Action: Sign in */}
          <div className="flex items-center gap-2 sm:gap-3">
            <LanguagePicker compact />
            <span className="hidden sm:inline text-xs text-[#586577] font-medium">{t("reg.have")}</span>
            <Link
              href="/login"
              className="tap inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-semibold text-white shadow-[0_8px_20px_rgba(14,15,17,0.22)] hover:opacity-95 transition-all cursor-pointer"
              style={{
                background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
              }}
            >
              <span>{t("nav.sign_in")}</span>
            </Link>
          </div>
        </nav>
      </header>

      {/* ============ MAIN SPLIT CONTENT ============ */}
      <main className="max-w-[1200px] w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-10 flex-1 flex flex-col items-center justify-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-start">

          {/* ============ LEFT COLUMN: STEPPER & LIVE PREVIEW ============ */}
          <div className="order-2 lg:order-1 lg:col-span-4 flex flex-col gap-5">
            {/* Stepper Card - Desktop */}
            <div className="hidden lg:block bg-white/85 backdrop-blur-xl rounded-[28px] p-3 border border-white/90 shadow-[0_16px_40px_rgba(29,31,34,0.05)] space-y-1.5">
              {/* Step 1 Item */}
              <button
                type="button"
                onClick={() => currentStep > 1 && setCurrentStep(1)}
                className={`w-full text-left p-3.5 rounded-2xl flex items-center justify-between transition-all duration-200 cursor-pointer ${
                  currentStep === 1
                    ? "bg-[#F8FAFC] border border-slate-200/90 shadow-2xs scale-[1.01]"
                    : "hover:bg-slate-50/80 hover:scale-[1.005]"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                      currentStep === 1
                        ? "bg-[#1D1F22] text-white shadow-xs"
                        : "bg-[#F1F5F9] text-[#1D1F22]"
                    }`}
                  >
                    01
                  </span>
                  <div>
                    <h3 className={`text-sm font-semibold leading-tight ${currentStep === 1 ? "text-[#1D1F22]" : "text-[#475569]"}`}>
                      {t("reg.account")}
                    </h3>
                    <p className="text-[11.5px] text-[#586577]">{t("reg.account_d")}</p>
                  </div>
                </div>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={currentStep === 1 ? "text-[#E3202B]" : "text-[#586577]"}>
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>

              {/* Step 2 Item */}
              <button
                type="button"
                onClick={() => currentStep > 2 && setCurrentStep(2)}
                className={`w-full text-left p-3.5 rounded-2xl flex items-center justify-between transition-all duration-200 cursor-pointer ${
                  currentStep === 2
                    ? "bg-[#F8FAFC] border border-slate-200/90 shadow-2xs scale-[1.01]"
                    : "hover:bg-slate-50/80 hover:scale-[1.005]"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                      currentStep === 2
                        ? "bg-[#1D1F22] text-white shadow-xs"
                        : "bg-[#F1F5F9] text-[#1D1F22]"
                    }`}
                  >
                    02
                  </span>
                  <div>
                    <h3 className={`text-sm font-semibold leading-tight ${currentStep === 2 ? "text-[#1D1F22]" : "text-[#475569]"}`}>
                      {t("reg.health")}
                    </h3>
                    <p className="text-[11.5px] text-[#586577]">{t("reg.health_d")}</p>
                  </div>
                </div>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={currentStep === 2 ? "text-[#E3202B]" : "text-[#586577]"}>
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>

              {/* Step 3 Item */}
              <button
                type="button"
                onClick={() => currentStep > 3 && setCurrentStep(3)}
                className={`w-full text-left p-3.5 rounded-2xl flex items-center justify-between transition-all duration-200 cursor-pointer ${
                  currentStep === 3
                    ? "bg-[#F8FAFC] border border-slate-200/90 shadow-2xs scale-[1.01]"
                    : "hover:bg-slate-50/80 hover:scale-[1.005]"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                      currentStep === 3
                        ? "bg-[#1D1F22] text-white shadow-xs"
                        : "bg-[#F1F5F9] text-[#1D1F22]"
                    }`}
                  >
                    03
                  </span>
                  <div>
                    <h3 className={`text-sm font-semibold leading-tight ${currentStep === 3 ? "text-[#1D1F22]" : "text-[#475569]"}`}>
                      {t("lang.label")}
                    </h3>
                    <p className="text-[11.5px] text-[#586577]">{t("reg.language_d")}</p>
                  </div>
                </div>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={currentStep === 3 ? "text-[#E3202B]" : "text-[#586577]"}>
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>

              {/* Step 4 Item */}
              <button
                type="button"
                onClick={() => {
                  if (currentStep === 4) setCurrentStep(4);
                }}
                className={`w-full text-left p-3.5 rounded-2xl flex items-center justify-between transition-all duration-200 cursor-pointer ${
                  currentStep === 4
                    ? "bg-[#F8FAFC] border border-slate-200/90 shadow-2xs scale-[1.01]"
                    : "hover:bg-slate-50/80 hover:scale-[1.005]"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                      currentStep === 4
                        ? "bg-[#1D1F22] text-white shadow-xs"
                        : "bg-[#F1F5F9] text-[#1D1F22]"
                    }`}
                  >
                    04
                  </span>
                  <div>
                    <h3 className={`text-sm font-semibold leading-tight ${currentStep === 4 ? "text-[#1D1F22]" : "text-[#475569]"}`}>
                      {t("reg.verify")}
                    </h3>
                    <p className="text-[11.5px] text-[#586577]">{t("reg.verify_d")}</p>
                  </div>
                </div>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={currentStep === 4 ? "text-[#E3202B]" : "text-[#586577]"}>
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>
            </div>

            {/* Dark Obsidian Live Profile Preview Card */}
            <div
              className="rounded-[28px] p-6 text-white relative overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.35)]"
              style={{
                background: "linear-gradient(145deg, #18191E 0%, #101115 60%, #1F0D12 100%)",
              }}
            >
              {/* Crimson Glow Accent */}
              <div
                className="absolute -right-8 -top-8 w-44 h-44 rounded-full pointer-events-none"
                style={{
                  background: "radial-gradient(circle, rgba(227,32,43,0.4) 0%, transparent 70%)",
                  filter: "blur(20px)",
                }}
              />

              {/* Header */}
              <div className="relative z-10 flex items-center justify-between mb-5">
                <span className="text-[11px] font-mono tracking-[0.2em] uppercase text-[#FF7A7E] font-bold flex items-center gap-1.5">
                  {t("reg.preview")}
                </span>
                <span className="w-2.5 h-2.5 rounded-full bg-[#E3202B] ae-pulse-glow" />
              </div>

              {/* Live Values */}
              <div className="relative z-10 space-y-3.5 text-xs">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <span className="text-white/60">{t("reg.diet")}</span>
                  <span className="font-semibold text-white bg-white/10 px-2.5 py-1 rounded-lg">
                    {tv(diet)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <span className="text-white/60">{t("reg.goals")}</span>
                  <span className="font-semibold text-white max-w-[170px] truncate text-right">
                    {goals.map(tv).join(", ")}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <span className="text-white/60">{t("lang.label")}</span>
                  <span className="font-semibold text-[#FF8A90] font-sans bg-white/10 px-2.5 py-1 rounded-lg">
                    {getLanguageLabel(preference)}
                  </span>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="relative z-10 mt-5 pt-1">
                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden mb-2">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FF6B6F] via-[#E3202B] to-[#FF4A52] transition-all duration-500 ease-out shadow-[0_0_12px_rgba(227,32,43,0.6)]"
                    style={{ width: `${calculateProgress()}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-white/60">
                  <span>{t("reg.progress", { pct: calculateProgress() })}</span>
                  <span className="font-mono text-white/80">{t("reg.step", { n: currentStep, total: 4 })}</span>
                </div>
              </div>
            </div>
          </div>

          {/* ============ RIGHT COLUMN: MULTI-STEP FORM ============ */}
          <div className="order-1 lg:order-2 lg:col-span-8 bg-white/85 backdrop-blur-xl rounded-[24px] sm:rounded-[32px] p-5 sm:p-10 border border-white/90 shadow-[0_24px_60px_rgba(29,31,34,0.06),0_2px_8px_rgba(29,31,34,0.03),inset_0_1px_0_rgba(255,255,255,0.9)]">
            {/* Compact Mobile Step Progress */}
            <div className="lg:hidden mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#586577] mb-1.5">
                <span className="font-bold text-[#E3202B]">{t("reg.step", { n: currentStep, total: 4 })}</span>
                <span>{calculateProgress()}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E3202B] transition-all duration-300"
                  style={{ width: `${calculateProgress()}%` }}
                />
              </div>
            </div>
            <form onSubmit={handleNext}>
              {/* STEP 1: ACCOUNT. No fade-in: it is the first thing on the page. */}
              {currentStep === 1 && (
                <div className="space-y-6">
                  <div>
                    <span className="text-xs font-mono font-bold tracking-[0.2em] text-[#C8161F] uppercase">
                      {t("reg.step", { n: 1, total: 4 })}
                    </span>
                    <h1
                      className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22] mt-1 mb-2"
                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                    >
                      {t("reg.create")}
                    </h1>
                    <p className="text-sm text-[#586577]">
                      {t("reg.create_d")}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="register-full-name" className="block text-xs font-medium text-[#475569] mb-1.5">
                        {t("common.full_name")}
                      </label>
                      <input id="register-full-name"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t("reg.name_ph")}
                        required
                        suppressHydrationWarning
                        className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1.5">
                        {t("common.mobile")}
                      </label>
                      <div className="flex rounded-2xl bg-[#F8FAFC] border border-slate-200/90 overflow-hidden focus-within:ring-2 focus-within:ring-[#E3202B]/20 focus-within:border-[#E3202B]">
                        <span className="px-3.5 py-3 text-xs font-medium text-[#586577] bg-slate-100/70 border-r border-slate-200 flex items-center gap-1">
                          <span>+91</span>
                        </span>
                        <input
                          type="tel"
                          aria-label="Mobile number"
                          value={mobile}
                          onChange={(e) => setMobile(e.target.value)}
                          placeholder="98765 43210"
                          maxLength={10}
                          suppressHydrationWarning
                          className="w-full px-4 py-3 bg-transparent text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="register-email-address" className="block text-xs font-medium text-[#475569] mb-1.5">
                      {t("common.email")}
                    </label>
                    <input id="register-email-address"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                      suppressHydrationWarning
                      className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] transition-all"
                    />
                  </div>

                  <div>
                    <label htmlFor="register-password" className="block text-xs font-medium text-[#475569] mb-1.5">
                      {t("common.password")}
                    </label>
                    <div className="relative">
                      <input id="register-password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t("reg.pw_ph")}
                        required
                        suppressHydrationWarning
                        className="w-full px-4 py-3 pr-12 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        suppressHydrationWarning
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors p-1 cursor-pointer"
                        aria-label={t("reg.pw_toggle")}
                      >
                        {showPassword ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        )}
                      </button>
                    </div>
                    
                    {/* 4-Segment Strength Indicator */}
                    <div className="mt-2.5">
                      <div className="grid grid-cols-4 gap-2.5 h-1.5">
                        <div className={`rounded-full transition-all duration-300 ${strength >= 1 ? "bg-[#E3202B] shadow-[0_0_8px_rgba(227,32,43,0.35)]" : "bg-slate-200"}`} />
                        <div className={`rounded-full transition-all duration-300 ${strength >= 2 ? "bg-[#E3202B] shadow-[0_0_8px_rgba(227,32,43,0.35)]" : "bg-slate-200"}`} />
                        <div className={`rounded-full transition-all duration-300 ${strength >= 3 ? "bg-[#FCA5A5]" : "bg-slate-200"}`} />
                        <div className={`rounded-full transition-all duration-300 ${strength >= 4 ? "bg-emerald-500" : "bg-slate-200"}`} />
                      </div>
                      <p className="text-[11px] text-[#586577] mt-1.5 flex items-center justify-between">
                        <span>{t("reg.pw_hint")}</span>
                        <span className="font-medium text-[#1D1F22]">
                          {strength >= 4 ? t("reg.pw_strong") : strength >= 2 ? t("reg.pw_moderate") : strength === 1 ? t("reg.pw_basic") : ""}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: HEALTH PROFILE */}
              {currentStep === 2 && (
                <div className="space-y-6 ae-fade-in">
                  <div>
                    <span className="text-xs font-mono font-bold tracking-[0.2em] text-[#C8161F] uppercase">
                      {t("reg.step", { n: 2, total: 4 })}
                    </span>
                    <h1
                      className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22] mt-1 mb-2"
                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                    >
                      {t("reg.personalize")}
                    </h1>
                    <p className="text-sm text-[#586577]">
                      {t("reg.personalize_d")}
                    </p>
                  </div>

                  {/* Diet Selector Pills */}
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-2 uppercase tracking-wider">
                      {t("reg.diet_pattern")}
                    </label>
                    <div className="flex flex-wrap gap-2.5">
                      {[
                        { id: "Vegetarian", label: "Vegetarian" },
                        { id: "Eggetarian", label: "Eggetarian" },
                        { id: "Non-vegetarian", label: "Non-vegetarian" },
                        { id: "Vegan", label: "Vegan" },
                        { id: "Jain", label: "Jain" },
                        { id: "Sattvic", label: "Sattvic" },
                      ].map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setDiet(d.id)}
                          className={`px-4 py-2.5 rounded-full text-xs font-semibold transition-all duration-150 cursor-pointer ${
                            diet === d.id
                              ? "bg-[#1D1F22] text-white shadow-xs scale-[1.02]"
                              : "bg-white text-[#475569] border border-slate-200/90 hover:bg-slate-50"
                          }`}
                        >
                          {tv(d.label)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Primary Health Goal Pills */}
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-2 uppercase tracking-wider">
                      {t("reg.goals_pick")}
                    </label>
                    <div className="flex flex-wrap gap-2.5">
                      {[
                        { id: "Blood sugar", label: "Blood sugar" },
                        { id: "Heart health", label: "Heart health" },
                        { id: "Weight management", label: "Weight" },
                        { id: "Energy & sleep", label: "Energy" },
                        { id: "Sleep", label: "Sleep" },
                        { id: "Gut & digestion", label: "Gut & digestion" },
                        { id: "Longevity", label: "Longevity" },
                      ].map((g) => {
                        const isSelected = goals.includes(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => toggleGoal(g.id)}
                            className={`px-4 py-2.5 rounded-full text-xs font-semibold transition-all duration-150 cursor-pointer ${
                              isSelected
                                ? "bg-[#1D1F22] text-white shadow-xs scale-[1.02]"
                                : "bg-white text-[#475569] border border-slate-200/90 hover:bg-slate-50"
                            }`}
                          >
                            {isSelected && <span className="mr-1.5 text-[#E3202B]">●</span>}
                            {tv(g.label)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Daily Activity Level */}
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-2 uppercase tracking-wider">
                      {t("reg.activity")}
                    </label>
                    <div className="flex flex-wrap gap-2.5">
                      {["Sedentary", "Light", "Moderate", "Active"].map((act) => (
                        <button
                          key={act}
                          type="button"
                          onClick={() => setActivity(act)}
                          className={`px-4 py-2.5 rounded-full text-xs font-semibold transition-all duration-150 cursor-pointer ${
                            activity === act
                              ? "bg-[#1D1F22] text-white shadow-xs scale-[1.02]"
                              : "bg-white text-[#475569] border border-slate-200/90 hover:bg-slate-50"
                          }`}
                        >
                          {tv(act)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Average Nightly Sleep Slider */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-semibold text-[#475569] uppercase tracking-wider">
                        {t("reg.sleep")}
                      </label>
                      <span className="text-sm font-bold text-[#C8161F] font-mono">{sleepHours} h</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={10}
                      step={0.5}
                      aria-label="Sleep hours"
                      value={sleepHours}
                      onChange={(e) => setSleepHours(parseFloat(e.target.value))}
                      className="w-full accent-[#E3202B] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] text-[#586577] mt-1">
                      <span>4 h</span>
                      <span>{t("safety.sleep_range")}</span>
                      <span>10 h</span>
                    </div>
                  </div>

                  {/* Age Group & Gender */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div>
                      <label htmlFor="register-age-cohort" className="block text-xs font-semibold text-[#475569] mb-1.5 uppercase tracking-wider">
                        {t("reg.age")}
                      </label>
                      <select id="register-age-cohort"
                        value={ageGroup}
                        onChange={(e) => setAgeGroup(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] cursor-pointer"
                      >
                        <option value="18-27 years">{t("reg.age1")}</option>
                        <option value="28-40 years">{t("reg.age2")}</option>
                        <option value="41-55 years">{t("reg.age3")}</option>
                        <option value="56+ years">{t("reg.age4")}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#475569] mb-1.5 uppercase tracking-wider">
                        {t("reg.gender")}
                      </label>
                      <div className="flex rounded-2xl bg-[#F8FAFC] border border-slate-200/90 p-1">
                        {(["Male", "Female", "Other"] as const).map((gn) => (
                          <button
                            key={gn}
                            type="button"
                            onClick={() => setGender(gn)}
                            className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                              gender === gn
                                ? "bg-white text-[#1D1F22] shadow-xs"
                                : "text-[#586577] hover:text-[#1D1F22]"
                            }`}
                          >
                            {tv(gn)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Height & Weight */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="register-height" className="block text-xs font-semibold text-[#475569] mb-1.5 uppercase tracking-wider">
                        {t("common.height")}
                      </label>
                      <input id="register-height"
                        type="number"
                        min={50}
                        max={250}
                        step="0.1"
                        value={heightCm}
                        onChange={(e) => setHeightCm(e.target.value)}
                        placeholder="e.g. 172"
                        className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B]"
                      />
                    </div>
                    <div>
                      <label htmlFor="register-weight" className="block text-xs font-semibold text-[#475569] mb-1.5 uppercase tracking-wider">
                        {t("common.weight")}
                      </label>
                      <input id="register-weight"
                        type="number"
                        min={15}
                        max={300}
                        step="0.1"
                        value={weightKg}
                        onChange={(e) => setWeightKg(e.target.value)}
                        placeholder="e.g. 68"
                        className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: LANGUAGE & TERMS */}
              {currentStep === 3 && (
                <div className="space-y-6 ae-fade-in">
                  <div>
                    <span className="text-xs font-mono font-bold tracking-[0.2em] text-[#C8161F] uppercase">
                      {t("reg.step", { n: 3, total: 4 })}
                    </span>
                    <h1
                      className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22] mt-1 mb-2"
                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                    >
                      {t("reg.choose")}
                    </h1>
                    <p className="text-sm text-[#586577]">
                      {t("reg.choose_d")}
                    </p>
                  </div>

                  {/* Languages Grid */}
                  <div className="space-y-4 max-h-[340px] overflow-y-auto p-1">
                    {LANGUAGE_GROUPS.map((group) => (
                      <fieldset key={group.title}>
                        <legend className="mb-2 text-xs font-semibold text-[#475569]">{t(group.title)}</legend>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {group.languages.map((lang) => {
                            const isSelected = preference === lang.code;
                            return (
                              <button
                                key={lang.code}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => void choose(lang.code)}
                                className={`p-3 rounded-2xl border text-left flex flex-col transition-all duration-150 cursor-pointer ${
                                  isSelected
                                    ? "bg-[#1D1F22] text-white border-[#1D1F22] shadow-xs scale-[1.02]"
                                    : "bg-[#F8FAFC] text-[#1D1F22] border-slate-200/90 hover:bg-slate-50"
                                }`}
                              >
                                <span className="text-xs font-semibold">{lang.label}</span>
                                <span lang={lang.code} className={`text-sm mt-0.5 ${isSelected ? "text-[#FF8A90]" : "text-[#586577]"}`}>
                                  {lang.nativeLabel}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>
                    ))}
                  </div>

                  {/* Terms Checkbox */}
                  <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="terms"
                      checked={agreedTerms}
                      onChange={(e) => setAgreedTerms(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded text-[#E3202B] focus:ring-[#E3202B] border-slate-300 cursor-pointer"
                    />
                    <label htmlFor="terms" className="text-xs text-[#586577] leading-relaxed cursor-pointer">
                      <SafetyText k="safety.terms_consent" />
                    </label>
                  </div>
                </div>
              )}

              {/* STEP 4: MOBILE OTP VERIFICATION */}
              {currentStep === 4 && (
                <MobileOtpSection
                  headingAs="h1"
                  mobile={mobile}
                  otp={otp}
                  setOtp={setOtp}
                  onVerify={handleVerifyAndComplete}
                  onBack={handleBack}
                  onEditMobile={() => setCurrentStep(1)}
                  isLoading={isLoading}
                  stepNumber={4}
                  totalSteps={4}
                  statusMessage={otpStatusMessage}
                  onResendOtp={async () => {
                    const res = await sendPhoneOtp(mobile, {
                      full_name: fullName.trim(),
                      email: email.trim().toLowerCase(),
                      role: "patient",
                    });
                    if (res.success) {
                      setOtpStatusMessage(te(res.message, "reg.new_code"));
                    } else {
                      setErrorMsg(te(res.error, "reg.e_resend"));
                    }
                  }}
                />
              )}

              {/* Error Banner */}
              {errorMsg && (
                <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium ae-fade-in">
                  {errorMsg}
                </div>
              )}

              {/* Action Buttons: Back & Continue (Steps 1-3; Step 4 uses MobileOtpSection buttons) */}
              {currentStep < 4 && (
                <div className="mt-8 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleBack}
                    disabled={isLoading}
                    suppressHydrationWarning
                    className="px-6 py-2.5 rounded-full text-xs font-semibold text-[#475569] bg-[#ECEFF3] hover:bg-[#E2E8F0] active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 12H5M12 19l-7-7 7-7" />
                    </svg>
                    <span>{t("common.back")}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isLoading}
                    suppressHydrationWarning
                    className="py-3 px-8 rounded-full text-xs font-semibold text-white shadow-[0_10px_24px_rgba(29,31,34,0.18)] hover:opacity-95 active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    style={{
                      background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
                    }}
                  >
                    {isLoading ? (
                      <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    ) : currentStep === 3 ? (
                      <>
                        <span>{t("reg.send_otp")}</span>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12h14M12 5l7 7-7 7" />
                        </svg>
                      </>
                    ) : (
                      <>
                        <span>{t("common.continue")}</span>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12h14M12 5l7 7-7 7" />
                        </svg>
                      </>
                    )}
                  </button>
                </div>
              )}
            </form>
          </div>

        </div>
      </main>

      {/* Footer copyright */}
      <footer className="text-center py-4 text-xs text-[#586577]">
        © 2026 AETHRIZ AI Healthcare And Advanced Research Private Limited · Privacy & Terms
      </footer>
    </div>
  );
}
