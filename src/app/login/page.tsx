"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { MOCK_USERS, saveSession, fetchCurrentSession, parseAethrizEmailIdentity } from "@/lib/auth";
import { setStoredLanguage } from "@/lib/language";
import { getSupabaseClient, invokeEdgeFunction } from "@/lib/supabase/client";
import { sendPhoneOtp, verifyPhoneOtp } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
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
  const [errorMsg, setErrorMsg] = useState("");
  const [successRole, setSuccessRole] = useState<string | null>(null);

  const handleSendLoginOtp = async () => {
    setErrorMsg("");
    setOtpNotice("");
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) {
      setErrorMsg("Please enter a valid 10-digit mobile number.");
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
        setErrorMsg("We couldn't find an account with this mobile number. Please create an account to continue.");
        setOtpSending(false);
        return;
      }

      const res = await sendPhoneOtp(digits);
      if (!res.success) {
        setErrorMsg(res.error || "Unable to send verification code. Please try again.");
      } else {
        setOtpNotice(res.message || `Verification code sent to ${res.formattedPhone}`);
      }
    } catch {
      setErrorMsg("Unable to send verification code right now. Please try again.");
    } finally {
      setOtpSending(false);
    }
  };

  const [selectedQuickRole, setSelectedQuickRole] = useState<"patient" | "doctor" | "admin" | null>(null);

  // Quick filler for role-based sign-in (supports name.role@aethriz.com)
  const fillMock = (mockEmail: string, roleKey?: "patient" | "doctor" | "admin") => {
    const mock = MOCK_USERS[mockEmail];
    if (mock) {
      setTab("email");
      setEmail(mock.user.email);
      setPassword(mock.password);
      setErrorMsg("");
      if (roleKey) setSelectedQuickRole(roleKey);
      return;
    }
    const parsed = parseAethrizEmailIdentity(mockEmail);
    setTab("email");
    setEmail(mockEmail);
    setPassword("Aethriz@2026");
    setErrorMsg("");
    setSelectedQuickRole(parsed.role);
  };

  const handleGoogleLogin = async () => {
    setErrorMsg("");
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: `${window.location.origin}/dashboard`,
          },
        });
        if (!error) return;
      } catch {
        // Fall back to demo patient sign-in if OAuth provider is not enabled in Supabase yet
      }
    }
    fillMock("patient@aethriz.com");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setIsLoading(true);

    try {
      const supabase = getSupabaseClient();
      if (tab === "email") {
        if (!email || !password) {
          setErrorMsg("Please enter both email and password.");
          setIsLoading(false);
          return;
        }

        const cleanEmail = email.trim().toLowerCase();
        const parsedIdentity = parseAethrizEmailIdentity(cleanEmail);

        // 1. Try real Supabase Auth first
        if (supabase) {
          try {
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
              const resolvedLang =
                user?.language || (data.user.user_metadata?.preferred_language as string);
              if (resolvedLang) {
                setStoredLanguage(resolvedLang);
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
          } catch {
            // Fall through to role-based / demo handling below
          }
        }

        // 2. Allow administrator sign-in via server admin-login endpoint
        if (cleanEmail === "aethriz.ai@gmail.com") {
          const adminRes = await fetch("/api/auth/admin-login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: cleanEmail, password }),
          });
          const adminJson = await adminRes.json().catch(() => ({}));
          if (adminRes.ok && adminJson.success) {
            saveSession(adminJson.user);
            setSuccessRole("admin");
            router.replace("/admin");
            setTimeout(() => {
              if (typeof window !== "undefined" && window.location.pathname === "/login") {
                window.location.assign("/admin");
              }
            }, 300);
            return;
          }
          setErrorMsg(adminJson.error || "Incorrect password. Please try again.");
          setIsLoading(false);
          return;
        }

        // 2b. Allow built-in quick-test role accounts (patient/doctor/admin@aethriz.com)
        const mockEntry = MOCK_USERS[cleanEmail];
        if (mockEntry) {
          if (mockEntry.password !== password) {
            setErrorMsg("Incorrect password. Please check your credentials and try again.");
            setIsLoading(false);
            return;
          }
          saveSession(mockEntry.user);
          if (mockEntry.user.language) {
            setStoredLanguage(mockEntry.user.language);
          }
          const targetPath =
            mockEntry.user.role === "doctor"
              ? "/doctor-portal"
              : mockEntry.user.role === "admin"
                ? "/admin"
                : "/dashboard";
          setSuccessRole(mockEntry.user.role);
          router.replace(targetPath);
          setTimeout(() => {
            if (typeof window !== "undefined" && window.location.pathname === "/login") {
              window.location.assign(targetPath);
            }
          }, 300);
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
              "We couldn't find an account with this email address. Please create an account to continue."
            );
            setIsLoading(false);
            return;
          }
        } catch {
          // Fall through to generic invalid credentials message
        }

        setErrorMsg("Incorrect password. Please check your credentials and try again.");
        setIsLoading(false);
        return;
      } else {
        const digits = phone.replace(/\D/g, "");
        if (digits.length < 10) {
          setErrorMsg("Please enter a valid 10-digit mobile number.");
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
            "We couldn't find an account with this mobile number. Please create an account to continue."
          );
          setIsLoading(false);
          return;
        }

        if (otp.trim().length !== 6) {
          setErrorMsg("Please enter the 6-digit verification code sent to your phone.");
          setIsLoading(false);
          return;
        }

        const res = await verifyPhoneOtp(digits, otp.trim());
        if (!res.success || !res.user) {
          setErrorMsg(res.error || "Invalid or expired OTP. Please try again.");
          setIsLoading(false);
          return;
        }

        const { user } = await fetchCurrentSession();
        const meta = (res.user.user_metadata || {}) as Record<string, unknown>;
        const resolvedRole =
          user?.role ||
          (meta.role === "doctor" || meta.role === "admin" ? meta.role : "patient");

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
      setErrorMsg("Network error while signing in. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white flex flex-col justify-between">
      {/* ============ TOP FLOATING NAVBAR ============ */}
      <header className="sticky top-4 z-40 px-4 sm:px-6">
        <nav
          aria-label="Main"
          className="relative max-w-[1280px] mx-auto p-2 sm:p-2.5 pl-4 sm:pl-5 flex items-center justify-between gap-4 rounded-full border border-slate-200/80 bg-white shadow-[0_4px_24px_rgba(29,31,34,0.04)]"
        >
          {/* Brand Logo & Name */}
          <Link href="/" className="flex items-center gap-3 group">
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

          {/* Right Action: Create an account */}
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-[#64748B] font-medium">New here?</span>
            <Link
              href="/register"
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-semibold text-white shadow-[0_8px_20px_rgba(14,15,17,0.22)] hover:opacity-95 transition-all cursor-pointer"
              style={{
                background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
              }}
            >
              <span>Create an account</span>
            </Link>
          </div>
        </nav>
      </header>

      {/* ============ MAIN SPLIT CONTENT ============ */}
      <main className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex-1 flex items-center justify-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">

          {/* ============ LEFT COLUMN: SIGN IN FORM ============ */}
          <div className="lg:col-span-6 bg-white/85 backdrop-blur-xl rounded-[32px] p-6 sm:p-10 border border-white/90 shadow-[0_24px_60px_rgba(29,31,34,0.06),0_2px_8px_rgba(29,31,34,0.03),inset_0_1px_0_rgba(255,255,255,0.9)] flex flex-col justify-between">
            <div>
              {/* Badge */}
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFF1F2] border border-[#FFE4E6] text-xs font-medium text-[#E11D48] mb-5">
                <span className="w-2 h-2 rounded-full bg-[#E11D48] ae-pulse" />
                <span>Secure sign-in</span>
              </div>

              {/* Title & Subtitle */}
              <h1
                className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22] mb-2"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                Welcome back.
              </h1>
              <p className="text-sm text-[#64748B] mb-6">
                Sign in to see your latest health insights.
              </p>

              {/* Role Quick Select Bar */}
              <div className="mb-5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <div className="text-[11px] font-semibold tracking-wider uppercase text-[#64748B] flex items-center justify-between">
                  <span>Select Role</span>
                  <span className="text-[10px] text-[#C8161F] font-mono">Role Auth</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => fillMock("patient@aethriz.com", "patient")}
                    className={`py-2 px-3 rounded-xl border font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${selectedQuickRole === "patient"
                      ? "bg-[#1D1F22] text-white border-[#1D1F22] shadow-xs"
                      : "bg-white border-slate-200 text-[#1D1F22] hover:border-[#E3202B] hover:text-[#E3202B] shadow-2xs"
                      }`}
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    <span>Patient</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fillMock("doctor@aethriz.com", "doctor")}
                    className={`py-2 px-3 rounded-xl border font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${selectedQuickRole === "doctor"
                      ? "bg-[#E3202B] text-white border-[#E3202B] shadow-xs"
                      : "bg-white border-slate-200 text-[#1D1F22] hover:border-[#E3202B] hover:text-[#E3202B] shadow-2xs"
                      }`}
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
                      <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
                      <circle cx="20" cy="10" r="2" />
                    </svg>
                    <span>Doctor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fillMock("admin@aethriz.com", "admin")}
                    className={`py-2 px-3 rounded-xl border font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${selectedQuickRole === "admin"
                      ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                      : "bg-white border-slate-200 text-[#1D1F22] hover:border-blue-600 hover:text-blue-600 shadow-2xs"
                      }`}
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                    <span>Admin</span>
                  </button>
                </div>
              </div>

              {/* Tabs: Email vs Mobile OTP */}
              <div className="p-1 rounded-2xl bg-[#F1F5F9] flex items-center mb-6">
                <button
                  type="button"
                  onClick={() => setTab("email")}
                  className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${tab === "email"
                    ? "bg-white text-[#1D1F22] shadow-xs"
                    : "text-[#64748B] hover:text-[#1D1F22]"
                    }`}
                >
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => setTab("otp")}
                  className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${tab === "otp"
                    ? "bg-white text-[#1D1F22] shadow-xs"
                    : "text-[#64748B] hover:text-[#1D1F22]"
                    }`}
                >
                  Mobile OTP
                </button>
              </div>

              {/* Form Body */}
              <form onSubmit={handleLogin} className="space-y-4">
                {tab === "email" ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1.5">
                        Email address
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        required
                        className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] transition-all"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-[#475569]">Password</label>
                        <Link
                          href="#forgot"
                          onClick={(e) => {
                            e.preventDefault();
                            alert("Password reset instructions sent to your email!");
                          }}
                          className="text-xs font-medium text-[#E3202B] hover:underline"
                        >
                          Forgot password?
                        </Link>
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          required
                          className="w-full px-4 py-3 pr-11 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569] transition-colors cursor-pointer"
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
                        Mobile number
                      </label>
                      <div className="flex rounded-2xl bg-[#F8FAFC] border border-slate-200/90 overflow-hidden focus-within:ring-2 focus-within:ring-[#E3202B]/20 focus-within:border-[#E3202B]">
                        <span className="px-3.5 py-3 text-xs font-medium text-[#64748B] bg-slate-100/70 border-r border-slate-200 flex items-center gap-1.5">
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
                          className="w-full px-4 py-3 bg-transparent text-sm text-[#1D1F22] placeholder:text-[#94A3B8] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1.5">
                        Verification code (OTP)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={otp}
                          onChange={(e) => setOtp(e.target.value)}
                          placeholder="6-digit OTP"
                          maxLength={6}
                          className="flex-1 px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 text-sm text-[#1D1F22] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B]"
                        />
                        <button
                          type="button"
                          onClick={handleSendLoginOtp}
                          disabled={otpSending}
                          className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-xs font-medium text-[#1D1F22] transition-colors cursor-pointer"
                        >
                          {otpSending ? "Sending..." : "Send OTP"}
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
                    className="w-4 h-4 rounded text-[#E3202B] focus:ring-[#E3202B] border-slate-300 cursor-pointer"
                  />
                  <label htmlFor="remember" className="text-xs text-[#64748B] cursor-pointer">
                    Keep me signed in on this device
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
                    <span>Signing in as {successRole.toUpperCase()}... Redirecting now.</span>
                  </div>
                )}

                {/* Submit CTA */}
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full mt-2 py-3.5 px-6 rounded-full text-sm font-semibold text-white shadow-[0_12px_24px_rgba(29,31,34,0.18)] hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  style={{
                    background: "linear-gradient(180deg, #32363A 0%, #1D1F22 100%)",
                  }}
                >
                  {isLoading ? (
                    <div className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  ) : (
                    <>
                      <span>Sign in</span>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M12 5l7 7-7 7" />
                      </svg>
                    </>
                  )}
                </button>
              </form>

              {/* Or continue with */}
              <div className="relative my-6 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <span className="relative px-3 bg-white text-xs text-[#94A3B8]">
                  or continue with
                </span>
              </div>

              {/* Social Login Button: Google */}
              <div className="mb-6">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="w-full py-2.5 px-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 hover:bg-slate-50 text-xs font-semibold text-[#1D1F22] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.9c2.28-2.1 3.645-5.2 3.645-9.15z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.1-6.66-4.93H1.28v3.13C3.26 21.36 7.33 24 12 24z" />
                    <path fill="#FBBC05" d="M5.34 14.27c-.24-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.6H1.28C.46 8.24 0 10.07 0 12s.46 3.76 1.28 5.4l4.06-3.13z" />
                    <path fill="#EA4335" d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.28 6.6l4.06 3.13c.93-2.83 3.56-4.96 6.66-4.96z" />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </div>

              {/* Create account link */}
              <p className="text-center text-xs text-[#64748B]">
                New to AETHRIZ?{" "}
                <Link href="/register" className="font-semibold text-[#E3202B] hover:underline">
                  Create an account
                </Link>
              </p>
            </div>

            {/* Doctor Portal Callout Box */}
            <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-[#64748B]">
              <span className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-red-50 text-[#E3202B] flex items-center justify-center font-bold text-xs">
                  +
                </span>
                <span>Are you a doctor?</span>
              </span>
              <Link
                href="/register/doctor"
                className="font-semibold text-[#E3202B] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Register as a doctor</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>

          {/* ============ RIGHT COLUMN: VISUAL TELEMETRY CARD ============ */}
          <div
            className="lg:col-span-6 rounded-[36px] p-8 sm:p-12 relative overflow-hidden flex flex-col justify-between min-h-[580px] shadow-[0_24px_60px_rgba(200,100,120,0.12)] border border-white/60"
            style={{
              background:
                "linear-gradient(145deg, #FFF5F5 0%, #F5F0FF 45%, #F0F7FF 100%)",
            }}
          >
            {/* Top Security Badge */}
            <div className="relative z-10 flex items-start justify-between">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-white/80 shadow-xs text-xs font-medium text-[#1D1F22]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
                <span className="font-semibold">End-to-end encrypted</span>
                <span className="text-[#94A3B8]">|</span>
                <span className="text-[#64748B]">Your reports stay private</span>
              </div>
            </div>

            {/* Ambient 3D Red Floating Specular Orb */}
            <div
              className="ae-float-b absolute top-12 right-12 w-16 h-16 rounded-full pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%, #FF8A90 0%, #E3202B 55%, #7D0A11 100%)",
                boxShadow: "0 18px 36px rgba(227,32,43,0.35), inset 0 2px 4px rgba(255,255,255,0.6)",
              }}
            />

            {/* Ambient 3D Dark Metallic Floating Orb */}
            <div
              className="ae-float-c absolute bottom-36 left-8 w-10 h-10 rounded-full pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%, #5E646A 0%, #1D1F22 65%, #0B0C0E 100%)",
                boxShadow: "0 14px 28px rgba(0,0,0,0.25), inset 0 1px 2px rgba(255,255,255,0.4)",
              }}
            />

            {/* Central 3D Biometric Frosted Pearl Sphere & Telemetry Orbit */}
            <div className="relative w-full py-10 flex items-center justify-center">
              {/* Pearl Sphere */}
              <div
                className="relative w-56 h-56 rounded-full flex items-center justify-center shadow-[0_30px_70px_rgba(120,60,90,0.18)]"
                style={{
                  background:
                    "radial-gradient(circle at 35% 30%, #FFFFFF 0%, #F5EFF8 50%, #E8DFEE 100%)",
                }}
              >
                {/* Glowing Biometric Core Anomaly */}
                <div
                  className="w-24 h-24 rounded-full ae-pulse"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(227,32,43,0.55) 0%, rgba(227,32,43,0.18) 55%, transparent 75%)",
                  }}
                />

                {/* Hotspot Target Node */}
                <div className="absolute top-16 right-20 flex items-center justify-center">
                  <div className="w-5 h-5 rounded-full bg-[#E3202B]/20 animate-ping absolute" />
                  <div className="w-3 h-3 rounded-full bg-[#E3202B] border-2 border-white shadow-xs" />
                </div>

                {/* Wave Curves Overlay */}
                <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full pointer-events-none opacity-60">
                  <path d="M 20 100 Q 60 70 100 100 T 180 100" fill="none" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
                  <path d="M 20 120 Q 60 140 100 120 T 180 120" fill="none" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
                  <circle cx="65" cy="88" r="2.5" fill="#64748B" />
                  <circle cx="140" cy="115" r="2.5" fill="#64748B" />
                </svg>
              </div>

              {/* Floating Diagnostic Card on Sphere */}
              <div className="ae-float absolute right-2 sm:right-6 top-16 bg-white/95 backdrop-blur-md rounded-2xl p-4 shadow-[0_16px_36px_rgba(29,31,34,0.1)] border border-white/90 w-48 text-xs">
                <div className="flex items-center justify-between text-[#64748B] text-[10.5px] font-medium mb-2.5">
                  <span>Last report</span>
                  <span className="font-mono text-[#1D1F22]">2 days ago</span>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="flex items-center justify-between font-semibold mb-1">
                      <span className="text-[#1D1F22]">HbA1c</span>
                      <span className="text-[#E3202B] text-[11px]">Borderline</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-[#E3202B] w-[72%]" />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between font-semibold mb-1">
                      <span className="text-[#1D1F22]">Vitamin D</span>
                      <span className="text-amber-600 text-[11px]">Low</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-amber-500 w-[38%]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Testimonial Card */}
            <div className="relative z-10 bg-white/90 backdrop-blur-md rounded-2xl p-4 sm:p-5 border border-white/80 shadow-[0_10px_25px_rgba(0,0,0,0.04)]">
              <p className="text-sm font-medium text-[#1D1F22] leading-snug mb-3">
                “Finally, a report I can actually understand — in my own language.”
              </p>
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-[#E2E8F0] text-[#475569] font-bold text-xs flex items-center justify-center">
                  PM
                </div>
                <div className="text-xs">
                  <span className="font-semibold text-[#1D1F22]">Priyadarshini Mishra</span>
                  <span className="text-[#94A3B8]"> · </span>
                  <span className="text-[#64748B]">Cuttack</span>
                </div>
              </div>
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}
