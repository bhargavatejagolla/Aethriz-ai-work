"use client";

import LoadError from "@/components/common/LoadError";
import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { concernsFor, matchesFilter, specialtyArea } from "@/lib/specialtyArea";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import { fetchDoctors, DoctorRecord } from "@backend/lib/data";
import { getSession, getAuthHeaders } from "@/lib/auth";
import { getLatestHealthReport } from "@/lib/patientStore";
import { getStoredPersonalSuggestion } from "@/lib/personalSuggestion";
import { useI18n } from "@/lib/i18n/I18nProvider";

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  experienceYears: number;
  rating: number;
  reviewCount: number;
  initials: string;
  avatarBg: string;
  avatarTextColor: string;
  isAiMatch?: boolean;
  languages: string[];
  nextAvailable: string;
  hasVideo: boolean;
  hasClinic: boolean;
  consultFee: number;
  location: string;
  bio: string;
}


/** Phones get one row to swipe; wider screens wrap. */
const CHIP_ROW = "-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0";

export default function FindDoctorsPage() {
  const { t, tv, preference, simple } = useI18n();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>("All");
  const [selectedMode, setSelectedMode] = useState<"All" | "Video" | "In-clinic">("All");
  const [loadFailed, setLoadFailed] = useState(false);
  const [useAi, setUseAi] = useState(false);
  const [sortBy, setSortBy] = useState<"rating" | "fee">("rating");
  const [doctorsList, setDoctorsList] = useState<Doctor[]>([]);
  const [bookedDoctorIds, setBookedDoctorIds] = useState<Set<string>>(new Set());
  const [aiRecommendation, setAiRecommendation] = useState<{
    specialty: Doctor["specialty"];
    /** Written by the AI, in the language asked for. Null when the suggestion comes from simple rules. */
    reason: string | null;
    loading: boolean;
  }>({ specialty: "General Physician", reason: null, loading: true });

  useEffect(() => {
    let active = true;
    const loadRecommendation = async () => {
      const localReport = getLatestHealthReport();
      const personalNote = getStoredPersonalSuggestion();
      let mergedReport: Record<string, unknown> = {
        ...(localReport ? { ...localReport } : {}),
        ...(personalNote ? { personalSuggestion: personalNote } : {}),
      };

      try {
        const s = getSession();
        if (s?.id) {
          const headers = await getAuthHeaders();
          if (headers.Authorization) {
            const pRes = await fetch(`/api/patient/data?userId=${encodeURIComponent(s.id)}`, { headers });
            const pJson = await pRes.json().catch(() => ({}));
            const health = pJson?.health;
            if (health) {
              const bpMatch = String(health.bp || "").match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
              mergedReport = {
                ...mergedReport,
                ...(bpMatch ? { systolicBp: Number(bpMatch[1]), diastolicBp: Number(bpMatch[2]) } : {}),
                ...(health.bmi ? { bmi: health.bmi } : {}),
                ...(health.sleepHours ? { sleepHours: health.sleepHours } : {}),
                ...(health.bloodSugar ? { bloodSugar: health.bloodSugar } : {}),
                ...(health.medicalHistory ? { medicalHistory: health.medicalHistory } : {}),
              };
            }
          }
        }
      } catch {
        // non-blocking
      }

      try {
        const res = await fetch("/api/ai-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "patient_doctor_match", report: mergedReport, language: preference, simple, useAi }),
        });
        const json = await res.json().catch(() => ({}));
        if (!active) return;
        const spec = (["Endocrinology", "Cardiology", "Nutrition", "Thyroid", "General Physician"].includes(
          json?.recommendedSpecialty
        )
          ? json.recommendedSpecialty
          : "General Physician") as Doctor["specialty"];
        const reason =
          json?.source === "ai" && typeof json.reason === "string" && json.reason.trim() ? json.reason.trim() : null;
        setAiRecommendation({ specialty: spec, reason, loading: false });
      } catch {
        if (!active) return;
        setAiRecommendation({ specialty: "General Physician", reason: null, loading: false });
      }
    };

    void loadRecommendation();
    return () => {
      active = false;
    };
  }, [preference, simple, useAi]);

  useEffect(() => {
    fetchDoctors()
      .then((liveDocs: DoctorRecord[]) => {
        if (liveDocs && liveDocs.length > 0) {
          const mapped: Doctor[] = liveDocs.map((d) => {
            const initials =
              d.name
                .replace(/^Dr\.?\s*/i, "")
                .split(" ")
                .filter(Boolean)
                .map((w) => w[0])
                .join("")
                .toUpperCase()
                .slice(0, 2) || "DR";
            return {
              id: d.id,
              name: d.name,
              specialty: d.specialty || "General Physician",
              experienceYears: d.experience || 0,
              rating: d.rating || 0,
              reviewCount: d.reviewCount || 0,
              initials,
              avatarBg: "bg-[#FCECEE]",
              avatarTextColor: "text-[#C8161F]",
              isAiMatch: true,
              languages: d.languages?.length ? d.languages : ["English"],
              nextAvailable: "",
              hasVideo: d.hasVideo ?? true,
              hasClinic: d.hasClinic ?? true,
              consultFee: d.consultFee ?? 800,
              location: d.location || "Bengaluru",
              bio: d.bio || "Verified AETHRIZ specialist.",
            };
          });
          setDoctorsList(mapped);
        } else {
          setDoctorsList([]);
        }
      })
      .catch(() => setLoadFailed(true));

    const uid = getSession()?.id;
    if (uid) {
      void (async () => {
        try {
          const headers = await getAuthHeaders();
          if (!headers.Authorization) return;
          const r = await fetch(`/api/appointments?patientId=${encodeURIComponent(uid)}`, {
            headers,
            cache: "no-store",
          });
          const json = await r.json().catch(() => null);
          if (json?.success && Array.isArray(json.appointments)) {
            const ids = new Set<string>(
              json.appointments
                .filter((a: { status?: string }) => a.status !== "cancelled")
                .map((a: { doctorId?: string }) => a.doctorId)
                .filter(Boolean)
            );
            setBookedDoctorIds(ids);
          }
        } catch {
          // ignore
        }
      })();
    }
  }, []);

  // Filtering doctors based on search, specialty, and consultation mode
  const filteredDoctors = useMemo(() => {
    return doctorsList.filter((doc) => {
      // Specialty filter
      if (!matchesFilter(doc.specialty, selectedSpecialty)) {
        return false;
      }

      // Mode filter
      if (selectedMode === "Video" && !doc.hasVideo) {
        return false;
      }
      if (selectedMode === "In-clinic" && !doc.hasClinic) {
        return false;
      }

      // Search query (name, specialty, condition, language, location)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = doc.name.toLowerCase().includes(q);
        const matchesSpecialty = [doc.specialty, ...concernsFor([doc.specialty])]
          .some((word) => `${word} ${tv(word)}`.toLowerCase().includes(q));
        const matchesLanguages = doc.languages.some((l) => l.toLowerCase().includes(q));
        const matchesLocation = doc.location.toLowerCase().includes(q);
        const matchesBio = doc.bio.toLowerCase().includes(q);

        // Common condition aliases
        const isSugar = q.includes("sugar") || q.includes("glucose") || q.includes("diabetes") || q.includes("hba1c");
        if (isSugar && ["Endocrinology", "Nutrition"].includes(specialtyArea(doc.specialty))) {
          return true;
        }
        const isHeart = q.includes("heart") || q.includes("bp") || q.includes("cholesterol") || q.includes("cardio");
        if (isHeart && specialtyArea(doc.specialty) === "Cardiology") {
          return true;
        }
        const isThyroid = q.includes("thyroid") || q.includes("tsh") || q.includes("goitre");
        if (isThyroid && ["Thyroid", "Endocrinology"].includes(specialtyArea(doc.specialty))) {
          return true;
        }

        return matchesName || matchesSpecialty || matchesLanguages || matchesLocation || matchesBio;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === "rating") return b.rating - a.rating;
      return a.consultFee - b.consultFee;
    });
  }, [doctorsList, searchQuery, selectedSpecialty, selectedMode, sortBy, tv]);

  const concerns = concernsFor(doctorsList.map((d) => d.specialty));

  const chip = (value: string) => {
    const isActive = selectedSpecialty === value;
    return (
      <button
        key={value}
        type="button"
        aria-pressed={isActive}
        onClick={() => setSelectedSpecialty(value)}
        className={`h-10 flex-shrink-0 whitespace-nowrap px-4 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer ${
          isActive
            ? "bg-[#18191E] border-[#18191E] text-white"
            : "bg-white border-slate-200 text-[#475569] hover:bg-slate-100"
        }`}
      >
        {tv(value)}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F5F8] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-24 relative overflow-x-clip">
      {/* Signature Ambient Red Navbar Glow */}
      <div className="ae-top-nav-glow" />
      {/* ============ STANDARD PATIENT NAVBAR ============ */}
      <PatientNavbar activeTab="doctors" />

      {/* ============ MAIN VIEWPORT CONTAINER ============ */}
      <main className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        
        {loadFailed && <LoadError />}

        {/* ============ BREADCRUMB & HEADER WITH MODE TOGGLE ============ */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#586577]">{t("doc.crumb")}</p>
            <h1
              className="text-4xl sm:text-5xl font-light tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              {t("doc.title")}
            </h1>
          </div>

          {/* Mode Switcher Pill: All | Video | In-clinic */}
          <div className="grid w-full grid-cols-3 items-center bg-[#E5E7EB]/70 p-1 rounded-full text-[13px] font-medium shadow-inner md:flex md:w-auto [&>button]:min-h-9">
            <button
              type="button"
              onClick={() => setSelectedMode("All")}
              className={`min-w-11 px-2.5 sm:px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                selectedMode === "All"
                  ? "bg-white text-[#1D1F22] font-semibold shadow-xs"
                  : "text-[#586577] hover:text-[#1D1F22]"
              }`}
            >
              {t("opt.all")}
            </button>
            <button
              type="button"
              onClick={() => setSelectedMode("Video")}
              className={`min-w-11 px-2.5 sm:px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                selectedMode === "Video"
                  ? "bg-white text-[#1D1F22] font-semibold shadow-xs"
                  : "text-[#586577] hover:text-[#1D1F22]"
              }`}
            >
              {t("opt.video")}
            </button>
            <button
              type="button"
              onClick={() => setSelectedMode("In-clinic")}
              className={`min-w-11 px-2.5 sm:px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                selectedMode === "In-clinic"
                  ? "bg-white text-[#1D1F22] font-semibold shadow-xs"
                  : "text-[#586577] hover:text-[#1D1F22]"
              }`}
            >
              {t("opt.in_clinic")}
            </button>
          </div>
        </div>

        {/* ============ SEARCH BAR & LOCATION PILL ============ */}
        <div className="relative flex items-center bg-white rounded-full p-2 pl-5 border border-slate-200/80 shadow-[0_4px_20px_rgba(29,31,34,0.03)] focus-within:border-slate-400 focus-within:shadow-[0_6px_24px_rgba(29,31,34,0.06)] transition-all">
          <svg
            className="w-5 h-5 text-[#586577] flex-shrink-0 mr-3"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>

          <input
            type="text"
            aria-label="Search doctors"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("doc.search")}
            className="w-full min-w-0 truncate bg-transparent text-sm sm:text-base text-[#1D1F22] placeholder:text-[#586577] focus:outline-none pr-2"
          />

          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="p-1 mr-2 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
              title={t("doc.clear")}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          )}

        </div>

        {/* ============ SPECIALTY & HEALTH CONCERN FILTERS ============ */}
        <div className="space-y-3">
          <div className={CHIP_ROW}>
            {["All", ...new Set(doctorsList.map((d) => specialtyArea(d.specialty)))].map(chip)}
          </div>
          {concerns.length > 0 && (
            <div role="group" aria-labelledby="doctor-concerns" className="space-y-2">
              <p id="doctor-concerns" className="text-xs font-medium text-[#586577]">{t("doc.concern")}</p>
              <div className={CHIP_ROW}>{concerns.map(chip)}</div>
            </div>
          )}
        </div>

        {/* ============ AI CLINICAL RECOMMENDATION OBSIDIAN CARD ============ */}
        <div
          className="relative rounded-[28px] p-6 sm:p-7 overflow-hidden text-white border border-white/10 shadow-[0_20px_45px_rgba(20,22,25,0.18)]"
          style={{
            background: "linear-gradient(135deg, #18191E 0%, #1A1215 50%, #201116 100%)",
          }}
        >
          {/* Subtle Ambient Red Glow Background */}
          <div
            className="absolute top-1/2 left-10 -translate-y-1/2 w-48 h-48 rounded-full pointer-events-none"
            style={{
              background: "radial-gradient(circle, rgba(227,32,43,0.35) 0%, transparent 70%)",
              filter: "blur(32px)",
            }}
          />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              {/* Glowing Red Pearl Reticle Graphic */}
              <div className="relative w-16 h-16 rounded-full flex items-center justify-center flex-shrink-0 shadow-[0_0_30px_rgba(227,32,43,0.45)]">
                {/* Outer Ring */}
                <div className="absolute inset-0 rounded-full border border-red-500/30" />
                {/* Glowing Core Sphere */}
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center"
                  style={{
                    background: "radial-gradient(circle at 35% 35%, #FF6B72 0%, #E3202B 60%, #99000A 100%)",
                    boxShadow: "inset 0 -2px 6px rgba(0,0,0,0.4), 0 0 16px rgba(227,32,43,0.6)",
                  }}
                >
                  {/* Four-pointed sparkle star */}
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="white" className="text-white drop-shadow-xs">
                    <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
                  </svg>
                </div>
              </div>

              {/* Text Message */}
              <div className="space-y-1 max-w-xl">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FF858B]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B] ae-pulse-glow" />
                  <span>
                    {aiRecommendation.loading
                      ? t("doc.matching")
                      : t("doc.suggest", { specialty: tv(aiRecommendation.specialty) })}
                  </span>
                </div>
                <h3 className="text-lg sm:text-[19px] font-medium text-white tracking-tight leading-snug">
                  {!aiRecommendation.loading &&
                    (aiRecommendation.reason ? (
                      <span lang={preference}>{aiRecommendation.reason}</span>
                    ) : (
                      t("doc.suggest_reason", { specialty: tv(aiRecommendation.specialty) })
                    ))}
                </h3>
                <p className="text-xs text-slate-300">
                  {!aiRecommendation.loading && !aiRecommendation.reason && <>{t("ai.basis_rules")} </>}
                  {t("doc.only")}
                </p>
                {!useAi && (
                  <button type="button" onClick={() => setUseAi(true)} className="text-xs font-semibold text-white underline text-left cursor-pointer">
                    {t("doc.ai_ask")}
                  </button>
                )}
              </div>
            </div>

            {/* Right Action Button */}
            <button
              type="button"
              onClick={() => {
                setSelectedSpecialty(
                  selectedSpecialty === aiRecommendation.specialty
                    ? "All"
                    : aiRecommendation.specialty
                );
                setSearchQuery("");
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#18191E] hover:bg-slate-100 text-xs font-semibold shadow-md transition-all active:scale-95 cursor-pointer flex-shrink-0 self-start md:self-auto"
            >
              <span>
                {selectedSpecialty === aiRecommendation.specialty
                  ? t("doc.show_all")
                  : t("doc.show", { specialty: tv(aiRecommendation.specialty) })}
              </span>
              <span>→</span>
            </button>
          </div>
        </div>

        {/* ============ DOCTOR CARDS GRID HEADER ============ */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-2">
          <p className="text-sm font-semibold text-[#1D1F22]">
            {t("doc.count", { n: filteredDoctors.length })}
          </p>

          <div className="flex min-w-0 max-w-full items-center gap-1 text-xs text-[#586577]">
            <label htmlFor="doctor-sort" className="whitespace-nowrap">{t("doc.sorted")}</label>
            <select
              id="doctor-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "rating" | "fee")}
              className="min-w-0 bg-transparent font-medium text-[#1D1F22] cursor-pointer"
            >
              <option value="rating">{t("doc.s2")}</option>
              <option value="fee">{t("doc.s3")}</option>
            </select>
          </div>
        </div>

        {/* ============ 3-COLUMN DOCTOR CARDS GRID ============ */}
        {filteredDoctors.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredDoctors.map((doc) => (
              <div
                key={doc.id}
                className="bg-white rounded-[26px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] hover:shadow-[0_12px_36px_rgba(29,31,34,0.07)] transition-all flex flex-col justify-between group"
              >
                <div>
                  {/* Card Header: Avatar & Info */}
                  <div className="flex items-start gap-3.5">
                    {/* Doctor Avatar with Verified Badge */}
                    <div className="relative flex-shrink-0">
                      <div
                        className={`w-12 h-12 rounded-2xl ${doc.avatarBg} ${doc.avatarTextColor} flex items-center justify-center font-bold text-base shadow-2xs`}
                      >
                        {doc.initials}
                      </div>
                      {/* Red Verified Checkmark */}
                      <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#E3202B] text-white flex items-center justify-center border-2 border-white">
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      </span>
                    </div>

                    {/* Doctor Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <h4 className="font-semibold text-base text-[#1D1F22] truncate group-hover:text-[#E3202B] transition-colors">
                          {doc.name}
                        </h4>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {bookedDoctorIds.has(doc.id) && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-emerald-700 border border-emerald-200 bg-emerald-50">
                              {t("doc.booked")}
                            </span>
                          )}
                          {!aiRecommendation.loading && specialtyArea(doc.specialty) === aiRecommendation.specialty && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-[#C8161F] border border-red-200/80 bg-red-50/50">
                              {t("doc.match")}
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-[#586577] mt-0.5">
                        {tv(doc.specialty)} · {t("doc.yrs", { n: doc.experienceYears })}
                      </p>

                      <div className="flex items-center gap-1 text-xs text-[#1D1F22] font-semibold mt-1">
                        <span className="text-amber-500">★</span>
                        <span>{doc.rating || "New"}</span>
                        <span className="text-[#586577] font-normal">
                          ({t("doc.reviews", { n: doc.reviewCount })})
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Language Tags */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-4">
                    {doc.languages.map((lang) => (
                      <span
                        key={lang}
                        className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F8FAFC] text-[#475569] border border-slate-200/60"
                      >
                        {lang}
                      </span>
                    ))}
                  </div>

                  {/* Next Available Slot & Modalities */}
                  <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[11px] text-[#586577] block">{t("doc.next")}</span>
                      <span className="font-semibold text-emerald-700">
                        {doc.nextAvailable || t("doc.next_v")}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[#586577]">
                      {doc.hasVideo && (
                        <span
                          className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600"
                          title={t("doc.video_a")}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polygon points="23 7 16 12 23 17 23 7" />
                            <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                          </svg>
                        </span>
                      )}
                      {doc.hasClinic && (
                        <span
                          className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600"
                          title={t("doc.clinic_a")}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M3 21h18M9 8h1M9 12h1M9 16h1M14 8h1M14 12h1M14 16h1M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
                          </svg>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Row: Consultation Fee & Action CTAs */}
                <div className="mt-5 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-base font-bold text-[#1D1F22]">
                      ₹{doc.consultFee}
                    </span>
                    <span className="text-[11px] text-[#586577]">{" "}{t("doc.per")}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/doctor/profile?id=${doc.id}`}
                      className="tap inline-flex items-center justify-center px-3 py-1.5 rounded-full border border-slate-200/90 text-xs font-semibold text-[#1D1F22] hover:bg-slate-100 transition-all cursor-pointer"
                    >
                      {t("doc.profile")}
                    </Link>
                    <Link
                      href={`/booking?doctor=${doc.id}`}
                      className="tap px-4 py-1.5 rounded-full bg-[#18191E] hover:bg-[#2A2B32] text-white text-xs font-semibold transition-all active:scale-95 cursor-pointer flex items-center gap-1 shadow-2xs"
                    >
                      <span>{t("doc.book")}</span>
                      <span>→</span>
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-12 text-center bg-white rounded-[26px] border border-slate-200/80 space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-[#586577] mx-auto flex items-center justify-center">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </div>
            <h4 className="text-base font-semibold text-[#1D1F22]">{t("doc.none")}</h4>
            <p className="text-xs text-[#586577] max-w-sm mx-auto">
              {t("doc.none_d")}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedSpecialty("All");
                setSelectedMode("All");
              }}
              className="px-4 py-2 rounded-full bg-[#18191E] text-white text-xs font-semibold hover:bg-black transition-all cursor-pointer inline-block mt-2"
            >
              {t("doc.reset")}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
