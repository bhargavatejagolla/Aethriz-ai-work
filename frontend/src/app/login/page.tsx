"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ShieldCheck, HeartPulse, Sparkles, Lock } from "lucide-react";
import { saveSession, fetchCurrentSession, parseAethrizEmailIdentity, getAuthHeaders } from "@/lib/auth";
import { useBrandHomeHref } from "@/lib/useBrandHomeHref";
import { applyAccountLanguage, currentChoice } from "@/lib/languageAccount";
import LanguagePicker from "@/components/i18n/LanguagePicker";
import { getSupabaseClient, invokeEdgeFunction } from "@/lib/supabase/client";
import { sendPhoneOtp, verifyPhoneOtp } from "@backend/lib/supabase";
import { useI18n } from "@/lib/i18n/I18nProvider";

export default function LoginPage() {
  const { t, te } = useI18n();
  const router = useRouter();
  const brandHref = useBrandHomeHref("/");
  const [tab, setTab] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpNotice, setOtpNotice] = useState("");
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successRole, setSuccessRole] = useState<string | null>(null);

  const handleSendLoginOtp = async () => {
    setErrorMsg("");
    setOtpNotice("");
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) {
      setErrorMsg(t("login.e_mobile"));
      return;
    }
    setOtpSending(true);
    try {
      const checkRes = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: digits }),
      });
      const checkData = await checkRes.json().catch(() => ({}));
      if (checkRes.ok && !checkData?.exists) {
        setErrorMsg(t("login.e_no_mobile"));
        setOtpSending(false);
        return;
      }

      const res = await sendPhoneOtp(digits);
      if (!res.success) {
        setErrorMsg(te(res.error, "login.e_send"));
      } else {
        setOtpNotice(t("login.sent_to", { phone: res.formattedPhone ?? digits }));
      }
    } catch {
      setErrorMsg(t("login.e_send"));
    } finally {
      setOtpSending(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg("");
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg(t("login.e_service"));
      return;
    }
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (error) {
        setErrorMsg(te(error.message, "login.e_google"));
      }
    } catch {
      setErrorMsg(t("login.e_google"));
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setIsLoading(true);

    try {
      const supabase = getSupabaseClient();
      if (tab === "email") {
        if (!email || !password) {
          setErrorMsg(t("login.e_both"));
          setIsLoading(false);
          return;
        }

        const cleanEmail = email.trim().toLowerCase();
        const parsedIdentity = parseAethrizEmailIdentity(cleanEmail);

        // 1. Try real Supabase Auth first
        if (supabase) {
          try {
            const languageChoice = currentChoice();
            const { data, error } = await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password,
            });
            if (!error && data.user) {
              invokeEdgeFunction("check-user-credits", {
                method: "POST",
                body: { action: "claim_trial" },
              }).catch(() => { });

              const { user } = await fetchCurrentSession();
              const role =
                user?.role ||
                (data.user.user_metadata?.role as string) ||
                parsedIdentity.role;

              if (!user) {
                const meta = data.user.user_metadata || {};
                const metaGender = (meta.gender_identity as string) || (meta.gender as string);
                const metaProfile =
                  meta.anatomy_profile === "female" || meta.anatomy_profile === "male"
                    ? meta.anatomy_profile
                    : metaGender?.toLowerCase() === "female"
                      ? "female"
                      : metaGender?.toLowerCase() === "male"
                        ? "male"
                        : undefined;
                saveSession({
                  id: data.user.id,
                  name:
                    (meta.full_name as string) ||
                    (meta.name as string) ||
                    parsedIdentity.displayName,
                  email: data.user.email || cleanEmail,
                  role: role as "patient" | "doctor" | "admin",
                  dob: (meta.dob as string) || undefined,
                  gender: metaGender,
                  anatomyProfile: metaProfile,
                  ageGroup: meta.age_group,
                  language: (meta.preferred_language as string) || "en",
                });
              }
              // fetchCurrentSession has already applied the profile's language when it could load the profile.
              if (!user && role === "patient") {
                applyAccountLanguage(data.user.id, data.user.user_metadata?.preferred_language as string | undefined, languageChoice);
              }

              if (role === "admin") {
                await fetch("/api/auth/admin-login", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ email: cleanEmail, password }),
                }).catch(() => { });
              }

              const targetPath =
                role === "doctor" ? "/doctor-portal" : role === "admin" ? "/admin" : "/dashboard";
              setSuccessRole(role);
              router.replace(targetPath);
              setTimeout(() => {
                if (typeof window !== "undefined" && window.location.pathname === "/login") {
                  window.location.assign(targetPath);
                }
              }, 300);
              return;
            }
            if (error) {
              const errMsg = (error.message || "").toLowerCase();
              const errCode = (error as { code?: string }).code || "";
              if (errCode === "user_banned" || errMsg.includes("banned")) {
                setErrorMsg(
                  t("login.e_banned")
                );
                setIsLoading(false);
                return;
              }
              if (errCode === "email_not_confirmed" || errMsg.includes("email not confirmed")) {
                setErrorMsg(
                  t("login.e_unconfirmed")
                );
                setIsLoading(false);
                return;
              }
            }
          } catch {
            // Fall through to role-based / demo handling below
          }
        }

        // 2. Allow administrator sign-in via server admin-login endpoint (validated server-side)
        const adminRes = await fetch("/api/auth/admin-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password }),
        }).catch(() => null);
        if (adminRes?.ok) {
          const adminJson = await adminRes.json().catch(() => ({}));
          if (adminJson.success) {
            if (supabase) {
              await supabase.auth.signOut({ scope: "local" }).catch(() => {});
            }
            saveSession(adminJson.user);
            setSuccessRole("admin");
            router.replace("/admin");
            setTimeout(() => {
              if (typeof window !== "undefined" && window.location.pathname === "/login") {
                // Fallback for when the router navigation above did not leave this page.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.assign("/admin");
              }
            }, 300);
            return;
          }
          setErrorMsg(te(adminJson.error, "login.e_password"));
          setIsLoading(false);
          return;
        }

        // 3. Verify whether the email exists in our database so we give a clear prompt
        try {
          const checkRes = await fetch("/api/auth/check-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: cleanEmail }),
          });
          const checkData = await checkRes.json().catch(() => ({}));
          if (checkRes.ok && !checkData?.exists) {
            setErrorMsg(
              t("login.e_no_email")
            );
            setIsLoading(false);
            return;
          }
        } catch {
          // Fall through to generic invalid credentials message
        }

        setErrorMsg(t("login.e_password"));
        setIsLoading(false);
        return;
      } else {
        const digits = phone.replace(/\D/g, "");
        if (digits.length < 10) {
          setErrorMsg(t("login.e_mobile"));
          setIsLoading(false);
          return;
        }

        const checkRes = await fetch("/api/auth/check-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: digits }),
        });
        const checkData = await checkRes.json().catch(() => ({}));
        if (checkRes.ok && !checkData?.exists) {
          setErrorMsg(
            t("login.e_no_mobile")
          );
          setIsLoading(false);
          return;
        }

        if (otp.trim().length !== 6) {
          setErrorMsg(t("login.e_otp"));
          setIsLoading(false);
          return;
        }

        const res = await verifyPhoneOtp(digits, otp.trim());
        if (!res.success || !res.user) {
          setErrorMsg(te(res.error, "login.e_otp_bad"));
          setIsLoading(false);
          return;
        }

        const meta = (res.user.user_metadata || {}) as Record<string, unknown>;
        let resolvedRole: "patient" | "doctor" | "admin" =
          meta.role === "doctor" || meta.role === "admin" ? meta.role : "patient";

        const otpAuthHeaders = await getAuthHeaders();

        // Query website schema directly for res.user.id with authenticated Bearer JWT
        const docLookup = await fetch(
          `/api/doctor/profile?userId=${encodeURIComponent(res.user.id)}`,
          { headers: otpAuthHeaders, cache: "no-store" }
        )
          .then((r) => r.json().catch(() => null))
          .catch(() => null);

        if (docLookup?.found && docLookup?.doctor) {
          const d = docLookup.doctor;
          resolvedRole = "doctor";
          saveSession({
            id: res.user.id,
            name: d.name || (meta.full_name as string) || (meta.name as string) || "Doctor",
            email: d.email || res.user.email || "",
            phone: d.phone || res.user.phone || `+91${digits.slice(-10)}`,
            role: "doctor",
            specialty: d.specialization || undefined,
            medicalRegNo: d.registrationNo || undefined,
            hospital: d.hospital || undefined,
            experience: d.experienceLabel || undefined,
            qualification: d.qualification || undefined,
            bio: d.bio || undefined,
            language: Array.isArray(d.languages) ? d.languages.join(", ") : undefined,
          });
        } else {
          const languageChoice = currentChoice();
          const patientLookup = await fetch(
            `/api/patient/data?userId=${encodeURIComponent(res.user.id)}`,
            { headers: otpAuthHeaders, cache: "no-store" }
          )
            .then((r) => r.json().catch(() => null))
            .catch(() => null);

          if (patientLookup?.role === "doctor") {
            resolvedRole = "doctor";
          } else if (patientLookup?.role === "admin") {
            resolvedRole = "admin";
          }

          if (patientLookup?.success && patientLookup?.profile) {
            const p = patientLookup.profile;
            const h = patientLookup.health;
            if (resolvedRole === "patient") {
              applyAccountLanguage(res.user.id, h?.languageIsSet ? h.language : null, languageChoice);
            }
            saveSession({
              id: res.user.id,
              name: p.name || (meta.full_name as string) || (meta.name as string) || "AETHRIZ User",
              email: p.email || res.user.email || "",
              phone: p.phone || res.user.phone || `+91${digits.slice(-10)}`,
              role: resolvedRole,
              gender: p.gender || undefined,
              dob: p.dob || undefined,
              diet: h?.diet || undefined,
              goals: Array.isArray(h?.goals) ? h.goals : [],
              language: h?.language || "en",
            });
          } else {
            const { user } = await fetchCurrentSession();
            if (user?.role === "doctor" || user?.role === "admin" || user?.role === "patient") {
              resolvedRole = user.role;
            }
            if (!user) {
              saveSession({
                id: res.user.id,
                name:
                  (meta.full_name as string) ||
                  (meta.name as string) ||
                  "AETHRIZ User",
                email: res.user.email || "",
                phone: res.user.phone || `+91${digits.slice(-10)}`,
                role: resolvedRole,
              });
            }
          }
        }

        const targetPath =
          resolvedRole === "doctor"
            ? "/doctor-portal"
            : resolvedRole === "admin"
              ? "/admin"
              : "/dashboard";
        setSuccessRole(resolvedRole);
        router.replace(targetPath);
        setTimeout(() => {
          if (typeof window !== "undefined" && window.location.pathname === "/login") {
            window.location.assign(targetPath);
          }
        }, 300);
        return;
      }
    } catch {
      setErrorMsg(t("login.e_network"));
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-[100dvh] lg:overflow-hidden bg-[#F8FAFC] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white flex flex-col relative">
      {/* Subtle Ambient Background Glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            "radial-gradient(ellipse 70% 45% at 50% 0%, rgba(227, 32, 43, 0.08), transparent 70%)",
        }}
      />

      {/* ============ TOP FLOATING NAVBAR ============ */}
      <header className="relative z-40 px-3 sm:px-6 pt-2 flex-shrink-0">
        <nav
          aria-label={t("nav.main")}
          className="relative max-w-[900px] mx-auto p-1.5 sm:p-2 pl-3.5 sm:pl-5 flex items-center justify-between gap-3 rounded-full border border-slate-200/80 bg-white shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
        >
          {/* Brand Logo & Name */}
          <Link href={brandHref} className="tap flex items-center gap-2.5 group flex-shrink-0">
            <div className="relative w-8 h-8 rounded-[9px] overflow-hidden shadow-xs flex-shrink-0 transition-transform group-hover:scale-105">
              <Image
                src="/brand/aethriz-hero-logo.png"
                alt="AETHRIZ logo"
                width={32}
                height={32}
                className="w-full h-full object-cover"
                priority
              />
            </div>
            <span className="flex flex-col leading-none max-[319px]:sr-only">
              <span
                className="font-semibold text-[15px] sm:text-[16px] tracking-[0.14em] text-[#1D1F22]"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                AETHRIZ
              </span>
              <span className="text-[8px] sm:text-[8.5px] tracking-[0.22em] text-[#C8161F] mt-[1px] font-mono">
                BIO-HEALTH AI
              </span>
            </span>
          </Link>

          {/* Right Action: Create an account */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3 sm:flex-shrink-0">
            <LanguagePicker compact />
            <span className="hidden sm:inline text-xs text-[#586577] font-medium">{t("login.new_here")}</span>
            <Link
              href="/register"
              className="tap inline-flex items-center gap-2 px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-full text-xs font-semibold text-white shadow-[0_8px_20px_rgba(14,15,17,0.2)] hover:opacity-95 transition-all cursor-pointer text-center leading-tight sm:whitespace-nowrap"
              style={{
                background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
              }}
            >
              <span>{t("login.create")}</span>
            </Link>
          </div>
        </nav>
      </header>

      {/* ============ MAIN SPLIT CONTENT (FITS IN 100dvh WITHOUT SCROLL) ============ */}
      <main className="relative z-10 max-w-[900px] w-full mx-auto px-4 sm:px-6 py-2 sm:py-3 flex-1 min-h-0 flex items-center justify-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">

          {/* ============ LEFT COLUMN: SIGN IN FORM ============ */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="lg:col-span-6 bg-white/95 backdrop-blur-xl rounded-[24px] sm:rounded-[28px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_20px_50px_rgba(29,31,34,0.06)] flex flex-col justify-center"
          >
            <div>
              {/* Title & Badge Inline */}
              <div className="flex flex-wrap gap-x-3 items-center justify-between gap-2 mb-0.5">
                <h1
                  className="text-2xl font-bold tracking-tight text-[#1D1F22] leading-tight"
                  style={{ fontFamily: "'Inter Tight', sans-serif" }}
                >
                  {t("login.welcome")}
                </h1>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF1F2] border border-[#FFE4E6] text-[11px] font-semibold text-[#BE123C]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48] ae-pulse" />
                  <span>{t("login.secure")}</span>
                </div>
              </div>
              <p className="text-xs text-[#586577] mb-3.5">
                {t("login.lead")}
              </p>

              {/* Animated Tabs: Email vs Mobile OTP */}
              <div className="p-1 rounded-xl bg-[#F1F5F9] flex items-center mb-3.5 relative">
                {(["email", "otp"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setTab(option)}
                    suppressHydrationWarning
                    className={`relative z-10 flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      option === tab ? "text-[#1D1F22]" : "text-[#586577] hover:text-[#1D1F22]"
                    }`}
                  >
                    {option === tab && (
                      <motion.span
                        layoutId="login-tab-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 30 }}
                        className="absolute inset-0 bg-white rounded-lg shadow-xs -z-10"
                      />
                    )}
                    {option === "email" ? t("login.tab_email") : t("login.tab_otp")}
                  </button>
                ))}
              </div>

              {/* Form Body */}
              <form onSubmit={handleLogin} className="space-y-2.5">
                {tab === "email" ? (
                  <>
                    <div>
                      <label htmlFor="login-email-address" className="block text-xs font-medium text-[#475569] mb-1.5">
                        {t("common.email")}
                      </label>
                      <input id="login-email-address"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        required
                        suppressHydrationWarning
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] transition-all"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="login-password" className="block text-xs font-medium text-[#475569]">{t("common.password")}</label>
                        <button
                          type="button"
                          aria-expanded={showResetHelp}
                          onClick={() => setShowResetHelp((shown) => !shown)}
                          className="tap inline-flex items-center text-xs font-medium text-[#C8161F] hover:underline"
                        >
                          {t("login.forgot")}
                        </button>
                      </div>
                      {showResetHelp && (
                        <p role="status" className="mb-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                          {t("login.reset_unavailable")}
                        </p>
                      )}
                      <div className="relative">
                        <input
                          id="login-password"
                          autoComplete="current-password"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          required
                          suppressHydrationWarning
                          className="w-full px-3.5 py-2.5 pr-11 rounded-xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? t("login.hide_pw") : t("login.show_pw")}
                          suppressHydrationWarning
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#586577] hover:text-[#475569] transition-colors cursor-pointer"
                        >
                          {showPassword ? (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          ) : (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1.5">
                        {t("common.mobile")}
                      </label>
                      <div className="flex rounded-2xl bg-[#F8FAFC] border border-slate-200/90 overflow-hidden focus-within:ring-2 focus-within:ring-[#E3202B]/20 focus-within:border-[#E3202B]">
                        <span className="px-3.5 py-3 text-xs font-medium text-[#586577] bg-slate-100/70 border-r border-slate-200 flex items-center gap-1.5">
                          <svg className="w-4 h-3 rounded-xs overflow-hidden shadow-2xs flex-shrink-0" viewBox="0 0 30 20">
                            <rect width="30" height="6.66" fill="#FF9933" />
                            <rect y="6.66" width="30" height="6.66" fill="#FFFFFF" />
                            <rect y="13.33" width="30" height="6.67" fill="#138808" />
                            <circle cx="15" cy="10" r="2.2" fill="none" stroke="#000080" strokeWidth="0.6" />
                          </svg>
                          <span>+91</span>
                        </span>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="98765 43210"
                          maxLength={10}
                          className="w-full px-4 py-3 bg-transparent text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="login-verification-code" className="block text-xs font-medium text-[#475569] mb-1.5">
                        {t("login.otp_label")}
                      </label>
                      <div className="flex gap-2">
                        <input id="login-verification-code"
                          type="text"
                          value={otp}
                          onChange={(e) => setOtp(e.target.value)}
                          placeholder={t("login.otp_ph")}
                          maxLength={6}
                          className="flex-1 px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B]"
                        />
                        <button
                          type="button"
                          onClick={handleSendLoginOtp}
                          disabled={otpSending}
                          className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-xs font-medium text-[#1D1F22] transition-colors cursor-pointer"
                        >
                          {otpSending ? t("common.sending") : t("login.send_otp")}
                        </button>
                      </div>
                      {otpNotice && (
                        <p className="mt-1.5 text-[11.5px] text-emerald-700 font-medium">
                          {otpNotice}
                        </p>
                      )}
                    </div>
                  </>
                )}

                {/* Keep me signed in */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="remember"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    suppressHydrationWarning
                    className="w-4 h-4 rounded text-[#E3202B] focus:ring-[#E3202B] border-slate-300 cursor-pointer"
                  />
                  <label htmlFor="remember" className="tap flex items-center text-xs text-[#586577] cursor-pointer">
                    {t("login.keep")}
                  </label>
                </div>

                {/* Error Banner */}
                {errorMsg && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium animate-in fade-in">
                    {errorMsg}
                  </div>
                )}

                {/* Success Banner */}
                {successRole && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium flex items-center gap-2 animate-in fade-in">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                    <span>{t("login.signing_as", { email: tab === "email" ? email : phone })}</span>
                  </div>
                )}

                {/* Submit CTA */}
                <button
                  type="submit"
                  disabled={isLoading}
                  suppressHydrationWarning
                  className="w-full py-2.5 px-6 rounded-full text-sm font-semibold text-white shadow-[0_12px_24px_rgba(29,31,34,0.18)] hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  style={{
                    background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
                  }}
                >
                  {isLoading ? (
                    <div className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  ) : (
                    <>
                      <span>{t("nav.sign_in")}</span>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M12 5l7 7-7 7" />
                      </svg>
                    </>
                  )}
                </button>
              </form>

              {/* Or continue with */}
              <div className="relative my-2.5 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <span className="relative px-3 bg-white text-[11px] text-[#586577]">
                  {t("login.or")}
                </span>
              </div>

              {/* Social Login Button: Google */}
              <div>
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  suppressHydrationWarning
                  className="w-full py-2.5 px-4 rounded-xl bg-[#F8FAFC] border border-slate-200/90 hover:bg-slate-50 text-xs font-semibold text-[#1D1F22] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.9c2.28-2.1 3.645-5.2 3.645-9.15z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.1-6.66-4.93H1.28v3.13C3.26 21.36 7.33 24 12 24z" />
                    <path fill="#FBBC05" d="M5.34 14.27c-.24-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.6H1.28C.46 8.24 0 10.07 0 12s.46 3.76 1.28 5.4l4.06-3.13z" />
                    <path fill="#EA4335" d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.28 6.6l4.06 3.13c.93-2.83 3.56-4.96 6.66-4.96z" />
                  </svg>
                  <span>{t("login.google")}</span>
                </button>
              </div>
            </div>
          </motion.div>

          {/* ============ RIGHT COLUMN: ANIMATED BIO-HEALTH GRAPHICS ============ */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.08, ease: "easeOut" }}
            className="hidden lg:flex lg:col-span-6 rounded-[28px] p-5 relative overflow-hidden flex-col justify-between shadow-[0_20px_50px_rgba(200,100,120,0.12)] border border-white/70"
            style={{
              background:
                "linear-gradient(145deg, #FFF5F5 0%, #F5F0FF 48%, #F0F7FF 100%)",
            }}
          >
            {/* Top Security & Feature Pills */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-white/80 shadow-xs text-[11px] font-semibold text-[#1D1F22]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>End-to-end encrypted</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-white/80 shadow-xs text-[11px] font-semibold text-[#C8161F]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t("home.lang_count")}</span>
              </div>
            </div>

            {/* Ambient 3D Floating Orbs */}
            <motion.div
              animate={{ y: [0, -10, 0], x: [0, 4, 0] }}
              transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
              className="absolute top-16 right-10 w-14 h-14 rounded-full pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%, #FF8A90 0%, #E3202B 55%, #7D0A11 100%)",
                boxShadow: "0 16px 32px rgba(227,32,43,0.3), inset 0 2px 4px rgba(255,255,255,0.6)",
              }}
            />
            <motion.div
              animate={{ y: [0, 8, 0], x: [0, -5, 0] }}
              transition={{ duration: 6.5, repeat: Infinity, ease: "easeInOut" }}
              className="absolute bottom-28 left-8 w-9 h-9 rounded-full pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%, #5E646A 0%, #1D1F22 65%, #0B0C0E 100%)",
                boxShadow: "0 12px 24px rgba(0,0,0,0.22), inset 0 1px 2px rgba(255,255,255,0.4)",
              }}
            />

            {/* Central Animated Biometric Radar + Live ECG Card */}
            <div className="relative z-10 w-full flex items-center justify-center gap-5 my-auto py-2">
              {/* Animated Pearl Radar Sphere */}
              <div className="relative w-40 h-40 flex items-center justify-center flex-shrink-0">
                <motion.div
                  animate={{ scale: [1, 1.18, 1], opacity: [0.45, 0.1, 0.45] }}
                  transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute inset-0 rounded-full border border-rose-300/70"
                />
                <div
                  className="relative w-32 h-32 rounded-full flex items-center justify-center shadow-[0_24px_60px_rgba(120,60,90,0.18)]"
                  style={{
                    background:
                      "radial-gradient(circle at 35% 30%, #FFFFFF 0%, #F5EFF8 50%, #E8DFEE 100%)",
                  }}
                >
                  <motion.div
                    animate={{ scale: [0.92, 1.08, 0.92] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                    className="w-16 h-16 rounded-full flex items-center justify-center"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(227,32,43,0.48) 0%, rgba(227,32,43,0.14) 60%, transparent 80%)",
                    }}
                  >
                    <HeartPulse className="w-6 h-6 text-[#E3202B]" />
                  </motion.div>
                </div>
              </div>

              {/* Animated Live ECG & Biometric Telemetry Card */}
              <div className="bg-white/95 backdrop-blur-md rounded-2xl p-4 shadow-[0_16px_36px_rgba(29,31,34,0.08)] border border-white/90 w-52 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#586577] uppercase tracking-wider">
                    Bio-Sync
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Active
                  </span>
                </div>

                {/* Animated ECG SVG Path */}
                <div className="h-10 w-full rounded-xl bg-rose-50/70 border border-rose-100 px-2 flex items-center overflow-hidden">
                  <svg viewBox="0 0 180 40" className="w-full h-8">
                    <motion.path
                      d="M 0 20 L 32 20 L 42 12 L 50 28 L 58 6 L 68 34 L 76 20 L 110 20 L 120 14 L 128 26 L 136 8 L 144 32 L 152 20 L 180 20"
                      fill="none"
                      stroke="#E3202B"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={{ pathLength: 0, opacity: 0.4 }}
                      animate={{ pathLength: [0, 1, 1], opacity: [0.5, 1, 0.5] }}
                      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                    />
                  </svg>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-semibold">
                    <span className="text-[#1D1F22]">Vitality Index</span>
                    <span className="text-emerald-600">Optimal</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <motion.div
                      initial={{ width: "0%" }}
                      animate={{ width: "86%" }}
                      transition={{ duration: 1.1, ease: "easeOut" }}
                      className="h-full rounded-full bg-emerald-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Security & Quote Card */}
            <div className="relative z-10 bg-white/90 backdrop-blur-md rounded-2xl p-3.5 border border-white/80 shadow-[0_10px_25px_rgba(0,0,0,0.04)] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs sm:text-sm font-medium text-[#1D1F22] leading-snug">
                  “{t("login.quote")}”
                </p>
                <p className="text-[11px] text-[#586577] mt-1">
                  Priyadarshini Mishra · Cuttack
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0">
                <Lock className="w-4 h-4" />
              </div>
            </div>
          </motion.div>

        </div>
      </main>
    </div>
  );
}
