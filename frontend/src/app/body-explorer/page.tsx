"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import { getSession, saveSession, UserProfile } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";
import { getLatestHealthReport, PatientHealthReport } from "@/lib/patientStore";
import {
  CLINICAL_DEFAULT_VISIBLE,
  SYSTEMS,
  buildAnatomicalRegistry,
  getStructureExplanation,
  isPartCompatibleWithSex,
  resolvePartVisibility,
  type AgeGroup,
  type Atlas,
  type BodySex,
  type Concept,
  type Part,
  type SceneState,
  type SystemId,
  type View,
} from "@/components/anatomy/anatomy";

// Dynamically import AnatomyScene from ashemag-human-atlas
const AnatomyScene = dynamic(
  () => import("@/components/anatomy/AnatomyScene"),
  { ssr: false }
);

const initialSceneState: SceneState = {
  explode: 0,
  visible: CLINICAL_DEFAULT_VISIBLE,
  selected: [],
  isolate: false,
  view: "front",
  rotate: false,
  reset: 0,
  sex: "male",
  ageGroup: "young",
  skinOpacity: 0.65,
};

interface BiomarkerItem {
  label: string;
  value: string;
  status: "optimal" | "watch" | "attention";
}

interface OrganDetail {
  id: string;
  key: string;
  conceptQuery: string;
  name: string;
  vernacular: string;
  system: SystemId;
  systemName: string;
  color: string;
  icon: string;
  badge: string;
  description: string;
  clinicalSignificance: string;
  biomarkers: BiomarkerItem[];
  careRecommendation: string;
  doctorName: string;
  doctorSpecialty: string;
  doctorInitials: string;
}

const ORGAN_DATABASE: Record<string, OrganDetail> = {
  shoulder: {
    id: "NODE R-SHLD-409",
    key: "shoulder",
    conceptQuery: "intrinsic muscle of shoulder",
    name: "Right Shoulder (Deltoid & Rotator Cuff)",
    vernacular: "दाहिना कंधा · स्नायु और टेंडन",
    system: "muscular",
    systemName: "Musculoskeletal System",
    color: "#E3202B",
    icon: "shoulder",
    badge: "Active focus · Pain 4/10",
    description: "Multi-axial glenohumeral ball-and-socket articulation stabilized by the supraspinatus, infraspinatus, teres minor, and subscapularis tendon cuff.",
    clinicalSignificance: "Site of repetitive desk-strain impingement, myofascial trigger points, and posture-induced tendon irritation.",
    biomarkers: [
      { label: "Range of Motion", value: "85% (Preserved)", status: "optimal" },
      { label: "Pain Index", value: "4/10 (Desk strain)", status: "watch" },
      { label: "Joint Inflammation", value: "Mild / Localized", status: "optimal" },
    ],
    careRecommendation: "Perform 3x daily scapular blade squeezes, elevate computer screen to 90° eye level, apply 15m cold compression after extended typing.",
    doctorName: "Dr. Sameer Joshi",
    doctorSpecialty: "Orthopaedics & Physiotherapy",
    doctorInitials: "SJ",
  },
  back: {
    id: "NODE L-SPN-201",
    key: "back",
    conceptQuery: "lumbar vertebra",
    name: "Lower Back (Lumbar Spine L1–L5)",
    vernacular: "निचली रीढ़ · लम्बर वर्टिब्रा",
    system: "skeletal",
    systemName: "Skeletal Framework",
    color: "#D4C5A9",
    icon: "back",
    badge: "Pending review · Stiffness",
    description: "The 5 lordotic lumbar vertebrae supporting axial body weight and transmitting kinetic loads across the sacrum and pelvis.",
    clinicalSignificance: "High compressive stress zone; subject to morning disc stiffness, paraspinal spasm, and prolonged seated compression.",
    biomarkers: [
      { label: "Morning Stiffness", value: "Eases with walking", status: "watch" },
      { label: "Intervertebral Discs", value: "L4-L5 Spacing Normal", status: "optimal" },
      { label: "Nerve Conduction", value: "Zero impingement", status: "optimal" },
    ],
    careRecommendation: "Gentle cat-camel morning mobility, avoid prolonged uninterrupted sitting (>45 min), engage transversus abdominis core stabilization.",
    doctorName: "Dr. Sameer Joshi",
    doctorSpecialty: "Orthopaedics & Physiotherapy",
    doctorInitials: "SJ",
  },
  heart: {
    id: "NODE HRT-001",
    key: "heart",
    conceptQuery: "heart",
    name: "Cardiovascular Heart & Aorta",
    vernacular: "हृदय / दिल · कार्डियोवैस्कुलर",
    system: "cardiac",
    systemName: "Cardiovascular System",
    color: "#DC2626",
    icon: "heart",
    badge: "Stable rhythm · 72 bpm",
    description: "Four-chambered myogenic pump driving continuous pulmonary oxygenation and systemic systemic blood circulation through vascular channels.",
    clinicalSignificance: "Primary hemodynamic driver; monitored for pulse rhythm, endothelial shear stress, and coronary perfusion.",
    biomarkers: [
      { label: "Resting Heart Rate", value: "72 bpm (Normal)", status: "optimal" },
      { label: "HR Variability (HRV)", value: "42 ms (Stable)", status: "optimal" },
      { label: "Blood Pressure", value: "120/80 mmHg (Target)", status: "optimal" },
    ],
    careRecommendation: "10-minute post-meal brisk walking to blunt glycemic spikes, reduce dietary sodium, maintain 150 min/week moderate aerobic activity.",
    doctorName: "Dr. Ananya Rao",
    doctorSpecialty: "Endocrinology & Metabolic Health",
    doctorInitials: "AR",
  },
  brain: {
    id: "NODE BRN-101",
    key: "brain",
    conceptQuery: "brain",
    name: "Cerebral Cortex & Nervous System",
    vernacular: "मस्तिष्क और खोपड़ी · केंद्रीय तंत्रिका तंत्र",
    system: "nervous",
    systemName: "Central Nervous System",
    color: "#D97706",
    icon: "brain",
    badge: "Sleep sync · 7.2 hrs",
    description: "The neural processing center encompassing 86 billion neurons orchestrating circadian sleep-wake cycles, autonomic reflexes, and somatic perception.",
    clinicalSignificance: "Regulates nocturnal cortisol suppression, metabolic circadian clocks, and sympathetic/parasympathetic nervous balance.",
    biomarkers: [
      { label: "Sleep Duration", value: "7.2 hrs (Consistent)", status: "optimal" },
      { label: "REM Sleep Architecture", value: "22% total sleep", status: "optimal" },
      { label: "Neuro-Stress Index", value: "18.4 / 100 (Low)", status: "optimal" },
    ],
    careRecommendation: "Limit blue-light exposure 45m before bedtime, get 15 min natural morning sunlight, practice 4-7-8 parasympathetic breathing.",
    doctorName: "Dr. Ananya Rao",
    doctorSpecialty: "Endocrinology & Metabolic Health",
    doctorInitials: "AR",
  },
  lungs: {
    id: "NODE LNG-301",
    key: "lungs",
    conceptQuery: "lung",
    name: "Pulmonary Lungs & Bronchial Tree",
    vernacular: "फेफड़े और श्वसन तंत्र · ऑक्सीजन विनिमय",
    system: "respiratory",
    systemName: "Respiratory System",
    color: "#0284C7",
    icon: "lungs",
    badge: "SpO2 98.9% · Optimal",
    description: "Bilateral spongy gas-exchange matrix providing ~100 m² of alveolar capillary surface area for oxygen uptake and carbon dioxide clearance.",
    clinicalSignificance: "Direct determinant of systemic oxygen saturation (SpO2) and acid-base metabolic compensation.",
    biomarkers: [
      { label: "Blood Oxygen (SpO2)", value: "98.9% (Optimal)", status: "optimal" },
      { label: "Resting Resp Rate", value: "14 breaths/min", status: "optimal" },
      { label: "Airway Flow Capacity", value: "Preserved capacity", status: "optimal" },
    ],
    careRecommendation: "Maintain clean indoor air quality, practice diaphragmatic breathing exercises, avoid exertion during high AQI index spikes.",
    doctorName: "Dr. Sameer Joshi",
    doctorSpecialty: "Internal Medicine & Care Team",
    doctorInitials: "SJ",
  },
  metabolic: {
    id: "NODE MET-501",
    key: "metabolic",
    conceptQuery: "liver",
    name: "Metabolic Viscera (Liver & Pancreas)",
    vernacular: "पाचन और चयापचय · यकृत और अग्न्याशय",
    system: "digestive",
    systemName: "Metabolic & Digestive Matrix",
    color: "#B45309",
    icon: "metabolic",
    badge: "HbA1c 5.9% · Borderline",
    description: "Hepatic and pancreatic metabolic machinery regulating gluconeogenesis, glycogen storage, lipid clearance, and insulin secretion.",
    clinicalSignificance: "Core driver of insulin sensitivity, postprandial glucose surges, and non-alcoholic hepatic metabolic health.",
    biomarkers: [
      { label: "HbA1c (Glycated Hb)", value: "5.9% (Borderline)", status: "watch" },
      { label: "Fasting Blood Sugar", value: "94 mg/dL (Normal)", status: "optimal" },
      { label: "Hepatic Enzymes (ALT)", value: "28 U/L (Healthy)", status: "optimal" },
    ],
    careRecommendation: "Pair rice/rotis with generous dal/sabzi fiber, pace meals over at least 20 minutes, incorporate vinegar/lemon dressing prior to meals.",
    doctorName: "Dr. Ananya Rao",
    doctorSpecialty: "Endocrinology & Metabolic Health",
    doctorInitials: "AR",
  },
  vascular: {
    id: "NODE VAS-701",
    key: "vascular",
    conceptQuery: "artery",
    name: "Arterial Vasculature & Microcirculation",
    vernacular: "धमनी जाल · रक्त परिसंचरण",
    system: "arterial",
    systemName: "Arterial Vasculature",
    color: "#EF4444",
    icon: "vascular",
    badge: "Flow velocity · Optimal",
    description: "High-pressure oxygenated conduit tree branching from the aortic arch to peripheral capillary beds supplying oxygen and nutrients.",
    clinicalSignificance: "Arterial stiffness and lipoprotein particle retention accelerate endothelial dysfunction.",
    biomarkers: [
      { label: "Pulse Wave Velocity", value: "7.1 m/s (Elastic)", status: "optimal" },
      { label: "Capillary Refill", value: "< 2 seconds", status: "optimal" },
      { label: "Endothelial Index", value: "Normal shear stress", status: "optimal" },
    ],
    careRecommendation: "Stay well-hydrated throughout the day (2.5L water), consume omega-3 rich seeds (flax/chia), avoid prolonged immobility.",
    doctorName: "Dr. Ananya Rao",
    doctorSpecialty: "Cardiology & Vascular Medicine",
    doctorInitials: "AR",
  },
  reproductive: {
    id: "NODE F-REP-540",
    key: "reproductive",
    conceptQuery: "uterus",
    name: "Female Reproductive & Pelvic System",
    vernacular: "प्रजनन एवं श्रोणि तंत्र · गर्भाशय और अंडाशय",
    system: "reproductive",
    systemName: "Reproductive & Mammary System",
    color: "#FB7185",
    icon: "heart",
    badge: "54 female structures · Active",
    description: "Uterus, cervix, bilateral ovaries, fallopian tubes, vaginal canal, and mammary gland ductal/lobular anatomy.",
    clinicalSignificance: "Evaluates reproductive endocrine axis (estrogen/progesterone), pelvic floor support, and breast/ovarian health screening.",
    biomarkers: [
      { label: "Cycle & Endocrine", value: "Hormonal axis tracked", status: "optimal" },
      { label: "Iron / Ferritin", value: "Screen annually", status: "watch" },
      { label: "Bone-Estrogen Synergy", value: "Vitamin D3 + Calcium", status: "optimal" },
    ],
    careRecommendation: "Maintain iron- and folate-rich nutrition, schedule routine annual pelvic/breast screening, and track cycle or pelvic symptoms.",
    doctorName: "Dr. Ananya Rao",
    doctorSpecialty: "Women's Health & Endocrinology",
    doctorInitials: "AR",
  },
};

function StethoscopeIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
      <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
      <circle cx="20" cy="10" r="2" />
    </svg>
  );
}

function BoneIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 10c.7-.7 1.6-1 2.5-1a3.5 3.5 0 1 0-5 5c0 .9-.3 1.8-1 2.5l-6 6a3.5 3.5 0 0 0-5-5c.7-.7 1-1.6 1-2.5a3.5 3.5 0 0 0 5-5c0-.9.3-1.8 1-2.5l6-6a3.5 3.5 0 0 0 5 5c-.7.7-1 1.6-1 2.5z" />
    </svg>
  );
}

function HeartIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

function BrainIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.54Z" />
      <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.54Z" />
    </svg>
  );
}

function LungsIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v20M12 7l-4 4a5 5 0 0 0-1.5 3.5V17a4 4 0 0 0 4 4h1.5M12 7l4 4a5 5 0 0 1 1.5 3.5V17a4 4 0 0 1-4 4H12" />
    </svg>
  );
}

function MetabolicIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </svg>
  );
}

function VascularIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" />
    </svg>
  );
}

function WholeBodyIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="4" r="2" />
      <path d="M12 6v8M8 9h8M9 22l3-8 3 8" />
    </svg>
  );
}

function MicroscopeIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 18h8M3 22h18M14 22a7 7 0 1 0 0-14h-1M9 14h2M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" />
    </svg>
  );
}

function ClipboardIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    </svg>
  );
}

function ZapIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function LightbulbIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
      <path d="M9 18h6M10 22h4" />
    </svg>
  );
}

function renderOrganIcon(key: string, className = "w-4 h-4") {
  switch (key) {
    case "shoulder":
    case "stethoscope":
      return <StethoscopeIcon className={className} />;
    case "back":
    case "bone":
      return <BoneIcon className={className} />;
    case "heart":
      return <HeartIcon className={className} />;
    case "brain":
      return <BrainIcon className={className} />;
    case "lungs":
      return <LungsIcon className={className} />;
    case "metabolic":
      return <MetabolicIcon className={className} />;
    case "vascular":
      return <VascularIcon className={className} />;
    default:
      return <HeartIcon className={className} />;
  }
}

export default function BodyExplorerPage() {
  const [maleAtlas, setMaleAtlas] = useState<Atlas | null>(null);
  const [femaleAtlas, setFemaleAtlas] = useState<Atlas | null>(null);
  const [state, setState] = useState<SceneState>(initialSceneState);
  const [, setProgress] = useState(0);
  const [, setLoadError] = useState("");
  const [focusedIssue, setFocusedIssue] = useState<"shoulder" | "back">("shoulder");
  const [activeLayer, setActiveLayer] = useState<"Surface" | "Muscle" | "Skeletal" | "Organ" | "All">("Surface");
  const [pregnancyPreset, setPregnancyPreset] = useState(false);
  const [query, setQuery] = useState("");
  const [activeOrganKey, setActiveOrganKey] = useState<string>("shoulder");
  const [healthReport, setHealthReport] = useState<PatientHealthReport | null>(null);
  const [livePatientRecord, setLivePatientRecord] = useState<{
    bp?: string;
    bmi?: number | null;
    medicalHistory?: string;
    goals?: string[];
    sleepHours?: number | null;
  } | null>(null);
  const [sessionUser, setSessionUser] = useState<UserProfile | null>(null);

  const selectedSex: BodySex = state.sex || "male";
  const selectedAgeGroup: AgeGroup = state.ageGroup || "young";
  const atlas = selectedSex === "female" ? femaleAtlas : maleAtlas;

  const persistAnatomyProfile = async (
    nextSex: BodySex,
    nextAgeGroup?: AgeGroup
  ) => {
    if (sessionUser) {
      const updatedUser: UserProfile = {
        ...sessionUser,
        anatomyProfile: nextSex,
        ...(nextAgeGroup ? { ageGroup: nextAgeGroup } : {}),
      };
      setSessionUser(updatedUser);
      saveSession(updatedUser);
    }
    try {
      const sb = getSupabaseClient();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      await fetch("/api/anatomy-profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          anatomyProfile: nextSex,
          ...(nextAgeGroup ? { ageGroup: nextAgeGroup } : {}),
        }),
      });
    } catch {
      // Ignore if offline or unauthenticated
    }
  };

  useEffect(() => {
    const s = getSession();
    if (s) {
      setSessionUser(s);
      const sessionSex: BodySex | undefined =
        s.anatomyProfile ||
        (s.gender?.toLowerCase() === "female"
          ? "female"
          : s.gender?.toLowerCase() === "male"
          ? "male"
          : undefined);
      if (sessionSex) {
        setState((prev) => ({
          ...prev,
          sex: sessionSex,
          ageGroup: s.ageGroup || prev.ageGroup,
          visible:
            sessionSex === "female"
              ? Array.from(new Set([...prev.visible, "reproductive" as SystemId]))
              : prev.visible.filter((v) => v !== "reproductive" && v !== "pregnancy"),
        }));
      }
    }
    const rep = getLatestHealthReport();
    if (rep) {
      setHealthReport(rep);
      const derivedAgeGroup: AgeGroup =
        rep.age < 18 ? "child" : rep.age < 35 ? "young" : rep.age < 55 ? "adult" : "senior";
      setState((prev) => ({ ...prev, ageGroup: derivedAgeGroup }));
    }

    (async () => {
      try {
        const sb = getSupabaseClient();
        const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
        const res = await fetch("/api/anatomy-profile", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) return;
        const prof = await res.json();
        if (prof.authenticated) {
          if (prof.anatomyProfile === "male" || prof.anatomyProfile === "female") {
            setState((prev) => ({
              ...prev,
              sex: prof.anatomyProfile,
              ageGroup: prof.ageGroup || prev.ageGroup,
              visible:
                prof.anatomyProfile === "female"
                  ? Array.from(new Set([...prev.visible, "reproductive" as SystemId]))
                  : prev.visible.filter((v) => v !== "reproductive" && v !== "pregnancy"),
            }));
          }
        }

        const uid = getSession()?.id;
        if (uid) {
          const pRes = await fetch(`/api/patient/data?userId=${encodeURIComponent(uid)}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            cache: "no-store",
          });
          const pJson = await pRes.json().catch(() => ({}));
          if (pRes.ok && pJson?.success && pJson?.patient) {
            const pd = pJson.patient;
            const other = (pd.other_details || {}) as Record<string, unknown>;
            setLivePatientRecord({
              bp: pd.bp || undefined,
              bmi: pd.bmi ?? null,
              medicalHistory: pd.medical_history || undefined,
              goals: Array.isArray(other.goals) ? (other.goals as string[]) : [],
              sleepHours: other.sleep_hours ? Number(other.sleep_hours) : null,
            });
          }
        }
      } catch {
        // Non-blocking
      }
    })();
  }, []);

  // Selected concept for detail drawer & studio panels
  const [selectedConcept, setSelectedConcept] = useState<{ id: string; name: string } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [systemsOpen, setSystemsOpen] = useState(false);
  const [zoomCommand, setZoomCommand] = useState<{ dir: -1 | 1; seq: number } | null>(null);

  // Care plan checklist
  const [carePlan, setCarePlan] = useState([
    { id: 1, title: "Shoulder-blade squeezes, 3× daily, 10 reps", done: false },
    { id: 2, title: "Raise screen to eye level (90° line-of-sight)", done: true },
    { id: 3, title: "Cold pack 15 min after long typing sessions", done: false },
  ]);

  // Load atlas metadata for active sex (Male 2,234 parts or Female 3,004 parts)
  useEffect(() => {
    const existing = selectedSex === "female" ? femaleAtlas : maleAtlas;
    if (existing) return;

    const abort = new AbortController();
    const url = selectedSex === "female" ? "/models/female-atlas.json" : "/models/atlas.json";
    fetch(url, { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw new Error("Could not load atlas catalogue.");
        return r.json();
      })
      .then((data: Atlas) => {
        if (selectedSex === "female") {
          setFemaleAtlas(data);
        } else {
          setMaleAtlas(data);
        }
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setLoadError(err.message || "Failed to load 3D anatomy.");
        }
      });

    return () => abort.abort();
  }, [selectedSex, maleAtlas, femaleAtlas]);

  const partsMap = useMemo(() => new Map(atlas?.parts.map((p) => [p.id, p])), [atlas]);
  const registryMap = useMemo(() => (atlas ? buildAnatomicalRegistry(atlas) : null), [atlas]);

  const atlasCounts = useMemo(() => {
    if (!atlas) {
      return { physical: 0, compatible: 0, visible: 0, concepts: 0 };
    }
    const compatible = atlas.parts.filter((p) => isPartCompatibleWithSex(p, selectedSex)).length;
    const visible = atlas.parts.filter((p) => resolvePartVisibility(p, state)).length;
    return {
      physical: atlas.parts.length,
      compatible,
      visible,
      concepts: atlas.concepts.length,
    };
  }, [atlas, selectedSex, state]);

  const selectedRegistryEntry = useMemo(() => {
    if (!registryMap || state.selected.length === 0) return null;
    for (const id of state.selected) {
      const entry = registryMap.get(id);
      if (entry) return entry;
    }
    return null;
  }, [registryMap, state.selected]);

  // Live anatomical system counts & part breakdown memos (ashemag-human-atlas style)
  const systemCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    SYSTEMS.forEach((s) => {
      counts[s.id] = 0;
    });
    if (!atlas) return counts;
    atlas.parts.forEach((p) => {
      if (isPartCompatibleWithSex(p, selectedSex)) {
        counts[p.system] = (counts[p.system] || 0) + 1;
      }
    });
    return counts;
  }, [atlas, selectedSex]);

  const activeSystems = useMemo(
    () => SYSTEMS.filter((s) => (systemCounts[s.id] || 0) > 0),
    [systemCounts]
  );

  const selectedParts = useMemo<Part[]>(() => {
    return state.selected
      .map((id) => partsMap.get(id))
      .filter((p): p is Part => !!p && isPartCompatibleWithSex(p, selectedSex));
  }, [state.selected, partsMap, selectedSex]);

  const primarySelectedPart = selectedParts[0] || null;

  const selectedSystemMeta = useMemo(
    () => (primarySelectedPart ? SYSTEMS.find((s) => s.id === primarySelectedPart.system) || null : null),
    [primarySelectedPart]
  );

  // Parent Concept for vice-versa navigation (sub-part -> full concept -> sub-parts)
  const parentConcept = useMemo<Concept | null>(() => {
    if (!atlas || !primarySelectedPart) return null;
    return (
      atlas.concepts.find((c) => c.id === primarySelectedPart.conceptId) ||
      atlas.concepts.find((c) => c.elements.includes(primarySelectedPart.id)) ||
      null
    );
  }, [atlas, primarySelectedPart]);

  // Sub-parts breakdown (if a concept is selected -> its elements; if 1 part -> sibling parts in same concept)
  const subPartsBreakdown = useMemo<Part[]>(() => {
    if (selectedParts.length > 1) return selectedParts;
    if (parentConcept) {
      return parentConcept.elements
        .map((id) => partsMap.get(id))
        .filter((p): p is Part => !!p && isPartCompatibleWithSex(p, selectedSex));
    }
    return selectedParts;
  }, [selectedParts, parentConcept, partsMap, selectedSex]);

  // Related parts in the same anatomical system for deeper exploration
  const relatedSystemParts = useMemo<Part[]>(() => {
    if (!atlas || !primarySelectedPart) return [];
    const selectedSet = new Set(state.selected);
    return atlas.parts
      .filter(
        (p) =>
          p.system === primarySelectedPart.system &&
          !selectedSet.has(p.id) &&
          isPartCompatibleWithSex(p, selectedSex)
      )
      .slice(0, 18);
  }, [atlas, primarySelectedPart, state.selected, selectedSex]);

  // Handle Layer switching (Surface, Muscle, Skeletal, Organ, All)
  const handleLayerSwitch = (layer: "Surface" | "Muscle" | "Skeletal" | "Organ" | "All") => {
    setActiveLayer(layer);
    let systems: SystemId[];
    let nextSkinOpacity = 0.34;
    switch (layer) {
      case "Surface":
        systems = ["integumentary", "muscular", "skeletal"];
        nextSkinOpacity = 0.72;
        break;
      case "Muscle":
        systems = ["muscular", "skeletal", "cardiac"];
        nextSkinOpacity = 0.16;
        break;
      case "Skeletal":
        systems = ["skeletal"];
        nextSkinOpacity = 0.12;
        break;
      case "Organ":
        systems =
          selectedSex === "female"
            ? ["integumentary", "cardiac", "respiratory", "digestive", "endocrine", "urinary", "nervous", "reproductive"]
            : ["integumentary", "cardiac", "respiratory", "digestive", "endocrine", "urinary", "nervous"];
        nextSkinOpacity = 0.14;
        break;
      case "All":
      default:
        systems =
          selectedSex === "female"
            ? [...CLINICAL_DEFAULT_VISIBLE, "reproductive"]
            : CLINICAL_DEFAULT_VISIBLE;
        nextSkinOpacity = 0.34;
        break;
    }
    setState((prev) => ({ ...prev, visible: systems, skinOpacity: nextSkinOpacity }));
  };

  // Select predefined high-impact anatomical zone
  const handleSelectOrganPreset = (key: string) => {
    if (key === "whole") {
      setActiveOrganKey("whole");
      handleLayerSwitch("All");
      setSelectedConcept(null);
      setInspectorOpen(false);
      setState((prev) => ({
        ...prev,
        selected: [],
        view: "front",
        isolate: false,
        reset: prev.reset + 1,
      }));
      return;
    }

    const organ = ORGAN_DATABASE[key];
    if (!organ) return;

    setActiveOrganKey(key);
    if (key === "shoulder") setFocusedIssue("shoulder");
    if (key === "back") setFocusedIssue("back");

    // Automatically set the appropriate layer for the organ
    if (organ.system === "cardiac" || organ.system === "respiratory" || organ.system === "digestive" || organ.system === "nervous") {
      handleLayerSwitch("Organ");
    } else if (organ.system === "muscular") {
      handleLayerSwitch("Muscle");
    } else if (organ.system === "skeletal") {
      handleLayerSwitch("Skeletal");
    } else if (organ.system === "arterial") {
      handleLayerSwitch("Organ");
    }

    if (atlas) {
      const match = atlas.concepts.find((c) =>
        c.name.toLowerCase().includes(organ.conceptQuery.toLowerCase())
      );
      if (match) {
        setSelectedConcept({ id: match.id, name: match.name });
        setInspectorOpen(true);
        setState((prev) => ({
          ...prev,
          selected: match.elements,
          view: key === "back" ? "back" : "front",
          reset: prev.reset + 1,
        }));
      } else {
        setSelectedConcept({ id: organ.id, name: organ.name });
        setInspectorOpen(true);
      }
    }
  };

  // Focus Issue 1: Right Shoulder
  const handleFocusShoulder = () => {
    handleSelectOrganPreset("shoulder");
  };

  // Focus Issue 2: Lower Back (Lumbar)
  const handleFocusBack = () => {
    handleSelectOrganPreset("back");
  };

  // Tap-to-Inspect handler from AnatomyScene / FemaleReferenceScene
  const handleSelectPart = (id: string, customName?: string) => {
    const part = partsMap.get(id);
    if (!part && !customName) return;

    const resolvedName = part ? `${part.name} (${part.system})` : customName || id;
    const lowerName = (part?.name || customName || id).toLowerCase();

    setSelectedConcept({
      id: part?.conceptId || id,
      name: part ? part.name : resolvedName,
    });
    setInspectorOpen(true);

    // Check if it matches any organ in database
    const matchedKey = Object.keys(ORGAN_DATABASE).find(
      (k) =>
        lowerName.includes(k) ||
        (part?.system || "").toLowerCase().includes(k) ||
        ORGAN_DATABASE[k].conceptQuery.toLowerCase().includes(lowerName)
    );

    if (matchedKey) {
      setActiveOrganKey(matchedKey);
    }

    setState((prev) => ({
      ...prev,
      selected: [id],
      visible:
        part && !prev.visible.includes(part.system)
          ? [...prev.visible, part.system]
          : prev.visible,
    }));
  };

  // View Angle Presets
  const setView = (v: View) => {
    setState((prev) => ({ ...prev, view: v, reset: prev.reset + 1, rotate: false }));
  };

  const handleReset = () => {
    setState((prev) => ({ ...initialSceneState, sex: prev.sex, ageGroup: prev.ageGroup, reset: prev.reset + 1 }));
    setSelectedConcept(null);
    setInspectorOpen(false);
    setSystemsOpen(false);
    handleLayerSwitch("Surface");
  };

  const toggleCareItem = (id: number) => {
    setCarePlan(
      carePlan.map((c) => (c.id === id ? { ...c, done: !c.done } : c))
    );
  };

  const completedCareCount = carePlan.filter((c) => c.done).length;

  // Search Results for named anatomy structures (sex-filtered)
  const searchResults = useMemo(() => {
    if (!atlas || !query.trim()) return [];
    const q = query.toLowerCase().trim();
    return atlas.concepts
      .filter((c) => {
        if (!c.name.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
        return c.elements.some((elId) => {
          const p = partsMap.get(elId);
          return p ? isPartCompatibleWithSex(p, selectedSex) : false;
        });
      })
      .slice(0, 15);
  }, [atlas, query, partsMap, selectedSex]);

  const selectSearchConcept = (c: Concept) => {
    const compatibleElements = c.elements.filter((elId) => {
      const p = partsMap.get(elId);
      return p ? isPartCompatibleWithSex(p, selectedSex) : false;
    });
    const targetElements = compatibleElements.length > 0 ? compatibleElements : c.elements;
    const neededSystems = new Set<SystemId>();
    targetElements.forEach((elId) => {
      const p = partsMap.get(elId);
      if (p) neededSystems.add(p.system);
    });

    setSelectedConcept({ id: c.id, name: c.name });
    setInspectorOpen(true);
    setState((prev) => ({
      ...prev,
      selected: targetElements,
      visible: Array.from(new Set([...prev.visible, ...Array.from(neededSystems)])),
      isolate: false,
      rotate: false,
      reset: prev.reset + 1,
    }));
    setQuery("");
  };

  // Current active organ object
  const baseOrgan: OrganDetail = ORGAN_DATABASE[activeOrganKey] || ORGAN_DATABASE.shoulder;
  const currentOrgan: OrganDetail = (() => {
    let enriched = { ...baseOrgan, biomarkers: [...baseOrgan.biomarkers] };

    if (selectedSex === "female") {
      if (enriched.key === "metabolic") {
        enriched.clinicalSignificance = `${enriched.clinicalSignificance} Female profile: evaluates iron/ferritin synergy, thyroid-metabolic axis, and PCOS insulin sensitivity.`;
      } else if (enriched.key === "back" || enriched.key === "shoulder") {
        enriched.clinicalSignificance = `${enriched.clinicalSignificance} Female musculoskeletal profile: prioritizes bone mineral density, vitamin D3, and posture support.`;
      } else if (enriched.key === "heart" || enriched.key === "vascular") {
        enriched.clinicalSignificance = `${enriched.clinicalSignificance} Female cardiovascular profile: monitors microvascular reactivity and lipid particle balance.`;
      }
    }

    if (selectedAgeGroup === "senior") {
      enriched.biomarkers = [
        ...enriched.biomarkers.slice(0, 2),
        { label: "Age Cohort (55+)", value: "Bone density & arterial focus", status: "watch" },
      ];
    } else if (selectedAgeGroup === "child") {
      enriched.biomarkers = [
        ...enriched.biomarkers.slice(0, 2),
        { label: "Age Cohort (8–15)", value: "Pediatric growth baseline", status: "optimal" },
      ];
    }

    if (!healthReport) return enriched;
    if (enriched.key === "heart" || enriched.key === "vascular") {
      const bpStatus: "optimal" | "watch" | "attention" =
        healthReport.bpCategory === "Normal"
          ? "optimal"
          : healthReport.bpCategory === "Elevated"
          ? "watch"
          : "attention";
      return {
        ...enriched,
        badge: `BP ${healthReport.systolicBp}/${healthReport.diastolicBp} mmHg · ${healthReport.bpCategory}`,
        biomarkers: [
          {
            label: "Your Blood Pressure",
            value: `${healthReport.systolicBp}/${healthReport.diastolicBp} mmHg (${healthReport.bpCategory})`,
            status: bpStatus,
          },
          ...enriched.biomarkers.slice(1),
        ],
        careRecommendation: healthReport.recommendations[1] || enriched.careRecommendation,
      };
    }
    if (enriched.key === "metabolic") {
      const sugarStatus: "optimal" | "watch" | "attention" =
        healthReport.sugarCategory === "Normal"
          ? "optimal"
          : healthReport.sugarCategory === "Borderline"
          ? "watch"
          : "attention";
      return {
        ...enriched,
        badge: `${healthReport.sugarType} Sugar ${healthReport.bloodSugar} mg/dL · ${healthReport.sugarCategory}`,
        biomarkers: [
          {
            label: `Your ${healthReport.sugarType} Sugar`,
            value: `${healthReport.bloodSugar} mg/dL (${healthReport.sugarCategory})`,
            status: sugarStatus,
          },
          {
            label: "Your BMI & Diet",
            value: `BMI ${healthReport.bmi} · ${healthReport.dietPreference}`,
            status: "optimal",
          },
          ...enriched.biomarkers.slice(2),
        ],
        careRecommendation: healthReport.recommendations[0] || enriched.careRecommendation,
      };
    }
    if (enriched.key === "brain") {
      return {
        ...enriched,
        badge: `Sleep sync · ${healthReport.sleepHours} hrs`,
        biomarkers: [
          {
            label: "Your Sleep Duration",
            value: `${healthReport.sleepHours} hrs / night`,
            status: healthReport.sleepHours >= 7 ? "optimal" : "watch",
          },
          ...enriched.biomarkers.slice(1),
        ],
      };
    }
    return enriched;
  })();

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-14 relative overflow-x-hidden">
      {/* Patient Navbar */}
      <PatientNavbar activeTab="body-explorer" />

      {/* ============ MAIN BODY EXPLORER CONTAINER ============ */}
      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        
        {/* ============ TOP BANNER CARD ============ */}
        <div className="bg-white rounded-[32px] p-6 sm:p-8 border border-slate-200/80 shadow-[0_12px_36px_rgba(29,31,34,0.04)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                3D ATLAS ONLINE
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[#64748B] border border-slate-200">
                {selectedSex === "female"
                  ? `Human Reference Atlas & BodyParts3D · ${(atlasCounts.compatible || 3000).toLocaleString()} Compatible Meshes · ${(atlasCounts.concepts || 2557).toLocaleString()} Concepts`
                  : `BodyParts3D Engine · ${(atlasCounts.compatible || 2234).toLocaleString()} Compatible Meshes · ${(atlasCounts.concepts || 3432).toLocaleString()} Concepts`}
              </span>
            </div>
            <h1
              className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Interactive Body Explorer
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-1">
              Explore how body parts and organ systems connect in real 3D anatomical space with live clinical telemetry.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            {/* Sex Model Switcher: Locked to registered gender for patients; switchable for doctors/admins/preview */}
            {sessionUser?.role !== "doctor" &&
            sessionUser?.role !== "admin" &&
            (sessionUser?.anatomyProfile ||
              sessionUser?.gender?.toLowerCase() === "male" ||
              sessionUser?.gender?.toLowerCase() === "female") ? (
              <div className="px-3.5 py-1.5 rounded-full bg-[#1D1F22] text-white text-xs font-semibold capitalize flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>{selectedSex} 3D Atlas (Profile)</span>
              </div>
            ) : (
              <div className="flex items-center bg-slate-100 p-1 rounded-full border border-slate-200/80 text-xs font-semibold">
                {(["male", "female"] as BodySex[]).map((sexOpt) => (
                  <button
                    key={sexOpt}
                    type="button"
                    onClick={() => {
                      if (sexOpt === "male") setPregnancyPreset(false);
                      setState((prev) => {
                        const nextVisible =
                          sexOpt === "female" && (activeLayer === "All" || activeLayer === "Organ")
                            ? Array.from(new Set([...prev.visible, "reproductive" as SystemId]))
                            : sexOpt === "male"
                            ? prev.visible.filter((v) => v !== "reproductive" && v !== "pregnancy")
                            : prev.visible.filter((v) => v !== "pregnancy");
                        return { ...prev, sex: sexOpt, visible: nextVisible, selected: [], isolate: false, reset: prev.reset + 1 };
                      });
                      persistAnatomyProfile(sexOpt, selectedAgeGroup);
                    }}
                    className={`px-3 py-1 rounded-full capitalize transition-all cursor-pointer ${
                      selectedSex === sexOpt
                        ? "bg-[#1D1F22] text-white shadow-xs"
                        : "text-[#64748B] hover:text-[#1D1F22]"
                    }`}
                  >
                    {sexOpt}
                  </button>
                ))}
              </div>
            )}

            {/* Age Group Selector */}
            <select
              aria-label="Age group"
              value={selectedAgeGroup}
              onChange={(e) => {
                const nextAge = e.target.value as AgeGroup;
                setState((prev) => ({ ...prev, ageGroup: nextAge }));
                persistAnatomyProfile(selectedSex, nextAge);
              }}
              className="bg-white border border-slate-200/90 px-3 py-1.5 rounded-full text-xs font-semibold text-[#1D1F22] shadow-2xs cursor-pointer focus:outline-none focus:border-[#E3202B]"
            >
              <option value="child">Age 2–15 (Toddler / Child)</option>
              <option value="young">Age 18–34 (Young Adult)</option>
              <option value="adult">Age 35–54 (Adult)</option>
              <option value="senior">Age 55+ (Senior)</option>
            </select>

            <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200/80 px-4 py-2 rounded-2xl">
              <div className="w-8 h-8 rounded-xl bg-red-50 text-[#E3202B] flex items-center justify-center font-bold">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="7" r="4" />
                  <path d="M5.5 21v-2a6.5 6.5 0 0 1 13 0v2" />
                </svg>
              </div>
              <div>
                <span className="text-[10px] uppercase font-mono text-[#94A3B8] font-bold">
                  {sessionUser?.role === "doctor" ? "CLINICIAN 3D ATLAS" : "PERSONAL 3D ATLAS"}
                </span>
                <p className="text-xs font-bold text-[#1D1F22]">
                  {selectedSex.toUpperCase()} · {state.view.toUpperCase()} · {activeLayer}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ============ STUDIO 3D ANATOMY EXPLORER (FULL-WIDTH, CONCISE & DETAILED) ============ */}
        <div className="relative">
          <div className="w-full bg-white rounded-[28px] sm:rounded-[32px] p-4 sm:p-6 border border-slate-200/80 shadow-[0_12px_36px_rgba(29,31,34,0.04)] relative flex flex-col justify-between min-h-[540px] sm:min-h-[640px] lg:min-h-[720px]">
            
            {/* Top Toolbar: System Layers, Systems Drawer Toggle, Search & Node Indicator */}
            <div className="space-y-3 z-20 pb-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* System layer switchers + Systems Breakdown button */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center bg-slate-100/80 p-1 rounded-2xl sm:rounded-full text-xs font-medium gap-1">
                    {(["Surface", "Muscle", "Skeletal", "Organ", "All"] as const).map((layer) => (
                      <button
                        key={layer}
                        type="button"
                        onClick={() => handleLayerSwitch(layer)}
                        className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
                          activeLayer === layer
                            ? "bg-[#E3202B] text-white font-semibold shadow-xs"
                            : "text-[#64748B] hover:text-[#1D1F22]"
                        }`}
                      >
                        {layer}
                      </button>
                    ))}
                    {selectedSex === "female" && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = !pregnancyPreset;
                          setPregnancyPreset(next);
                          setState((prev) => ({
                            ...prev,
                            visible: next
                              ? Array.from(new Set([...prev.visible, "pregnancy" as SystemId]))
                              : prev.visible.filter((v) => v !== "pregnancy"),
                          }));
                        }}
                        className={`px-3 py-1.5 rounded-full transition-all cursor-pointer ${
                          pregnancyPreset
                            ? "bg-pink-600 text-white font-semibold shadow-xs"
                            : "text-[#64748B] hover:text-pink-600"
                        }`}
                      >
                        Pregnancy
                      </button>
                    )}
                  </div>

                  {/* Systems Breakdown Toggle */}
                  <button
                    type="button"
                    onClick={() => setSystemsOpen((v) => !v)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                      systemsOpen
                        ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                        : "bg-white text-[#1D1F22] border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <span>Systems ({activeSystems.length})</span>
                  </button>
                </div>

                {/* Live Find a Structure Search + Active Node Pill */}
                <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Find a structure (heart, deltoid, femur...)"
                      className="w-full pl-8 pr-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 text-xs text-[#1D1F22] placeholder-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#E3202B] transition-all"
                    />
                    <svg className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    {searchResults.length > 0 && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 max-h-60 overflow-y-auto divide-y divide-slate-100">
                        {searchResults.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => selectSearchConcept(c)}
                            className="w-full text-left px-3.5 py-2 hover:bg-rose-50/70 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                          >
                            <span className="font-semibold text-[#1D1F22] truncate">{c.name}</span>
                            <span className="text-[10px] font-mono text-[#64748B] flex-shrink-0">
                              {c.elements.length} {c.elements.length === 1 ? "part" : "parts"}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {selectedConcept && (
                    <button
                      type="button"
                      onClick={() => setInspectorOpen((v) => !v)}
                      className="flex items-center gap-1.5 text-xs font-mono font-bold text-[#E3202B] max-w-[220px] truncate bg-red-50/80 px-3 py-1.5 rounded-full border border-red-100 cursor-pointer hover:bg-red-100/70"
                    >
                      <span className="w-2 h-2 rounded-full bg-[#E3202B] ae-pulse-glow flex-shrink-0" />
                      <span className="truncate">{selectedConcept.name}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Collapsible Systems Breakdown Panel (ashemag-human-atlas style) */}
              {systemsOpen && (
                <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 space-y-3 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1D1F22]">
                      Anatomical Systems ({selectedSex === "female" ? "Female" : "Male"}) — Click a system to isolate or toggle
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setState((prev) => ({
                            ...prev,
                            visible: activeSystems.map((s) => s.id),
                            selected: [],
                            isolate: false,
                          }))
                        }
                        className="px-2.5 py-1 rounded-full bg-white border border-slate-200 font-semibold text-[#1D1F22] hover:border-slate-300 cursor-pointer"
                      >
                        Show all
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setState((prev) => ({
                            ...prev,
                            visible: [],
                            selected: [],
                            isolate: false,
                          }))
                        }
                        className="px-2.5 py-1 rounded-full bg-white border border-slate-200 font-semibold text-[#64748B] hover:text-[#1D1F22] cursor-pointer"
                      >
                        Hide all
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    {activeSystems.map((sys) => {
                      const isEnabled = state.visible.includes(sys.id);
                      return (
                        <div
                          key={sys.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-all ${
                            isEnabled
                              ? "bg-white border-slate-300 shadow-2xs"
                              : "bg-slate-100/60 border-slate-200/60 opacity-65"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                visible: [sys.id],
                                isolate: false,
                                selected: [],
                              }))
                            }
                            title={`Isolate ${sys.name}`}
                            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                              style={{ background: sys.color }}
                            />
                            <span className="font-semibold text-[#1D1F22] truncate">{sys.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                visible: isEnabled
                                  ? prev.visible.filter((v) => v !== sys.id)
                                  : [...prev.visible, sys.id],
                              }))
                            }
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold flex-shrink-0 cursor-pointer ${
                              isEnabled
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-200 text-slate-500"
                            }`}
                          >
                            {systemCounts[sys.id]}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick-Jump Anatomical Zones Bar */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-[11px] font-medium text-[#545B61]">
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("whole")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "whole"
                      ? "bg-[#1D1F22] text-white border-[#1D1F22] font-semibold"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <WholeBodyIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Whole Body</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("shoulder")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "shoulder"
                      ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <StethoscopeIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Right Shoulder</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("back")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "back"
                      ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <BoneIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Lumbar Spine</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("heart")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "heart"
                      ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <HeartIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Heart & Cardia</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("brain")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "brain"
                      ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <BrainIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Brain & Cranium</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("lungs")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "lungs"
                      ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <LungsIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Lungs & SpO2</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("metabolic")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "metabolic"
                      ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <MetabolicIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Liver & Metabolic</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectOrganPreset("vascular")}
                  className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeOrganKey === "vascular"
                      ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#475569]"
                  }`}
                >
                  <VascularIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Blood Vessels</span>
                </button>
                {selectedSex === "female" && (
                  <button
                    type="button"
                    onClick={() => handleSelectOrganPreset("reproductive")}
                    className={`flex-shrink-0 px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                      activeOrganKey === "reproductive"
                        ? "bg-[#E3202B] text-white border-[#E3202B] font-semibold shadow-xs"
                        : "bg-pink-50/70 border-pink-200 hover:bg-pink-100/70 text-pink-700"
                    }`}
                  >
                    <HeartIcon className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>Female Reproductive</span>
                  </button>
                )}
              </div>
            </div>

            {/* Sub-status line with verified counts */}
            <div className="flex flex-wrap justify-between gap-2 text-[11px] font-mono text-[#64748B] px-1 z-10">
              <span className="truncate max-w-[320px]">
                TARGET: <strong className="text-[#1D1F22]">{selectedConcept?.name || "ANATOMICAL MESH"}</strong>
              </span>
              <span className="text-[#94A3B8]">
                {atlas
                  ? `${atlasCounts.visible.toLocaleString()} VISIBLE / ${atlasCounts.compatible.toLocaleString()} COMPATIBLE · ${atlasCounts.concepts.toLocaleString()} CONCEPTS`
                  : selectedSex === "female"
                  ? "LOADING FEMALE ATLAS..."
                  : "LOADING MALE ATLAS..."}
              </span>
            </div>

            {/* Real 3D Anatomy WebGL Scene */}
            <div className="relative my-auto w-full h-[380px] sm:h-[520px] lg:h-[660px] flex items-center justify-center rounded-2xl overflow-hidden bg-radial from-slate-50/60 to-transparent">
              {atlas ? (
                <AnatomyScene
                  key={selectedSex}
                  atlas={atlas}
                  state={state}
                  onSelect={handleSelectPart}
                  onProgress={setProgress}
                  onError={setLoadError}
                  zoomCommand={zoomCommand}
                />
              ) : (
                <div className="flex flex-col items-center justify-center p-8 text-center text-xs text-[#64748B]">
                  <div className="w-8 h-8 rounded-full border-2 border-[#E3202B]/30 border-t-[#E3202B] animate-spin mb-3" />
                  <p className="font-semibold text-[#1D1F22]">Initializing 3D Human Anatomy Atlas...</p>
                  <p className="text-[11px] text-[#94A3B8] mt-1">Framing full cranial & musculoskeletal volume</p>
                </div>
              )}

              {/* Floating Active Target / Isolated Indicator */}
              {state.isolate && (
                <button
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, isolate: false }))}
                  className="absolute top-4 left-4 z-20 bg-[#1D1F22] hover:bg-black text-white px-3.5 py-1.5 rounded-full text-[11px] font-semibold shadow-md flex items-center gap-2 cursor-pointer"
                >
                  <span>Isolated: {selectedConcept?.name || "Structure"}</span>
                  <span className="text-rose-300">Show Full Body ✕</span>
                </button>
              )}
              {selectedConcept && (
                <div className="absolute top-4 right-4 pointer-events-none hidden sm:block">
                  <div className="bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#E3202B] animate-ping" />
                    <span className="text-[11px] font-bold text-[#1D1F22]">{selectedConcept.name}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom 3D Viewport Controls Pill & X-Ray / Explode Controls */}
            <div className="z-10 pt-3 flex flex-col items-center gap-2">
              <div className="flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-full bg-slate-100 border border-slate-200/80 shadow-xs text-xs font-medium">
                {/* View angle buttons */}
                {(["front", "back", "left", "right", "three-quarter"] as View[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setView(v)}
                    className={`px-2.5 py-1 rounded-full transition-all cursor-pointer capitalize ${
                      state.view === v
                        ? "bg-[#1D1F22] text-white font-semibold shadow-xs"
                        : "text-[#475569] hover:bg-white/60"
                    }`}
                  >
                    {v === "three-quarter" ? "3/4" : v}
                  </button>
                ))}

                <span className="w-px h-4 bg-slate-300 mx-1" />

                {/* Isolate Selected Structure */}
                <button
                  type="button"
                  disabled={state.selected.length === 0}
                  onClick={() => setState((prev) => ({ ...prev, isolate: !prev.isolate }))}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer disabled:opacity-40 ${
                    state.isolate ? "bg-[#E3202B] text-white font-semibold" : "text-[#475569] hover:bg-white/60"
                  }`}
                >
                  {state.isolate ? "Show All" : "Isolate"}
                </button>

                {/* Auto Rotate Toggle */}
                <button
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, rotate: !prev.rotate }))}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                    state.rotate ? "bg-[#E3202B] text-white font-semibold" : "text-[#475569] hover:bg-white/60"
                  }`}
                >
                  {state.rotate ? "Pause ⏸" : "Rotate 360°"}
                </button>

                {/* Explode Separator Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    setState((prev) => ({ ...prev, explode: prev.explode > 0 ? 0 : 0.45 }))
                  }
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                    state.explode > 0 ? "bg-[#E3202B] text-white font-semibold" : "text-[#475569] hover:bg-white/60"
                  }`}
                >
                  {state.explode > 0 ? "Assembled" : "Explode"}
                </button>

                <span className="w-px h-4 bg-slate-300 mx-1" />

                {/* Explicit Zoom +/- Controls (wheel scrolls page cleanly) */}
                <button
                  type="button"
                  onClick={() => setZoomCommand((z) => ({ dir: 1, seq: (z?.seq || 0) + 1 }))}
                  className="px-2.5 py-1 rounded-full text-xs font-bold text-[#1D1F22] hover:bg-white/80 cursor-pointer"
                  title="Zoom in"
                  aria-label="Zoom in"
                >
                  Zoom +
                </button>
                <button
                  type="button"
                  onClick={() => setZoomCommand((z) => ({ dir: -1, seq: (z?.seq || 0) + 1 }))}
                  className="px-2.5 py-1 rounded-full text-xs font-bold text-[#1D1F22] hover:bg-white/80 cursor-pointer"
                  title="Zoom out"
                  aria-label="Zoom out"
                >
                  Zoom −
                </button>

                <span className="w-px h-4 bg-slate-300 mx-1" />

                {/* Reset Camera Button */}
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-2.5 py-1 text-slate-500 hover:text-[#1D1F22] text-[11px] font-semibold cursor-pointer"
                >
                  Reset
                </button>
              </div>

              {/* Explode Anatomy & Skin Opacity Sliders */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <div className="flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] text-[#475569]">
                  <span className="font-semibold text-[#1D1F22]">Explode Parts</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(state.explode * 100)}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        explode: Number(e.target.value) / 100,
                        view: Number(e.target.value) > 80 ? "front" : prev.view,
                        rotate: false,
                      }))
                    }
                    className="w-28 accent-[#E3202B] cursor-pointer"
                    aria-label="Explode anatomy parts"
                  />
                  <span className="font-mono text-[10px] text-[#64748B] w-8 text-right">
                    {Math.round(state.explode * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] text-[#475569]">
                  <span className="font-semibold text-[#1D1F22]">X-Ray / Skin Opacity</span>
                  <input
                    type="range"
                    min={10}
                    max={95}
                    value={Math.round((state.skinOpacity ?? 0.65) * 100)}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        skinOpacity: Number(e.target.value) / 100,
                        visible: prev.visible.includes("integumentary")
                          ? prev.visible
                          : ["integumentary", ...prev.visible],
                      }))
                    }
                    className="w-28 accent-[#E3202B] cursor-pointer"
                    aria-label="Skin opacity"
                  />
                  <span className="font-mono text-[10px] text-[#64748B] w-8 text-right">
                    {Math.round((state.skinOpacity ?? 0.65) * 100)}%
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-[#94A3B8] text-center">
                Drag to orbit 360° · Use Zoom + / − or Ctrl+Scroll to zoom · Normal scroll moves page · Click any structure to break down sub-parts
              </p>
            </div>
          </div>

          {/* ============ PART BREAKDOWN & VICE-VERSA INSPECTOR DRAWER (ON SELECTION ONLY) ============ */}
          {inspectorOpen && selectedParts.length > 0 && primarySelectedPart && (
            <aside className="mt-4 lg:mt-0 lg:absolute lg:top-20 lg:right-5 lg:w-[340px] bg-white/95 backdrop-blur-md rounded-[26px] p-5 border border-slate-200 shadow-2xl z-30 max-h-[540px] flex flex-col gap-3.5 animate-in fade-in slide-in-from-right-4 duration-200">
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ background: selectedSystemMeta?.color || "#E3202B" }}
                    />
                    <span className="text-[10px] font-mono uppercase font-bold text-[#E3202B] tracking-wider truncate">
                      {selectedSystemMeta?.name || primarySelectedPart.system}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#1D1F22] leading-snug mt-0.5">
                    {selectedConcept?.name || primarySelectedPart.name}
                  </h3>
                  <p className="text-[10px] font-mono text-[#94A3B8] mt-0.5">
                    {selectedRegistryEntry?.sourceStructureId || primarySelectedPart.conceptId} · {selectedParts.length}{" "}
                    {selectedParts.length === 1 ? "modeled part" : "modeled parts"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectorOpen(false)}
                  className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center text-xs font-bold flex-shrink-0 cursor-pointer"
                  aria-label="Close breakdown inspector"
                >
                  ✕
                </button>
              </div>

              <div className="overflow-y-auto pr-1 space-y-3.5 flex-1">
                {/* Anatomical Description */}
                <p className="text-xs text-[#475569] leading-relaxed bg-[#F8FAFC] p-3 rounded-xl border border-slate-100">
                  {getStructureExplanation(
                    selectedConcept?.name || primarySelectedPart.name,
                    primarySelectedPart.system
                  )}
                </p>

                {/* Vice-Versa: Sub-Part -> Parent Concept */}
                {parentConcept && selectedParts.length === 1 && parentConcept.elements.length > 1 && (
                  <button
                    type="button"
                    onClick={() => selectSearchConcept(parentConcept)}
                    className="w-full text-left p-2.5 rounded-xl bg-rose-50/70 hover:bg-rose-100/70 border border-rose-200/80 transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-[9.5px] font-mono uppercase text-[#E3202B] font-bold block">
                        Parent Structure (Expand)
                      </span>
                      <span className="text-xs font-bold text-[#1D1F22] truncate block">
                        {parentConcept.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-semibold text-[#E3202B] flex-shrink-0">
                      {parentConcept.elements.length} parts ↑
                    </span>
                  </button>
                )}

                {/* Break Down Into Sub-Parts */}
                {subPartsBreakdown.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#64748B] font-bold block">
                      {selectedParts.length > 1
                        ? `Sub-Parts Breakdown (${subPartsBreakdown.length})`
                        : `Related Parts in Concept (${subPartsBreakdown.length})`}
                    </span>
                    <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                      {subPartsBreakdown.slice(0, 60).map((sub) => {
                        const isActiveSub = state.selected.length === 1 && state.selected[0] === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => handleSelectPart(sub.id)}
                            className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-all cursor-pointer ${
                              isActiveSub
                                ? "bg-[#1D1F22] text-white border-[#1D1F22] font-semibold"
                                : "bg-white hover:bg-slate-50 text-[#1D1F22] border-slate-200/80"
                            }`}
                          >
                            <span className="truncate">{sub.name}</span>
                            <span className={`text-[10px] font-mono flex-shrink-0 ${isActiveSub ? "text-rose-300" : "text-[#94A3B8]"}`}>
                              →
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Deeper System Structures */}
                {relatedSystemParts.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#64748B] font-bold block">
                      More in {selectedSystemMeta?.name || primarySelectedPart.system}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {relatedSystemParts.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => handleSelectPart(rel.id)}
                          className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-rose-50 hover:text-[#E3202B] text-[11px] font-medium text-[#475569] transition-colors cursor-pointer truncate max-w-[150px]"
                        >
                          {rel.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Inspector Actions */}
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      isolate: !prev.isolate,
                      explode: 0,
                    }))
                  }
                  className={`flex-1 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    state.isolate
                      ? "bg-[#E3202B] text-white"
                      : "bg-[#1D1F22] text-white hover:bg-black"
                  }`}
                >
                  {state.isolate ? "Show Surrounding" : "Isolate Structure"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setState((prev) => ({ ...prev, selected: [], isolate: false }));
                    setSelectedConcept(null);
                    setInspectorOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-full border border-slate-200 text-xs font-semibold text-[#64748B] hover:text-[#1D1F22] cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </aside>
          )}

        </div>

      </main>
    </div>
  );
}
