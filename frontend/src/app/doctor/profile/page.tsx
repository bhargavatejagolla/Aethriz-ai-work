"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import DoctorSettingsEditor from "@/components/doctor/DoctorSettingsEditor";
import { getSession } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";

interface DoctorFullProfile {
  id: string;
  name: string;
  initials: string;
  specialtyTag: string;
  headline: string;
  qualifications: string;
  /** The range or number of years as the doctor gave it, e.g. "8-12 years". */
  experience: string;
  rating: number;
  reviewCount: number;
  hospitalName: string;
  languages: string[];
  modalities: string;
  nextAvailable: string;
  videoFee: number;
  clinicFee: number;
  clinicAddress: string;
  isAiMatch: boolean;
  bio: string;
  focusAreas: string[];
  medicalCollege: string;
  institute: string;
  registrationNumber: string;
  fellowship: string;
  profileImage?: string | null;
  reviews?: Array<{
    id: string;
    rating: number;
    feedback: string;
    patientLabel: string;
    createdAt: string;
  }>;
}

function DoctorProfileInner() {
  const searchParams = useSearchParams();
  const paramId = searchParams.get("id") || "";
  const [doctor, setDoctor] = useState<DoctorFullProfile | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [isDbProfile, setIsDbProfile] = useState(false);
  const [verificationBadge, setVerificationBadge] = useState<string>("Registration verified");

  const [consultFormat, setConsultFormat] = useState<"video" | "clinic">("video");
  const [isDoctorSession, setIsDoctorSession] = useState(false);
  const [isOwnDoctorProfile, setIsOwnDoctorProfile] = useState(false);

  useEffect(() => {
    let active = true;
    const session = getSession();
    void (async () => {
      await Promise.resolve();
      if (!active) return;
      if (session?.role === "doctor") {
        setIsDoctorSession(true);
        if (!paramId || paramId === session.id) {
          setIsOwnDoctorProfile(true);
          setIsLoadingProfile(false);
          return;
        }
      }

      const targetLookup = paramId || (session?.role === "doctor" ? session.id : "");
      if (!targetLookup) {
        setNotFound(true);
        setIsLoadingProfile(false);
        return;
      }

      try {
        const sb = getSupabaseClient();
        const token = sb ? (await sb.auth.getSession()).data?.session?.access_token : undefined;
        const res = await fetch(
          `/api/doctor/profile?id=${encodeURIComponent(targetLookup)}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
            cache: "no-store",
          }
        );
        const json = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !json.found || !json.doctor) {
          setNotFound(true);
          setDoctor(null);
          return;
        }
        setNotFound(false);

        const d = json.doctor;
        if (session?.role === "doctor" && (d.userId === session.id || d.id === session.id)) {
          setIsOwnDoctorProfile(true);
          setIsLoadingProfile(false);
          return;
        }
        const cleanName = String(d.name || "Clinician");
        const initials =
          cleanName
            .replace(/^Dr\.?\s*/i, "")
            .split(" ")
            .filter(Boolean)
            .map((w: string) => w[0])
            .join("")
            .toUpperCase()
            .slice(0, 2) || "DR";

        setDoctor({
          id: d.id,
          name: cleanName,
          initials,
          specialtyTag: d.specialization || "Specialist",
          headline: `${d.specialization || "Clinical Specialist"} · ${d.qualification || "Verified Clinician"}`,
          qualifications: `${d.qualification || "Qualification not listed"} · ${d.experienceLabel || `${d.experience || 0} years`}`,
          // A bare number or range still needs its unit.
          experience: String(d.experienceLabel || d.experience || 0).replace(/^([\d\s+–-]+)$/, "$1 years"),
          rating: typeof d.rating === "number" ? d.rating : 0,
          reviewCount: typeof d.reviewCount === "number" ? d.reviewCount : 0,
          reviews: Array.isArray(d.reviews) ? d.reviews : [],
          hospitalName: d.hospital || "AETHRIZ Clinical Network",
          languages: Array.isArray(d.languages) && d.languages.length > 0 ? d.languages : ["English"],
          modalities: "Video & in-clinic",
          nextAvailable: "Available via AETHRIZ",
          videoFee: Number(d.videoFee ?? 800),
          clinicFee: Number(d.clinicFee ?? 1000),
          clinicAddress: d.location || d.hospital || "Clinic Consultation",
          isAiMatch: true,
          bio:
            d.bio ||
            `${cleanName} practices ${d.specialization || "clinical medicine"} at ${d.hospital || "AETHRIZ Clinical Network"}.`,
          focusAreas: [
            d.specialization || "Clinical Care",
            d.qualification || "Medical Consultation",
            d.hospital || "AETHRIZ Telemedicine",
          ],
          medicalCollege: d.qualification || "Verified Medical Degree",
          institute: d.hospital || "AETHRIZ Clinical Partner",
          registrationNumber: `${d.registrationNo || "Pending"} · ${d.verificationStatus || "pending"}`,
          fellowship: d.documentName ? `Verified Credential (${d.documentName})` : "AETHRIZ Clinical Network",
          profileImage: typeof d.profileImage === "string" && d.profileImage ? d.profileImage : null,
        });
        setIsDbProfile(true);
        setVerificationBadge(
          d.verificationStatus === "verified"
            ? "Registration verified"
            : d.verificationStatus === "rejected"
            ? "Verification declined"
            : "Pending verification"
        );
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setIsLoadingProfile(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [paramId]);

  if (isOwnDoctorProfile) {
    return <DoctorSettingsEditor lookupId={paramId || undefined} />;
  }

  if (isLoadingProfile) {
    return (
      <div className="min-h-screen bg-[#F4F5F8] text-[#1D1F22] font-sans antialiased">
        <div className="ae-top-nav-glow" />
        {isDoctorSession ? <DoctorNavbar activeTab="dashboard" /> : <PatientNavbar activeTab="doctors" />}
        <main className="max-w-[1060px] mx-auto px-4 sm:px-6 pt-16 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-red-200 border-t-[#E3202B] animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#586577]">Loading clinician profile...</p>
        </main>
      </div>
    );
  }

  if (notFound || !doctor) {
    return (
      <div className="min-h-screen bg-[#F4F5F8] text-[#1D1F22] font-sans antialiased">
        <div className="ae-top-nav-glow" />
        {isDoctorSession ? <DoctorNavbar activeTab="dashboard" /> : <PatientNavbar activeTab="doctors" />}
        <main className="max-w-[720px] mx-auto px-4 sm:px-6 pt-16">
          <div className="bg-white rounded-[32px] p-8 sm:p-10 border border-slate-200/80 shadow-sm text-center space-y-3">
            <h1 className="text-2xl font-bold text-[#1D1F22]">Doctor Profile Not Found</h1>
            <p className="text-sm text-[#586577]">
              The requested clinician profile could not be found or has not been verified yet.
            </p>
            <div className="pt-2">
              <Link
                href={isDoctorSession ? "/doctor-portal" : "/doctors"}
                className="tap inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#E3202B] text-white text-xs font-bold hover:bg-[#c81922] transition-colors"
              >
                {isDoctorSession ? "Back to Doctor Portal →" : "Browse Verified Doctors →"}
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const activeFee = consultFormat === "video" ? doctor.videoFee : doctor.clinicFee;

  return (
    <div className="min-h-screen bg-[#F4F5F8] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-24 relative overflow-x-clip">
      {/* Signature Ambient Red Navbar Glow */}
      <div className="ae-top-nav-glow" />
      {/* Context-aware Navbar: Doctor portal for doctors, Patient navbar for patients/public */}
      {isDoctorSession ? (
        <DoctorNavbar activeTab="dashboard" />
      ) : (
        <PatientNavbar activeTab="doctors" />
      )}

      {/* ============ MAIN VIEWPORT CONTAINER ============ */}
      <main className="max-w-[1060px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-6">
        
        {/* ============ BREADCRUMB & BACK NAVIGATION ============ */}
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <Link
              href={isDoctorSession ? "/doctor-portal" : "/doctors"}
              className="tap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200/80 text-[#1D1F22] hover:bg-slate-50 transition-all font-semibold shadow-2xs"
            >
              <span>←</span>
              <span>{isDoctorSession ? "Back to Doctor Portal" : "Back to doctors"}</span>
            </Link>
            <span className="text-[#586577]">
              Doctors / <span className="text-[#475569] font-medium">{doctor.name}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[#586577]">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{isDbProfile ? verificationBadge : "Sample profile · for illustration"}</span>
          </div>
        </div>

        {/* ============ HERO DOCTOR CARD MATCHING EXACT MOCKUP ============ */}
        <div className="bg-white rounded-[32px] p-6 sm:p-8 border border-slate-200/80 shadow-[0_12px_36px_rgba(29,31,34,0.04)] relative overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          
          {/* Subtle Ambient Red Glow */}
          <div
            className="absolute -top-12 -left-12 w-48 h-48 rounded-full pointer-events-none"
            style={{
              background: "radial-gradient(circle, rgba(255,100,105,0.18) 0%, transparent 70%)",
              filter: "blur(28px)",
            }}
          />

          {/* Left: Avatar & Doctor Headline */}
          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-6">
            
            {/* Large 3D Avatar Squircle with Orbit & Badge */}
            <div className="relative flex-shrink-0 self-center sm:self-auto">
              {/* Soft Pink Outer Halo */}
              <div
                className="w-32 h-32 sm:w-36 sm:h-36 rounded-[28px] overflow-hidden flex items-center justify-center shadow-[0_12px_28px_rgba(227,32,43,0.12)] border border-[#F6C6CC]/80"
                style={{
                  background: "linear-gradient(135deg, #FFE8EB 0%, #FFD6DC 50%, #FFC9D1 100%)",
                }}
              >
                {doctor.profileImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={doctor.profileImage}
                    alt={doctor.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-4xl sm:text-5xl font-light text-[#1D1F22] tracking-tight">
                    {doctor.initials}
                  </span>
                )}
              </div>

              {/* Decorative Red Dot on Left Orbit */}
              <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#E3202B]" />

              {/* Registration Verified Bottom Pill */}
              <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#18191E] text-white text-[11px] font-semibold whitespace-nowrap shadow-md flex items-center gap-1.5 border border-white/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>{verificationBadge}</span>
              </div>
            </div>

            {/* Doctor Info */}
            <div className="space-y-2 mt-2 sm:mt-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1F22]"
                  style={{ fontFamily: "'Inter Tight', sans-serif" }}
                >
                  {doctor.name}
                </h1>
                {doctor.isAiMatch && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-[#C8161F] bg-[#FFF1F2] border border-red-200/90 shadow-2xs">
                    AI match for your profile
                  </span>
                )}
              </div>

              <p className="text-sm font-semibold text-[#C8161F]">
                {doctor.headline}
              </p>

              <p className="text-xs text-[#586577]">
                {doctor.qualifications} · <span className="text-amber-700 font-bold">★ {doctor.rating || "New"}</span> ({doctor.reviewCount} reviews)
              </p>

              {/* 3 Information Badges */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-[#475569]">
                <span className="px-3 py-1 rounded-full bg-[#F8FAFC] border border-slate-200/80 font-medium flex items-center gap-1.5">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <span>{doctor.experience} experience</span>
                </span>

                <span className="px-3 py-1 rounded-full bg-[#F8FAFC] border border-slate-200/80 font-medium flex items-center gap-1.5">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M3 21h18M9 8h1M9 12h1M9 16h1M14 8h1M14 12h1M14 16h1M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
                  </svg>
                  <span>{doctor.hospitalName}</span>
                </span>

                <span className="px-3 py-1 rounded-full bg-[#F8FAFC] border border-slate-200/80 font-medium flex items-center gap-1.5">
                  <span className="font-serif">文</span>
                  <span>{doctor.languages.join(", ")}</span>
                </span>
              </div>

              {/* Modality Pill */}
              <div className="pt-1">
                <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold text-[#C8161F] bg-[#FFF1F2] border border-red-200/70">
                  {doctor.modalities}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Next Available Quick Card */}
          <div className="relative z-10 w-full lg:w-64 bg-[#FAFAFA] rounded-2xl p-5 border border-slate-200/70 flex flex-col justify-between space-y-4 flex-shrink-0">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 uppercase tracking-wider font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>NEXT AVAILABLE</span>
              </div>
              <h4 className="text-lg font-bold text-[#1D1F22] mt-1">
                {doctor.nextAvailable}
              </h4>
            </div>

            <div className="space-y-2">
              <Link
                href={`/booking?doctor=${doctor.id}&type=${consultFormat}`}
                className="tap w-full py-3 px-4 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-semibold shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5"
              >
                <span>Book consultation</span>
                <span>→</span>
              </Link>

            </div>
          </div>
        </div>

        {/* ============ TWO-COLUMN DETAILS SECTION ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* ============ LEFT COLUMN: CLINICAL BIO & CREDENTIALS (7 COLS) ============ */}
          <div className="lg:col-span-7 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-6">
            
            {/* Header: About Doctor */}
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-red-50 text-[#C8161F] flex items-center justify-center">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                    <polyline points="10 9 9 9 8 9" />
                  </svg>
                </div>
                <h3 className="font-bold text-base text-[#1D1F22]">
                  About {doctor.name}
                </h3>
              </div>

              <span className="text-[11px] font-mono tracking-widest text-[#586577] uppercase font-bold">
                CLINICAL BIO
              </span>
            </div>

            {/* Bio Text */}
            <p className="text-xs sm:text-[13px] text-[#475569] leading-relaxed">
              {doctor.bio}
            </p>

            {/* Specialties & Focus Areas */}
            <div className="space-y-3 pt-2">
              <h4 className="text-[11px] font-mono uppercase tracking-widest text-[#586577] font-bold">
                SPECIALTIES & FOCUS AREAS
              </h4>

              <div className="flex flex-wrap items-center gap-2">
                {doctor.focusAreas.map((area) => (
                  <span
                    key={area}
                    className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-[#F8FAFC] border border-slate-200/80 text-[#1D1F22] flex items-center gap-1.5"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />
                    <span>{area}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Education & Registration */}
            <div className="space-y-3 pt-2">
              <h4 className="text-[11px] font-mono uppercase tracking-widest text-[#586577] font-bold">
                EDUCATION & REGISTRATION
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Qualification, as the doctor entered it */}
                <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80">
                  <h5 className="text-xs font-bold text-[#1D1F22]">Qualification</h5>
                  <p className="text-[11px] text-[#586577] mt-0.5 leading-snug">{doctor.medicalCollege}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-red-50 text-[#C8161F] flex items-center justify-center flex-shrink-0 mt-0.5">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-[#1D1F22]">State Medical Council</h5>
                    <p className="text-[11px] text-[#586577] mt-0.5 leading-snug">
                      {doctor.registrationNumber}
                    </p>
                  </div>
                </div>

              </div>
            </div>

            {/* Consented Patient Feedback & Reviews */}
            {doctor.reviews && doctor.reviews.length > 0 && (
              <div className="space-y-3 pt-2">
                <h4 className="text-[11px] font-mono uppercase tracking-widest text-[#586577] font-bold">
                  PATIENT FEEDBACK ({doctor.reviewCount})
                </h4>
                <div className="space-y-2.5">
                  {doctor.reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#1D1F22]">{rev.patientLabel}</span>
                        <span className="text-amber-700 font-bold">
                          {"★".repeat(Math.max(1, Math.min(5, rev.rating)))} ({rev.rating}/5)
                        </span>
                      </div>
                      {rev.feedback && (
                        <p className="text-xs text-[#475569] leading-relaxed">
                          &ldquo;{rev.feedback}&rdquo;
                        </p>
                      )}
                      {rev.createdAt && (
                        <p className="text-[11px] text-[#586577]">
                          {new Date(rev.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Privacy Callout */}
            <div className="p-3.5 rounded-2xl bg-[#FFF8F8] border border-red-100 flex items-center gap-3 text-xs text-[#586577]">
              <span className="text-[#E3202B] flex-shrink-0">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </span>
              <p className="leading-snug">
                Patient reviews are shown only with consent. Your visits stay private between you and your doctor.
              </p>
            </div>
          </div>

          {/* ============ RIGHT COLUMN: DIRECT BOOKING & CONSULTATION (5 COLS) ============ */}
          <div className="lg:col-span-5 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-5">
            
            {/* Header: Consultation & Direct Booking */}
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-red-50 text-[#C8161F] flex items-center justify-center">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
                <h3 className="font-bold text-base text-[#1D1F22]">Consultation</h3>
              </div>

              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono tracking-wider font-bold text-emerald-700 bg-emerald-50 border border-emerald-200">
                DIRECT BOOKING
              </span>
            </div>

            {/* Formats Selection */}
            <div className="space-y-2.5">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#586577] font-bold block">
                FORMAT
              </span>

              {/* Option 1: Video Consultation */}
              <div
                onClick={() => setConsultFormat("video")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                  e.preventDefault();
                  setConsultFormat("video");
                }}
                className={`p-3.5 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 ${
                  consultFormat === "video"
                    ? "bg-white border-2 border-[#E3202B] shadow-xs ring-2 ring-red-100"
                    : "bg-[#F8FAFC] border border-slate-200/80 hover:bg-white"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      consultFormat === "video" ? "bg-red-50 text-[#C8161F]" : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h5 className="text-xs font-bold text-[#1D1F22]">Video consultation</h5>
                      <span className="px-2 py-0.2 rounded-full text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200">
                        Recommended
                      </span>
                    </div>
                    <p className="text-[11px] text-[#586577] mt-0.5">
                      20–30 min · encrypted · ₹{doctor.videoFee}
                    </p>
                  </div>
                </div>

                {/* Radio Circle */}
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                    consultFormat === "video"
                      ? "border-[#E3202B]"
                      : "border-slate-300"
                  }`}
                >
                  {consultFormat === "video" && (
                    <div className="w-2.5 h-2.5 rounded-full bg-[#E3202B]" />
                  )}
                </div>
              </div>

              {/* Option 2: In-clinic Visit */}
              <div
                onClick={() => setConsultFormat("clinic")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                  e.preventDefault();
                  setConsultFormat("clinic");
                }}
                className={`p-3.5 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 ${
                  consultFormat === "clinic"
                    ? "bg-white border-2 border-[#E3202B] shadow-xs ring-2 ring-red-100"
                    : "bg-[#F8FAFC] border border-slate-200/80 hover:bg-white"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      consultFormat === "clinic" ? "bg-red-50 text-[#C8161F]" : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M3 21h18M9 8h1M9 12h1M9 16h1M14 8h1M14 12h1M14 16h1M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h5 className="text-xs font-bold text-[#1D1F22]">In-clinic visit</h5>
                    <p className="text-[11px] text-[#586577] mt-0.5 truncate">
                      30–45 min · {doctor.clinicAddress} · ₹{doctor.clinicFee}
                    </p>
                  </div>
                </div>

                {/* Radio Circle */}
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                    consultFormat === "clinic"
                      ? "border-[#E3202B]"
                      : "border-slate-300"
                  }`}
                >
                  {consultFormat === "clinic" && (
                    <div className="w-2.5 h-2.5 rounded-full bg-[#E3202B]" />
                  )}
                </div>
              </div>
            </div>

            {/* Before Your Visit Checklist */}
            <div className="space-y-2 pt-1 border-t border-slate-100">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#586577] font-bold block mb-2">
                BEFORE YOUR VISIT
              </span>

              <div className="flex items-center gap-2 text-xs text-[#475569]">
                <span className="text-emerald-700 font-bold">✓</span>
                <span>Your AETHRIZ health summary is shared automatically</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#475569]">
                <span className="text-emerald-700 font-bold">✓</span>
                <span>Upload reports, scans or prescriptions ahead of time</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#475569]">
                <span className="text-emerald-700 font-bold">✓</span>
                <span>Short intake questions in your language</span>
              </div>
            </div>

            {/* Price & Payment Summary */}
            <div className="pt-4 border-t border-slate-100 flex items-end justify-between">
              <div>
                <span className="text-xs font-bold text-[#1D1F22] block capitalize">
                  {consultFormat === "video" ? "Video consultation" : "In-clinic visit"}
                </span>
                <span className="text-[11px] text-[#586577] block mt-0.5">
                  No payment is collected on this website.
                </span>
              </div>

              <div className="text-right">
                <span className="text-3xl font-extrabold text-[#1D1F22]">
                  ₹{activeFee}
                </span>
              </div>
            </div>

            {/* Choose a slot CTA Button */}
            <Link
              href={`/booking?doctor=${doctor.id}&type=${consultFormat}`}
              className="tap w-full py-3.5 rounded-full bg-[#18191E] hover:bg-black text-white text-xs font-semibold shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>Choose a slot & book</span>
              <span>→</span>
            </Link>

            {/* Cancellation Note */}
            <p className="text-center text-[11px] text-[#586577]">
              Free cancellation up to 4 hours before
            </p>
          </div>

        </div>

        {/* ============ FOOTER DISCLAIMER ============ */}
        <p className="text-center text-xs text-[#586577] pt-4">
          Profiles are shown for booking. For emergencies, go to the nearest hospital or call 112.
        </p>

      </main>

    </div>
  );
}

export default function DoctorProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4F5F8] flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-red-200 border-t-[#E3202B] animate-spin" />
        </div>
      }
    >
      <DoctorProfileInner />
    </Suspense>
  );
}
