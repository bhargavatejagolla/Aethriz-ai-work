"use client";

import { isPersonName, PERSON_NAME_ERROR } from "@/lib/nameRule";
import { isAcceptablePassword } from "@/lib/passwordRule";
import React, { useState } from "react";
import HomeNavbar from "@/components/navigation/HomeNavbar";
import MobileOtpSection from "@/components/auth/MobileOtpSection";
import DoctorPendingConfirmation from "@/components/auth/DoctorPendingConfirmation";
import { saveSession, getAuthHeaders, type UserProfile } from "@/lib/auth";
import {
  formatToE164,
  saveDoctorDatabaseProfile,
  sendPhoneOtp,
  verifyPhoneOtp,
} from "@backend/lib/supabase";

const SPECIALTIES = [
  "Endocrinology & Metabolic Health",
  "Cardiology & Cardiovascular Medicine",
  "Internal Medicine & Diabetology",
  "Neurology & Cognitive Health",
  "Gastroenterology & Hepatology",
  "Pulmonology & Respiratory Care",
  "Nephrology & Renal Health",
  "Family Medicine & General Practice",
  "Nutrition & Dietetics",
  "Pediatrics",
  "Dermatology",
];

const AVAILABLE_LANGUAGES = [
  { id: "English", name: "English" },
  { id: "हिन्दी", name: "हिन्दी" },
  { id: "বাংলা", name: "বাংলা" },
  { id: "తెలుగు", name: "తెలుగు" },
  { id: "मराठी", name: "मराठी" },
  { id: "தமிழ்", name: "தமிழ்" },
  { id: "ગુજરાતી", name: "ગુજરાતી" },
  { id: "ಕನ್ನಡ", name: "ಕನ್ನಡ" },
  { id: "മലയാളം", name: "മലയാളം" },
  { id: "ଓଡ଼ିଆ", name: "ଓଡ଼ିଆ" },
  { id: "اردو", name: "اردو" },
];

const PHASES = [
  { id: "details", number: 1, label: "Details" },
  { id: "otp", number: 2, label: "Verify Number" },
  { id: "documents", number: 3, label: "Documents" },
] as const;

const INPUT_CLASS =
  "w-full px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-xs sm:text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-hidden focus:border-[#E3202B] focus:ring-2 focus:ring-red-100 transition-all shadow-2xs";

export default function DoctorJoinPage() {
  const [step, setStep] = useState<"details" | "otp" | "documents" | "submitted">("details");

  // Account & Identity fields
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Medical & Clinical Credentials
  const [specialty, setSpecialty] = useState(SPECIALTIES[0]);
  const [regNo, setRegNo] = useState("");
  const [qualification, setQualification] = useState("");
  const [hospital, setHospital] = useState("");
  const [experience, setExperience] = useState("");
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(["English", "हिन्दी"]);
  const [clinicalBio, setClinicalBio] = useState("");

  // Verified Auth + Documents
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [verifiedUserId, setVerifiedUserId] = useState("");
  const [verifiedPhone, setVerifiedPhone] = useState("");
  const [uploadedFile, setUploadedFile] = useState<{ name: string; size: string; file: File } | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);

  // Status
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggleLanguage = (id: string) => {
    setSelectedLanguages((prev) =>
      prev.includes(id) ? prev.filter((l) => l !== id) : [...prev, id]
    );
  };

  const setDocumentFile = (file?: File) => {
    if (!file) return;
    setErrorMsg("");
    setUploadedFile({
      name: file.name,
      size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      file,
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDocumentFile(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDocumentFile(e.dataTransfer.files?.[0]);
  };

  const doctorName = fullName.trim().startsWith("Dr.")
    ? fullName.trim()
    : `Dr. ${fullName.trim()}`;

  const isDetailsReady =
    Boolean(fullName.trim()) &&
    Boolean(email.trim()) &&
    isAcceptablePassword(password) &&
    Boolean(regNo.trim()) &&
    Boolean(qualification.trim()) &&
    Boolean(hospital.trim()) &&
    Boolean(experience) &&
    selectedLanguages.length > 0;

  const handleDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMessage("");

    if (!fullName.trim() || !email.trim()) {
      setErrorMsg("Please enter your full name and valid email address.");
      return;
    }
    if (!isPersonName(fullName)) {
      setErrorMsg(PERSON_NAME_ERROR);
      return;
    }
    if (!isAcceptablePassword(password)) {
      setErrorMsg("Create a portal password of 8+ characters with a number and a symbol.");
      return;
    }
    if (!regNo.trim() || !qualification.trim() || !hospital.trim() || !experience) {
      setErrorMsg("Please enter your NMC/State Council registration number, qualification, hospital, and experience.");
      return;
    }
    if (selectedLanguages.length === 0) {
      setErrorMsg("Please select at least one consultation language.");
      return;
    }

    setIsSubmitting(true);
    try {
      const checkRes = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
        }),
      });
      const checkData = await checkRes.json().catch(() => ({}));
      if (checkData?.exists) {
        setErrorMsg(
          checkData.message ||
            "An account with this email already exists. Please sign in instead."
        );
        setIsSubmitting(false);
        return;
      }

      setOtp("");
      setOtpSent(false);
      setStep("otp");
    } catch {
      setErrorMsg("Network error while checking your email. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMessage("");

    if (mobile.replace(/\D/g, "").length < 10) {
      setErrorMsg("Please enter a valid 10-digit mobile number.");
      return;
    }

    setIsSubmitting(true);
    try {
      const checkRes = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          phone: formatToE164(mobile),
        }),
      });
      const checkData = await checkRes.json().catch(() => ({}));
      if (checkData?.exists) {
        setErrorMsg(
          checkData.message ||
            "An account with this email or mobile number already exists. Please sign in instead."
        );
        setIsSubmitting(false);
        return;
      }

      const otpRes = await sendPhoneOtp(mobile, {
        name: doctorName,
        full_name: doctorName,
        email: email.trim().toLowerCase(),
        role: "doctor",
        specialty,
        medicalRegNo: regNo.trim(),
        hospital: hospital.trim(),
        qualification: qualification.trim(),
        experience,
        languages: selectedLanguages,
      });

      if (!otpRes.success) {
        setErrorMsg(otpRes.error || "Unable to send phone verification OTP.");
        setIsSubmitting(false);
        return;
      }

      if (otpRes.message) setStatusMessage(otpRes.message);
      setOtp("");
      setOtpSent(true);
    } catch {
      setErrorMsg("Network error while sending verification OTP. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMsg("");
    if (otp.trim().length < 6) {
      setErrorMsg("Please enter the 6-digit verification code sent to your mobile.");
      return;
    }

    setIsSubmitting(true);
    try {
      const e164Phone = formatToE164(mobile);
      const res = await verifyPhoneOtp(mobile, otp.trim(), {
        name: doctorName,
        full_name: doctorName,
        email: email.trim().toLowerCase(),
        phone: e164Phone,
        role: "doctor",
        specialty,
        medicalRegNo: regNo.trim(),
        hospital: hospital.trim(),
        qualification: qualification.trim(),
        experience,
        languages: selectedLanguages,
      });

      if (!res.success || !res.user?.id) {
        setErrorMsg(res.error || "Invalid or expired verification code.");
        setIsSubmitting(false);
        return;
      }

      setVerifiedUserId(res.user.id);
      setVerifiedPhone(res.formattedPhone || e164Phone);
      setStep("documents");
    } catch {
      setErrorMsg("Network error while verifying OTP. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!uploadedFile?.file) {
      setErrorMsg("Please upload your medical license / verification document (PDF, JPG, PNG, or WEBP).");
      return;
    }
    if (!isConfirmed) {
      setErrorMsg("Please confirm NMC authorization to proceed.");
      return;
    }
    if (!verifiedUserId) {
      setErrorMsg("Phone verification session expired. Please verify your OTP again.");
      setStep("otp");
      return;
    }

    setIsSubmitting(true);
    try {
      const e164Phone = verifiedPhone || formatToE164(mobile);
      const saveRes = await saveDoctorDatabaseProfile(verifiedUserId, {
        fullName: doctorName,
        email: email.trim().toLowerCase(),
        phone: e164Phone,
        password,
        medicalRegNo: regNo.trim(),
        specialty,
        hospital: hospital.trim(),
        experience,
        qualification: qualification.trim(),
        languages: selectedLanguages,
        bio: clinicalBio.trim(),
      });

      if (!saveRes.success) {
        setErrorMsg(
          saveRes.error ||
            "Unable to save your doctor account request in the database. Please try again."
        );
        setIsSubmitting(false);
        return;
      }

      const fd = new FormData();
      fd.append("file", uploadedFile.file);
      fd.append("userId", verifiedUserId);
      const uploadRes = await fetch("/api/doctors/upload-document", {
        method: "POST",
        headers: await getAuthHeaders(),
        body: fd,
      });
      const uploadJson = await uploadRes.json().catch(() => ({}));
      if (!uploadRes.ok || !uploadJson.success) {
        setErrorMsg(
          uploadJson.error ||
            "Profile saved, but uploading your verification document failed. Please retry."
        );
        setIsSubmitting(false);
        return;
      }

      const newDoctor: UserProfile = {
        id: verifiedUserId,
        name: doctorName,
        email: email.trim().toLowerCase(),
        phone: e164Phone,
        role: "doctor",
        specialty,
        medicalRegNo: regNo.trim(),
        hospital: hospital.trim(),
        experience,
        qualification: qualification.trim(),
        bio: clinicalBio.trim(),
        language: selectedLanguages.join(", "),
      };

      saveSession(newDoctor);
      setStep("submitted");
    } catch {
      setErrorMsg("Network error while submitting your application. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (step === "submitted") {
    return (
      <DoctorPendingConfirmation
        doctorName={doctorName}
        specialty={specialty}
        registrationNo={regNo}
        status="pending"
        mode="created"
      />
    );
  }

  const currentPhaseIndex = PHASES.findIndex((p) => p.id === step);
  const progressPercent = ((currentPhaseIndex + 1) / PHASES.length) * 100;

  return (
    <div className="min-h-screen bg-[#F4F5F8] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-24 relative overflow-x-clip">
      <style jsx>{`
        @keyframes phaseEnter {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .phase-enter {
          animation: phaseEnter 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      <div
        aria-hidden="true"
        className="hidden xl:block absolute top-[280px] left-6 w-28 h-28 rounded-full pointer-events-none"
        style={{
          background: "radial-gradient(circle at 35% 30%, #FFF5F5 0%, #FED7AA 30%, #FCA5A5 75%, #F87171 100%)",
          boxShadow: "0 20px 40px rgba(239, 68, 68, 0.18)",
          opacity: 0.85,
        }}
      />
      <div
        aria-hidden="true"
        className="hidden xl:block absolute top-[480px] right-8 w-24 h-24 rounded-full pointer-events-none"
        style={{
          background: "radial-gradient(circle at 32% 28%, #FF858B 0%, #E3202B 42%, #8E0C14 100%)",
          boxShadow: "0 22px 45px rgba(227, 32, 43, 0.28)",
          opacity: 0.9,
        }}
      />

      <HomeNavbar />

      <main className="max-w-[940px] mx-auto px-4 sm:px-6 pt-24 sm:pt-28 space-y-6">
        <div className="flex items-center justify-between text-xs font-semibold text-[#586577]">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] uppercase tracking-wider font-mono">AETHRIZ CLINICAL NETWORK</span>
          </div>
          <div className="hidden sm:flex items-center gap-4 text-[11px]">
            <span className="flex items-center gap-1 text-slate-600">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-600">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              NMC registration verified
            </span>
            <span className="flex items-center gap-1 text-slate-600">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-600">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              Encrypted documents
            </span>
          </div>
        </div>

        <div className="bg-white rounded-[32px] sm:rounded-[40px] p-6 sm:p-12 border border-slate-200/80 shadow-[0_20px_50px_rgba(29,31,34,0.06)] relative overflow-clip">
          <div
            aria-hidden="true"
            className="absolute -top-16 left-1/2 -translate-x-1/2 w-[540px] h-48 pointer-events-none"
            style={{
              background: "radial-gradient(ellipse, rgba(254, 205, 211, 0.45) 0%, rgba(255, 241, 242, 0.15) 50%, transparent 75%)",
              filter: "blur(20px)",
            }}
          />

          <div className="relative flex flex-col items-center text-center space-y-4">
            <div className="relative w-24 h-24 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border border-dashed border-red-200/90 animate-spin" style={{ animationDuration: "25s" }} />
              <div className="absolute top-1 left-2 w-2 h-2 rounded-full bg-emerald-500 shadow-xs" />
              <div className="absolute bottom-2 right-1 w-2 h-2 rounded-full bg-[#E3202B] shadow-xs" />
              <div
                className="relative w-14 h-14 rounded-full flex items-center justify-center text-white shadow-[0_8px_20px_rgba(227,32,43,0.35)]"
                style={{
                  background: "radial-gradient(circle at 32% 28%, #FF6B72 0%, #E3202B 50%, #8E0C14 100%)",
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4.5 3v5a4.5 4.5 0 0 0 9 0V3" />
                  <path d="M9 12.5v3.5a4 4 0 0 0 8 0V11" />
                  <circle cx="17" cy="10" r="2" fill="currentColor" />
                </svg>
              </div>
            </div>

            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-[#C8161F] border border-rose-200/70 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B] animate-ping" />
                <span>Applications open · Cohort 2027</span>
              </span>
            </div>

            <div className="max-w-xl mx-auto space-y-2">
              <h1
                className="text-3xl sm:text-4xl lg:text-[40px] font-semibold text-[#1D1F22] tracking-tight"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                Join the AETHRIZ medical team.
              </h1>
              <p className="text-xs sm:text-sm text-[#586577] leading-relaxed max-w-lg mx-auto">
                Submit your medical credentials and verify your phone number to request an AETHRIZ Doctor Portal account.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 my-8">
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 text-center space-y-1">
              <div className="w-7 h-7 mx-auto rounded-full bg-rose-50 text-[#C8161F] flex items-center justify-center">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2l2.5 6.5L21 11l-5 4.5L17.5 22 12 18.5 6.5 22 8 15.5 3 11l6.5-2.5z" />
                </svg>
              </div>
              <h3 className="text-xs font-bold text-[#1D1F22]">AI clinical copilot</h3>
              <p className="text-[11px] text-[#586577]">Reports pre-read and summarised</p>
            </div>

            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 text-center space-y-1">
              <div className="w-7 h-7 mx-auto rounded-full bg-rose-50 text-[#C8161F] flex items-center justify-center">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
              </div>
              <h3 className="text-xs font-bold text-[#1D1F22]">Publish &amp; teach</h3>
              <p className="text-[11px] text-[#586577]">Write for patients in their language</p>
            </div>

            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 text-center space-y-1">
              <div className="w-7 h-7 mx-auto rounded-full bg-rose-50 text-[#C8161F] flex items-center justify-center">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </div>
              <h3 className="text-xs font-bold text-[#1D1F22]">Smart triage</h3>
              <p className="text-[11px] text-[#586577]">The right patients, at the right time</p>
            </div>
          </div>

          {/* Minimal 3-Phase Progress Header */}
          <div className="mb-7 space-y-3">
            <div className="flex items-center justify-between gap-2">
              {PHASES.map((phase, idx) => {
                const isCompleted = idx < currentPhaseIndex;
                const isActive = idx === currentPhaseIndex;
                return (
                  <div key={phase.id} className="flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center transition-all duration-300 ${
                        isCompleted
                          ? "bg-emerald-600 text-white"
                          : isActive
                          ? "bg-[#1D1F22] text-white shadow-xs scale-105"
                          : "bg-slate-100 text-[#586577]"
                      }`}
                    >
                      {isCompleted ? (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      ) : (
                        phase.number
                      )}
                    </span>
                    <span
                      className={`text-xs max-[319px]:text-[11px] max-[319px]:leading-tight transition-colors duration-300 ${
                        isActive ? "" : "max-[319px]:sr-only"
                      } ${
                        isActive
                          ? "font-semibold text-[#1D1F22]"
                          : isCompleted
                          ? "font-medium text-emerald-700"
                          : "font-medium text-[#586577]"
                      }`}
                    >
                      {phase.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="h-1 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1D1F22] transition-all duration-500 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Phase 1: Details Form */}
          {step === "details" && (
            <form key="phase-details" onSubmit={handleDetailsSubmit} className="space-y-5 phase-enter">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="doctor-join-full-name" className="block text-xs font-semibold text-[#1D1F22]">Full name</label>
                  <input id="doctor-join-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Firstname Lastname"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="doctor-join-professional-email" className="block text-xs font-semibold text-[#1D1F22]">
                    Professional email
                  </label>
                  <input id="doctor-join-professional-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@hospital.in"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="doctor-join-portal-password" className="block text-xs font-semibold text-[#1D1F22]">
                    Portal password (8+ characters, a number and a symbol)
                  </label>
                  <div className="relative">
                    <input id="doctor-join-portal-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className={`${INPUT_CLASS} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="doctor-join-primary-specialty" className="block text-xs font-semibold text-[#1D1F22]">
                    Primary specialty
                  </label>
                  <select id="doctor-join-primary-specialty"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className={`${INPUT_CLASS} cursor-pointer`}
                  >
                    {SPECIALTIES.map((spec) => (
                      <option key={spec} value={spec}>
                        {spec}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="doctor-join-highest-qualification" className="block text-xs font-semibold text-[#1D1F22]">
                    Highest qualification
                  </label>
                  <input id="doctor-join-highest-qualification"
                    type="text"
                    required
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    placeholder="e.g. MBBS, MD, DNB"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="doctor-join-hospital-clinic-affiliat" className="block text-xs font-semibold text-[#1D1F22]">
                    Hospital / Clinic affiliation
                  </label>
                  <input id="doctor-join-hospital-clinic-affiliat"
                    type="text"
                    required
                    value={hospital}
                    onChange={(e) => setHospital(e.target.value)}
                    placeholder="Hospital or clinic name"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="doctor-join-clinical-experience" className="block text-xs font-semibold text-[#1D1F22]">
                    Clinical experience
                  </label>
                  <select id="doctor-join-clinical-experience"
                    required
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    className={`${INPUT_CLASS} cursor-pointer`}
                  >
                    <option value="">Select experience</option>
                    <option value="1-3 years">1–3 years (Resident / Fellow)</option>
                    <option value="4-7 years">4–7 years (Specialist)</option>
                    <option value="8-12 years">8–12 years (Senior Consultant)</option>
                    <option value="12+ years">12+ years (Chief / Veteran)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-[#1D1F22]">
                      NMC / State council reg. no.
                    </label>
                    {regNo.trim().length >= 5 && (
                      <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Verified format
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    aria-label="Registration number"
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    placeholder="e.g. KMC-12345"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#1D1F22]">
                  Languages you consult in
                </label>
                <div className="flex flex-wrap gap-2">
                  {AVAILABLE_LANGUAGES.map((lang) => {
                    const isSelected = selectedLanguages.includes(lang.id);
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => toggleLanguage(lang.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                          isSelected
                            ? "bg-[#1D1F22] text-white shadow-2xs font-semibold"
                            : "bg-white hover:bg-slate-100 text-[#475569] border border-slate-200/80"
                        }`}
                      >
                        {lang.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={!isDetailsReady || isSubmitting}
                className={`w-full py-3.5 px-6 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-xs ${
                  isDetailsReady
                    ? "bg-[#E3202B] hover:bg-[#c91822] text-white shadow-[0_8px_20px_rgba(227,32,43,0.25)] active:scale-98"
                    : "bg-[#E2E8F0] text-[#586577] cursor-not-allowed"
                }`}
              >
                {isSubmitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Checking Account...</span>
                  </span>
                ) : (
                  "Continue to Verify Number →"
                )}
              </button>
            </form>
          )}

          {/* Phase 2: Verify Phone Number */}
          {step === "otp" && (
            <div key={otpSent ? "phase-otp-code" : "phase-otp-phone"} className="space-y-4 phase-enter">
              {!otpSent ? (
                <form onSubmit={handleSendOtp} className="space-y-5">
                  <div>
                    <span className="text-xs font-mono font-bold tracking-[0.2em] text-[#C8161F] uppercase">
                      Step 2 of 3 · SMS Verification
                    </span>
                    <h2
                      className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1D1F22] mt-1 mb-1.5"
                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                    >
                      Verify your mobile number.
                    </h2>
                    <p className="text-sm text-[#586577]">
                      Enter your 10-digit mobile number to receive a 6-digit SMS verification code.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#1D1F22]">
                      Mobile number (SMS OTP)
                    </label>
                    <div className="flex rounded-2xl bg-white border border-slate-200 overflow-hidden focus-within:border-[#E3202B] focus-within:ring-2 focus-within:ring-red-100 shadow-2xs transition-all">
                      <span className="px-3.5 py-3 text-xs font-medium text-[#586577] bg-slate-50 border-r border-slate-200 flex items-center font-mono">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        aria-label="Mobile number"
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="10-digit mobile number"
                        maxLength={10}
                        className="w-full px-4 py-3 bg-transparent text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium">
                      {errorMsg}
                    </div>
                  )}

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg("");
                        setStep("details");
                      }}
                      disabled={isSubmitting}
                      className="px-5 py-3.5 rounded-full text-xs sm:text-sm font-semibold text-[#1D1F22] border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      ← Edit Details
                    </button>
                    <button
                      type="submit"
                      disabled={mobile.replace(/\D/g, "").length < 10 || isSubmitting}
                      className={`flex-1 py-3.5 px-6 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-xs ${
                        mobile.replace(/\D/g, "").length >= 10
                          ? "bg-[#E3202B] hover:bg-[#c91822] text-white shadow-[0_8px_20px_rgba(227,32,43,0.25)] active:scale-98"
                          : "bg-[#E2E8F0] text-[#586577] cursor-not-allowed"
                      }`}
                    >
                      {isSubmitting ? (
                        <span className="flex items-center justify-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                          <span>Sending OTP...</span>
                        </span>
                      ) : (
                        "Send Verification OTP →"
                      )}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <MobileOtpSection
                    mobile={mobile}
                    otp={otp}
                    setOtp={setOtp}
                    onVerify={handleVerifyOtp}
                    onBack={() => {
                      setErrorMsg("");
                      setOtpSent(false);
                    }}
                    onEditMobile={() => {
                      setErrorMsg("");
                      setOtp("");
                      setOtpSent(false);
                    }}
                    isLoading={isSubmitting}
                    submitLabel="Verify Number & Continue →"
                    stepNumber={2}
                    totalSteps={3}
                    statusMessage={statusMessage}
                    onResendOtp={async () => {
                      const res = await sendPhoneOtp(mobile, {
                        name: doctorName,
                        full_name: doctorName,
                        email: email.trim().toLowerCase(),
                        role: "doctor",
                        specialty,
                        medicalRegNo: regNo.trim(),
                        hospital: hospital.trim(),
                        qualification: qualification.trim(),
                        experience,
                        languages: selectedLanguages,
                      });
                      if (res.message) setStatusMessage(res.message);
                      if (!res.success && res.error) setErrorMsg(res.error);
                    }}
                  />

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium">
                      {errorMsg}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Phase 3: Document Submission */}
          {step === "documents" && (
            <form key="phase-documents" onSubmit={handleFinalSubmit} className="space-y-5 phase-enter">
              <div>
                <span className="text-xs font-mono font-bold tracking-[0.2em] text-[#C8161F] uppercase">
                  Step 3 of 3 · Document Submission
                </span>
                <h2
                  className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1D1F22] mt-1 mb-1.5"
                  style={{ fontFamily: "'Inter Tight', sans-serif" }}
                >
                  Submit your medical license.
                </h2>
                <p className="text-sm text-[#586577]">
                  Upload your NMC registration certificate or medical degree for admin review.
                </p>
              </div>

              <div className="px-4 py-3 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-800 flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Phone number verified
                </span>
                <span className="font-mono text-emerald-700">{verifiedPhone}</span>
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                className="border-2 border-dashed border-red-200/90 hover:border-red-400 rounded-3xl p-8 text-center transition-all bg-rose-50/20"
              >
                <input
                  type="file"
                  id="cv-upload"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />

                {uploadedFile ? (
                  <div className="flex items-center justify-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                    <div className="text-left">
                      <p className="text-xs font-bold text-[#1D1F22]">{uploadedFile.name}</p>
                      <p className="text-[11px] text-[#586577]">{uploadedFile.size} · Ready</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUploadedFile(null)}
                      className="ml-3 text-xs text-red-500 hover:underline font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label htmlFor="cv-upload" className="cursor-pointer block space-y-2">
                    <div className="w-10 h-10 rounded-full bg-rose-100 text-[#C8161F] mx-auto flex items-center justify-center">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-[#1D1F22]">
                        Upload your NMC registration certificate &amp; degree
                      </p>
                      <p className="text-xs text-[#586577] mt-0.5">
                        Drag and drop, or <span className="text-[#E3202B] underline font-semibold">browse files</span>
                      </p>
                    </div>
                  </label>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="doctor-join-clinical-background" className="block text-xs font-semibold text-[#1D1F22]">
                  Clinical background <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea id="doctor-join-clinical-background"
                  rows={3}
                  value={clinicalBio}
                  onChange={(e) => setClinicalBio(e.target.value)}
                  placeholder="Training, hospital affiliations, areas of interest..."
                  className={`${INPUT_CLASS} resize-y`}
                />
              </div>

              <div className="flex items-start gap-2.5 pt-1">
                <input
                  type="checkbox"
                  id="consent-check"
                  checked={isConfirmed}
                  onChange={(e) => setIsConfirmed(e.target.checked)}
                  className="mt-0.5 rounded text-[#E3202B] focus:ring-red-400 cursor-pointer"
                />
                <label htmlFor="consent-check" className="text-xs text-[#586577] leading-relaxed cursor-pointer select-none">
                  I confirm my medical registration is active and authorise AETHRIZ to verify it with the National Medical Commission and my State Medical Council.
                </label>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600 font-medium">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg("");
                    setStep("details");
                  }}
                  disabled={isSubmitting}
                  className="px-5 py-3.5 rounded-full text-xs sm:text-sm font-semibold text-[#1D1F22] border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Edit Details
                </button>
                <button
                  type="submit"
                  disabled={!uploadedFile || !isConfirmed || isSubmitting}
                  className={`flex-1 py-3.5 px-6 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-xs ${
                    uploadedFile && isConfirmed
                      ? "bg-[#E3202B] hover:bg-[#c91822] text-white shadow-[0_8px_20px_rgba(227,32,43,0.25)] active:scale-98"
                      : "bg-[#E2E8F0] text-[#586577] cursor-not-allowed"
                  }`}
                >
                  {isSubmitting ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      <span>Submitting Application...</span>
                    </span>
                  ) : (
                    "Submit Doctor Application →"
                  )}
                </button>
              </div>

              <p className="text-[11px] text-[#586577] text-center">
                Your request is sent to the AETHRIZ team for review. Submitting does not create a public profile until approved.
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
