"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Layers,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Eye,
  Expand,
  X,
  ChevronRight,
  ArrowUpRight,
  Sparkles,
  Stethoscope,
  SlidersHorizontal,
} from "lucide-react";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import AiAssistantDrawer from "@/components/ai/AiAssistantDrawer";
import { getSession, saveSession, UserProfile } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";
import { getLatestHealthReport, PatientHealthReport } from "@/lib/patientStore";
import {
  CLINICAL_DEFAULT_VISIBLE,
  SYSTEMS,
  buildAnatomicalRegistry,
  getStructureExplanation,
  isPartCompatibleWithSex,
  type AgeGroup,
  type Atlas,
  type BodySex,
  type Concept,
  type Part,
  type SceneState,
  type SystemId,
  type View,
} from "@/components/anatomy/anatomy";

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
  shortLabel: string;
  system: SystemId;
  systemName: string;
  color: string;
  badge: string;
  description: string;
  clinicalSignificance: string;
  biomarkers: BiomarkerItem[];
  careRecommendation: string;
}

const ORGAN_DATABASE: Record<string, OrganDetail> = {
  shoulder: {
    id: "NODE R-SHLD-409",
    key: "shoulder",
    conceptQuery: "intrinsic muscle of shoulder",
    name: "Right Shoulder (Deltoid & Rotator Cuff)",
    shortLabel: "Shoulder",
    system: "muscular",
    systemName: "Musculoskeletal System",
    color: "#E3202B",
    badge: "Mobility & Posture",
    description:
      "Multi-axial glenohumeral ball-and-socket joint stabilized by the rotator cuff muscles and tendons.",
    clinicalSignificance:
      "Common site of desk-strain impingement, trigger points, and posture-induced tendon tension.",
    biomarkers: [
      { label: "Range of Motion", value: "85% (Preserved)", status: "optimal" },
      { label: "Strain Risk", value: "Desk posture watch", status: "watch" },
      { label: "Joint Recovery", value: "Localized support", status: "optimal" },
    ],
    careRecommendation:
      "Do 3 sets of gentle shoulder-blade squeezes daily, raise your screen to eye level, and rest wrists between typing.",
  },
  back: {
    id: "NODE L-SPN-201",
    key: "back",
    conceptQuery: "lumbar vertebra",
    name: "Lower Back (Lumbar Spine L1–L5)",
    shortLabel: "Spine",
    system: "skeletal",
    systemName: "Skeletal Framework",
    color: "#B49A78",
    badge: "Axial Support",
    description:
      "The five lumbar vertebrae supporting upper-body weight and transferring loads across the pelvis.",
    clinicalSignificance:
      "High-load zone prone to morning stiffness and seated compression if uninterrupted sitting exceeds 45 minutes.",
    biomarkers: [
      { label: "Morning Stiffness", value: "Eases with walking", status: "watch" },
      { label: "Disc Alignment", value: "L4–L5 Balanced", status: "optimal" },
      { label: "Nerve Pathway", value: "Clear", status: "optimal" },
    ],
    careRecommendation:
      "Stand or walk for 3 minutes every 45 minutes and add gentle cat-camel spinal mobility in the morning.",
  },
  heart: {
    id: "NODE HRT-001",
    key: "heart",
    conceptQuery: "heart",
    name: "Cardiovascular Heart & Aorta",
    shortLabel: "Heart",
    system: "cardiac",
    systemName: "Cardiovascular System",
    color: "#DC2626",
    badge: "Stable Rhythm",
    description:
      "Four-chambered muscular pump driving oxygenated blood and nutrients to every organ continuously.",
    clinicalSignificance:
      "Core driver of blood pressure, pulse variability, and long-term vascular endurance.",
    biomarkers: [
      { label: "Resting Heart Rate", value: "72 bpm (Normal)", status: "optimal" },
      { label: "HR Variability", value: "42 ms (Stable)", status: "optimal" },
      { label: "Blood Pressure", value: "120/80 mmHg", status: "optimal" },
    ],
    careRecommendation:
      "Take a 10-minute brisk walk after meals, moderate sodium intake, and aim for 150 minutes of weekly aerobic movement.",
  },
  brain: {
    id: "NODE BRN-101",
    key: "brain",
    conceptQuery: "brain",
    name: "Cerebral Cortex & Nervous System",
    shortLabel: "Brain",
    system: "nervous",
    systemName: "Central Nervous System",
    color: "#D97706",
    badge: "Sleep & Focus",
    description:
      "The neural command center regulating memory, sleep cycles, autonomic reflexes, and stress recovery.",
    clinicalSignificance:
      "Coordinates circadian rhythm, cortisol recovery overnight, and focus throughout the day.",
    biomarkers: [
      { label: "Sleep Duration", value: "7.2 hrs (Consistent)", status: "optimal" },
      { label: "REM Architecture", value: "22% total sleep", status: "optimal" },
      { label: "Stress Index", value: "Low", status: "optimal" },
    ],
    careRecommendation:
      "Dim screens 45 minutes before bed, get 15 minutes of morning daylight, and practice slow nasal breathing.",
  },
  lungs: {
    id: "NODE LNG-301",
    key: "lungs",
    conceptQuery: "lung",
    name: "Pulmonary Lungs & Bronchial Tree",
    shortLabel: "Lungs",
    system: "respiratory",
    systemName: "Respiratory System",
    color: "#0284C7",
    badge: "Oxygen Exchange",
    description:
      "Spongy paired organs delivering oxygen to the bloodstream and clearing carbon dioxide with every breath.",
    clinicalSignificance:
      "Directly shapes blood oxygen saturation (SpO2), stamina, and respiratory recovery.",
    biomarkers: [
      { label: "Blood Oxygen (SpO2)", value: "98.9% (Optimal)", status: "optimal" },
      { label: "Resp Rate", value: "14 breaths/min", status: "optimal" },
      { label: "Airway Flow", value: "Preserved", status: "optimal" },
    ],
    careRecommendation:
      "Practice slow diaphragmatic breathing, stay hydrated, and avoid heavy outdoor exertion during poor AQI hours.",
  },
  metabolic: {
    id: "NODE MET-501",
    key: "metabolic",
    conceptQuery: "liver",
    name: "Metabolic Viscera (Liver & Pancreas)",
    shortLabel: "Liver",
    system: "digestive",
    systemName: "Metabolic & Digestive",
    color: "#B45309",
    badge: "Glucose & Energy",
    description:
      "Central metabolic hub balancing blood sugar, glycogen storage, lipid processing, and digestion.",
    clinicalSignificance:
      "Key driver of insulin sensitivity, steady post-meal energy, and hepatic wellness.",
    biomarkers: [
      { label: "HbA1c Estimate", value: "5.9% (Watch)", status: "watch" },
      { label: "Fasting Glucose", value: "94 mg/dL (Normal)", status: "optimal" },
      { label: "Liver Enzymes", value: "Healthy range", status: "optimal" },
    ],
    careRecommendation:
      "Start meals with fiber-rich vegetables before carbs and keep a consistent 12-hour overnight fasting window.",
  },
  vascular: {
    id: "NODE VAS-701",
    key: "vascular",
    conceptQuery: "artery",
    name: "Arterial Vasculature",
    shortLabel: "Vessels",
    system: "arterial",
    systemName: "Arterial Vasculature",
    color: "#EF4444",
    badge: "Circulation",
    description:
      "High-pressure network carrying oxygen-rich blood from the heart to tissues throughout the body.",
    clinicalSignificance:
      "Vessel elasticity and hydration directly support healthy blood pressure and tissue perfusion.",
    biomarkers: [
      { label: "Vessel Elasticity", value: "7.1 m/s (Optimal)", status: "optimal" },
      { label: "Capillary Refill", value: "< 2 sec", status: "optimal" },
      { label: "Flow Balance", value: "Normal", status: "optimal" },
    ],
    careRecommendation:
      "Drink ~2.5L of water daily, include omega-3 rich foods, and avoid sitting motionless for long stretches.",
  },
  reproductive: {
    id: "NODE F-REP-540",
    key: "reproductive",
    conceptQuery: "uterus",
    name: "Female Reproductive & Pelvic System",
    shortLabel: "Pelvic",
    system: "reproductive",
    systemName: "Reproductive System",
    color: "#FB7185",
    badge: "Endocrine Axis",
    description:
      "Uterus, ovaries, fallopian tubes, and pelvic structures supporting reproductive and hormonal health.",
    clinicalSignificance:
      "Reflects hormonal cycle balance, iron reserves, and pelvic floor health.",
    biomarkers: [
      { label: "Hormonal Axis", value: "Tracked", status: "optimal" },
      { label: "Iron / Ferritin", value: "Screen annually", status: "watch" },
      { label: "Bone Synergy", value: "Vit D3 + Calcium", status: "optimal" },
    ],
    careRecommendation:
      "Maintain iron- and folate-rich nutrition and keep up with routine annual preventive screenings.",
  },
};

function OrganGlyph({ organKey, className = "w-4 h-4" }: { organKey: string; className?: string }) {
  switch (organKey) {
    case "whole":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="4" r="2" />
          <path d="M12 6v8M8 9h8M9 22l3-8 3 8" />
        </svg>
      );
    case "shoulder":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
          <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
          <circle cx="20" cy="10" r="2" />
        </svg>
      );
    case "back":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 10c.7-.7 1.6-1 2.5-1a3.5 3.5 0 1 0-5 5c0 .9-.3 1.8-1 2.5l-6 6a3.5 3.5 0 0 0-5-5c.7-.7 1-1.6 1-2.5a3.5 3.5 0 0 0 5-5c0-.9.3-1.8 1-2.5l6-6a3.5 3.5 0 0 0 5 5c-.7.7-1 1.6-1 2.5z" />
        </svg>
      );
    case "brain":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.54Z" />
          <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.54Z" />
        </svg>
      );
    case "lungs":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2v20M12 7l-4 4a5 5 0 0 0-1.5 3.5V17a4 4 0 0 0 4 4h1.5M12 7l4 4a5 5 0 0 1 1.5 3.5V17a4 4 0 0 1-4 4H12" />
        </svg>
      );
    case "metabolic":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
    case "vascular":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" />
        </svg>
      );
    case "heart":
    case "reproductive":
    default:
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
      );
  }
}

const LAYER_OPTIONS = ["Surface", "Muscle", "Skeletal", "Organ", "All"] as const;
const VIEW_OPTIONS: { id: View; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "back", label: "Back" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "three-quarter", label: "3/4" },
];

const QUICK_ZONES = [
  { key: "whole", label: "Whole" },
  { key: "heart", label: "Heart" },
  { key: "lungs", label: "Lungs" },
  { key: "brain", label: "Brain" },
  { key: "metabolic", label: "Liver" },
  { key: "shoulder", label: "Shoulder" },
  { key: "back", label: "Spine" },
  { key: "vascular", label: "Vessels" },
];

export default function BodyExplorerPage() {
  const [maleAtlas, setMaleAtlas] = useState<Atlas | null>(null);
  const [femaleAtlas, setFemaleAtlas] = useState<Atlas | null>(null);
  const [state, setState] = useState<SceneState>(initialSceneState);
  const [progress, setProgress] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [activeLayer, setActiveLayer] = useState<(typeof LAYER_OPTIONS)[number]>("Surface");
  const [pregnancyPreset, setPregnancyPreset] = useState(false);
  const [query, setQuery] = useState("");
  const [activeOrganKey, setActiveOrganKey] = useState<string>("whole");
  const [healthReport, setHealthReport] = useState<PatientHealthReport | null>(null);
  const [livePatientRecord, setLivePatientRecord] = useState<{
    bp?: string;
    bmi?: number | null;
    sleepHours?: number | null;
  } | null>(null);
  const [sessionUser, setSessionUser] = useState<UserProfile | null>(null);

  const [selectedConcept, setSelectedConcept] = useState<{ id: string; name: string } | null>(null);
  const [systemsOpen, setSystemsOpen] = useState(false);
  const [subPartsOpen, setSubPartsOpen] = useState(false);
  const [zoomCommand, setZoomCommand] = useState<{ dir: -1 | 1; seq: number } | null>(null);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);

  const selectedSex: BodySex = state.sex || "male";
  const selectedAgeGroup: AgeGroup = state.ageGroup || "young";
  const atlas = selectedSex === "female" ? femaleAtlas : maleAtlas;

  const persistAnatomyProfile = async (nextSex: BodySex, nextAgeGroup?: AgeGroup) => {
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
      // Non-blocking
    }
  };

  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;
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
    });

    (async () => {
      try {
        const sb = getSupabaseClient();
        const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
        const res = await fetch("/api/anatomy-profile", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!cancelled && res.ok) {
          const prof = await res.json();
          if (prof.authenticated && (prof.anatomyProfile === "male" || prof.anatomyProfile === "female")) {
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
        if (!cancelled && uid) {
          const pRes = await fetch(`/api/patient/data?userId=${encodeURIComponent(uid)}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            cache: "no-store",
          });
          const pJson = await pRes.json().catch(() => ({}));
          if (!cancelled && pRes.ok && pJson?.success && pJson?.patient) {
            const pd = pJson.patient;
            const other = (pd.other_details || {}) as Record<string, unknown>;
            setLivePatientRecord({
              bp: pd.bp || undefined,
              bmi: pd.bmi ?? null,
              sleepHours: other.sleep_hours ? Number(other.sleep_hours) : null,
            });
          }
        }
      } catch {
        // Non-blocking
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const existing = selectedSex === "female" ? femaleAtlas : maleAtlas;
    if (existing) return;

    const abort = new AbortController();
    // Phones get the same parts with fewer triangles: about 10 MB instead of 55 MB.
    const phone =
      typeof DecompressionStream !== "undefined" && Math.min(window.screen.width, window.screen.height) < 600;
    const url = `/models/${selectedSex === "female" ? "female-atlas" : "atlas"}${phone ? "-phone" : ""}.json`;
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

  const selectedRegistryEntry = useMemo(() => {
    if (!registryMap || state.selected.length === 0) return null;
    for (const id of state.selected) {
      const entry = registryMap.get(id);
      if (entry) return entry;
    }
    return null;
  }, [registryMap, state.selected]);

  const parentConcept = useMemo<Concept | null>(() => {
    if (!atlas || !primarySelectedPart) return null;
    return (
      atlas.concepts.find((c) => c.id === primarySelectedPart.conceptId) ||
      atlas.concepts.find((c) => c.elements.includes(primarySelectedPart.id)) ||
      null
    );
  }, [atlas, primarySelectedPart]);

  const subPartsBreakdown = useMemo<Part[]>(() => {
    if (selectedParts.length > 1) return selectedParts;
    if (parentConcept) {
      return parentConcept.elements
        .map((id) => partsMap.get(id))
        .filter((p): p is Part => !!p && isPartCompatibleWithSex(p, selectedSex));
    }
    return selectedParts;
  }, [selectedParts, parentConcept, partsMap, selectedSex]);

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
      .slice(0, 12);
  }, [atlas, primarySelectedPart, state.selected, selectedSex]);

  const handleLayerSwitch = (layer: (typeof LAYER_OPTIONS)[number]) => {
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

  const handleSelectOrganPreset = (key: string) => {
    if (key === "whole") {
      setActiveOrganKey("whole");
      handleLayerSwitch("Surface");
      setSelectedConcept(null);
      setSubPartsOpen(false);
      setState((prev) => ({
        ...prev,
        selected: [],
        view: "front",
        isolate: false,
        explode: 0,
        reset: prev.reset + 1,
      }));
      return;
    }

    const organ = ORGAN_DATABASE[key];
    if (!organ) return;

    setActiveOrganKey(key);
    setSubPartsOpen(false);

    if (
      organ.system === "cardiac" ||
      organ.system === "respiratory" ||
      organ.system === "digestive" ||
      organ.system === "nervous" ||
      organ.system === "arterial" ||
      organ.system === "reproductive"
    ) {
      handleLayerSwitch("Organ");
    } else if (organ.system === "muscular") {
      handleLayerSwitch("Muscle");
    } else if (organ.system === "skeletal") {
      handleLayerSwitch("Skeletal");
    }

    if (atlas) {
      const match = atlas.concepts.find((c) =>
        c.name.toLowerCase().includes(organ.conceptQuery.toLowerCase())
      );
      if (match) {
        setSelectedConcept({ id: match.id, name: match.name });
        setState((prev) => ({
          ...prev,
          selected: match.elements,
          view: key === "back" ? "back" : "front",
          reset: prev.reset + 1,
        }));
      } else {
        setSelectedConcept({ id: organ.id, name: organ.name });
      }
    }
  };

  const handleSelectPart = (id: string, customName?: string) => {
    const part = partsMap.get(id);
    if (!part && !customName) return;

    const resolvedName = part ? part.name : customName || id;
    const lowerName = resolvedName.toLowerCase();

    setSelectedConcept({
      id: part?.conceptId || id,
      name: resolvedName,
    });
    setSubPartsOpen(false);

    const matchedKey = Object.keys(ORGAN_DATABASE).find(
      (k) =>
        lowerName.includes(k) ||
        (part?.system || "").toLowerCase().includes(k) ||
        ORGAN_DATABASE[k].conceptQuery.toLowerCase().includes(lowerName)
    );
    setActiveOrganKey(matchedKey || "custom");

    setState((prev) => ({
      ...prev,
      selected: [id],
      visible:
        part && !prev.visible.includes(part.system)
          ? [...prev.visible, part.system]
          : prev.visible,
    }));
  };

  const setView = (v: View) => {
    setState((prev) => ({ ...prev, view: v, reset: prev.reset + 1, rotate: false }));
  };

  const handleReset = () => {
    setState((prev) => ({
      ...initialSceneState,
      sex: prev.sex,
      ageGroup: prev.ageGroup,
      reset: prev.reset + 1,
    }));
    setSelectedConcept(null);
    setActiveOrganKey("whole");
    setSystemsOpen(false);
    setSubPartsOpen(false);
    setPregnancyPreset(false);
    handleLayerSwitch("Surface");
  };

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
      .slice(0, 12);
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

    const lower = c.name.toLowerCase();
    const matchedKey = Object.keys(ORGAN_DATABASE).find(
      (k) => lower.includes(k) || ORGAN_DATABASE[k].conceptQuery.toLowerCase().includes(lower)
    );
    setActiveOrganKey(matchedKey || "custom");
    setSelectedConcept({ id: c.id, name: c.name });
    setSubPartsOpen(false);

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

  // Enrich active organ details with patient's live health report when available
  const activeOrganDetail: OrganDetail | null = useMemo(() => {
    if (activeOrganKey === "whole" || activeOrganKey === "custom") return null;
    const base = ORGAN_DATABASE[activeOrganKey];
    if (!base) return null;

    const enriched: OrganDetail = { ...base, biomarkers: [...base.biomarkers] };
    if (selectedAgeGroup === "senior") {
      enriched.biomarkers = [
        ...enriched.biomarkers.slice(0, 2),
        { label: "Age Focus (55+)", value: "Bone & vascular care", status: "watch" },
      ];
    } else if (selectedAgeGroup === "child") {
      enriched.biomarkers = [
        ...enriched.biomarkers.slice(0, 2),
        { label: "Age Focus (2–15)", value: "Growth baseline", status: "optimal" },
      ];
    }

    if (!healthReport) return enriched;
    if (enriched.key === "heart" || enriched.key === "vascular") {
      const bpStatus: BiomarkerItem["status"] =
        healthReport.bpCategory === "Normal"
          ? "optimal"
          : healthReport.bpCategory === "Elevated"
          ? "watch"
          : "attention";
      return {
        ...enriched,
        badge: `BP ${healthReport.systolicBp}/${healthReport.diastolicBp} · ${healthReport.bpCategory}`,
        biomarkers: [
          {
            label: "Your Blood Pressure",
            value: `${healthReport.systolicBp}/${healthReport.diastolicBp} mmHg`,
            status: bpStatus,
          },
          ...enriched.biomarkers.slice(1),
        ],
        careRecommendation: healthReport.recommendations[1] || enriched.careRecommendation,
      };
    }
    if (enriched.key === "metabolic" && healthReport.bloodSugar) {
      const sugarStatus: BiomarkerItem["status"] =
        healthReport.sugarCategory === "Normal"
          ? "optimal"
          : healthReport.sugarCategory === "Borderline"
          ? "watch"
          : "attention";
      return {
        ...enriched,
        badge: `${healthReport.sugarType} ${healthReport.bloodSugar} mg/dL`,
        biomarkers: [
          {
            label: `Your ${healthReport.sugarType} Sugar`,
            value: `${healthReport.bloodSugar} mg/dL (${healthReport.sugarCategory})`,
            status: sugarStatus,
          },
          {
            label: "BMI & Diet",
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
        badge: `Sleep · ${healthReport.sleepHours} hrs`,
        biomarkers: [
          {
            label: "Your Sleep",
            value: `${healthReport.sleepHours} hrs / night`,
            status: healthReport.sleepHours >= 7 ? "optimal" : "watch",
          },
          ...enriched.biomarkers.slice(1),
        ],
      };
    }
    return enriched;
  }, [activeOrganKey, selectedAgeGroup, healthReport]);

  const hasSelection = Boolean(selectedConcept || (selectedParts.length > 0 && primarySelectedPart));
  const visibleQuickZones = useMemo(
    () =>
      selectedSex === "female"
        ? [...QUICK_ZONES, { key: "reproductive", label: "Pelvic" }]
        : QUICK_ZONES,
    [selectedSex]
  );

  const lockPatientSex =
    sessionUser?.role !== "doctor" &&
    sessionUser?.role !== "admin" &&
    Boolean(
      sessionUser?.anatomyProfile ||
        sessionUser?.gender?.toLowerCase() === "male" ||
        sessionUser?.gender?.toLowerCase() === "female"
    );

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-14">
      <PatientNavbar activeTab="body-explorer" />

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-5">
        {/* Compact Page Header */}
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-1"
        >
          <div>
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              3D Body Explorer
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-0.5">
              Tap any organ or region to see how it works and explore layers in 3D.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {lockPatientSex ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200/80 text-xs font-semibold text-[#1D1F22] shadow-2xs capitalize">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>{selectedSex} Model</span>
              </div>
            ) : (
              <div className="inline-flex items-center bg-white p-1 rounded-full border border-slate-200/80 shadow-2xs text-xs font-semibold">
                {(["male", "female"] as BodySex[]).map((sexOpt) => {
                  const active = selectedSex === sexOpt;
                  return (
                    <button
                      key={sexOpt}
                      type="button"
                      suppressHydrationWarning
                      onClick={() => {
                        if (sexOpt === "male") setPregnancyPreset(false);
                        setState((prev) => {
                          const nextVisible =
                            sexOpt === "female" && (activeLayer === "All" || activeLayer === "Organ")
                              ? Array.from(new Set([...prev.visible, "reproductive" as SystemId]))
                              : sexOpt === "male"
                              ? prev.visible.filter((v) => v !== "reproductive" && v !== "pregnancy")
                              : prev.visible.filter((v) => v !== "pregnancy");
                          return {
                            ...prev,
                            sex: sexOpt,
                            visible: nextVisible,
                            selected: [],
                            isolate: false,
                            reset: prev.reset + 1,
                          };
                        });
                        persistAnatomyProfile(sexOpt, selectedAgeGroup);
                      }}
                      className={`relative px-3.5 py-1 rounded-full capitalize transition-colors cursor-pointer ${
                        active ? "text-white" : "text-[#586577] hover:text-[#1D1F22]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="be-sex-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[#1D1F22]"
                        />
                      )}
                      <span className="relative z-10">{sexOpt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <select
              aria-label="Age group"
              suppressHydrationWarning
              value={selectedAgeGroup}
              onChange={(e) => {
                const nextAge = e.target.value as AgeGroup;
                setState((prev) => ({ ...prev, ageGroup: nextAge }));
                persistAnatomyProfile(selectedSex, nextAge);
              }}
              className="bg-white border border-slate-200/80 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#1D1F22] shadow-2xs cursor-pointer focus:outline-none focus:border-[#E3202B] transition-colors"
            >
              <option value="child">Age 2–15</option>
              <option value="young">Age 18–34</option>
              <option value="adult">Age 35–54</option>
              <option value="senior">Age 55+</option>
            </select>
          </div>
        </motion.header>

        {/* Main 2-Column Interactive Studio */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
          {/* LEFT: 3D Spatial Studio Card */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="relative bg-white rounded-[28px] border border-slate-200/80 shadow-[0_10px_32px_rgba(29,31,34,0.04)] p-4 sm:p-5 flex flex-col gap-3"
          >
            {/* Single Clean Top Command Bar: Underlined Layer Tabs + Systems Popover + Search */}
            <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
              {/* Underlined Architectural Layer Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto scrollbar-none -mb-2.5 pb-0.5">
                {LAYER_OPTIONS.map((layer) => {
                  const active = activeLayer === layer;
                  return (
                    <button
                      key={layer}
                      type="button"
                      suppressHydrationWarning
                      onClick={() => handleLayerSwitch(layer)}
                      className={`relative pointer-coarse:min-w-11 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active ? "text-[#C8161F] font-semibold" : "text-[#586577] hover:text-[#1D1F22]"
                      }`}
                    >
                      <span>{layer === "Organ" ? "Organs" : layer}</span>
                      {active && (
                        <motion.span
                          layoutId="be-layer-line"
                          transition={{ type: "spring", stiffness: 450, damping: 34 }}
                          className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-[#E3202B]"
                        />
                      )}
                    </button>
                  );
                })}
                {selectedSex === "female" && (
                  <button
                    type="button"
                    suppressHydrationWarning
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
                    className={`relative pointer-coarse:min-w-11 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      pregnancyPreset
                        ? "text-pink-600 font-semibold"
                        : "text-[#586577] hover:text-pink-600"
                    }`}
                  >
                    <span>Pregnancy</span>
                    {pregnancyPreset && (
                      <span className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-pink-600" />
                    )}
                  </button>
                )}
              </div>

              {/* Right: Search + Systems Popover Trigger */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-[#586577] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Find organ, bone, muscle…"
                    suppressHydrationWarning
                    className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-[#1D1F22] placeholder:text-[#586577] focus:bg-white focus:outline-none focus:border-[#E3202B] transition-all"
                  />
                  {query && (
                    <button
                      type="button"
                      suppressHydrationWarning
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#586577] hover:text-[#1D1F22] p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <AnimatePresence>
                    {searchResults.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.98 }}
                        transition={{ duration: 0.16 }}
                        className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 max-h-64 overflow-y-auto divide-y divide-slate-100"
                      >
                        {searchResults.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => selectSearchConcept(c)}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-rose-50/70 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                          >
                            <span className="font-medium text-[#1D1F22] truncate">{c.name}</span>
                            <span className="text-[11px] font-mono text-[#586577] flex-shrink-0">
                              {c.elements.length}
                            </span>
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={() => setSystemsOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex-shrink-0 ${
                    systemsOpen
                      ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                      : "bg-slate-50 text-[#1D1F22] border-slate-200/80 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Systems</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-md text-[11px] font-mono ${
                      systemsOpen ? "bg-white/20 text-white" : "bg-white text-[#586577] border border-slate-200/70"
                    }`}
                  >
                    {state.visible.length}
                  </span>
                </button>
              </div>

              {/* Floating Frosted-Glass Systems Popover (no layout shift) */}
              <AnimatePresence>
                {systemsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute right-0 top-full mt-2 z-40 w-full sm:w-[430px] p-4 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200 shadow-2xl space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1D1F22]">
                        Body Systems
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px]">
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
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-[#1D1F22] cursor-pointer transition-colors"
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
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-[#586577] hover:text-[#1D1F22] cursor-pointer transition-colors"
                        >
                          Hide all
                        </button>
                        <button
                          type="button"
                          onClick={() => setSystemsOpen(false)}
                          aria-label="Close systems panel"
                          className="w-6 h-6 rounded-lg hover:bg-slate-100 flex items-center justify-center text-[#586577] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
                      {activeSystems.map((sys) => {
                        const isEnabled = state.visible.includes(sys.id);
                        return (
                          <div
                            key={sys.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-all ${
                              isEnabled
                                ? "bg-white border-slate-200 shadow-2xs"
                                : "bg-slate-50 border-slate-200/50 opacity-60"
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
                              <span className="font-medium text-[#1D1F22] truncate">{sys.name}</span>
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
                              className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono font-semibold flex-shrink-0 cursor-pointer ${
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
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* 3D WebGL Viewport with Floating Left Organ Dock */}
            <div className="relative w-full h-[clamp(320px,70svh,460px)] sm:h-[clamp(320px,75svh,560px)] lg:h-[clamp(420px,80svh,620px)] rounded-2xl overflow-hidden bg-[radial-gradient(circle_at_55%_45%,rgba(241,245,249,0.95)_0%,rgba(248,250,252,0.5)_65%,transparent_100%)] border border-slate-100">
              {loadError ? (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center">
                  <p className="text-sm font-semibold text-[#1D1F22]">3D Viewer Unavailable</p>
                  <p className="text-xs text-[#586577] mt-1 max-w-sm">{loadError}</p>
                </div>
              ) : atlas ? (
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
                <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                  <div className="w-8 h-8 rounded-full border-2 border-[#E3202B]/25 border-t-[#E3202B] animate-spin mb-3" />
                  <p className="text-xs font-semibold text-[#1D1F22]">Loading 3D Body Model…</p>
                </div>
              )}

              {/* Subtle Streaming Progress Bar */}
              <AnimatePresence>
                {atlas && progress > 0 && progress < 100 && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute top-0 left-0 right-0 h-0.5 bg-slate-100 z-20"
                  >
                    <motion.div
                      className="h-full bg-[#E3202B]"
                      animate={{ width: `${progress}%` }}
                      transition={{ ease: "easeOut", duration: 0.25 }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Desktop Floating Left Organ Dock */}
              <div className="hidden md:flex flex-col gap-1 absolute left-3 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-2xl bg-white/88 backdrop-blur-xl border border-slate-200/80 shadow-[0_10px_28px_rgba(15,23,42,0.08)]">
                {visibleQuickZones.map((zone) => {
                  const active = activeOrganKey === zone.key;
                  return (
                    <motion.button
                      key={zone.key}
                      type="button"
                      whileHover={{ x: 2 }}
                      whileTap={{ scale: 0.96 }}
                      suppressHydrationWarning
                      onClick={() => handleSelectOrganPreset(zone.key)}
                      className={`relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
                        active ? "text-white font-semibold" : "text-[#475569] hover:text-[#1D1F22] hover:bg-slate-100/70"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="be-zone-rail"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className={`absolute inset-0 rounded-xl shadow-xs ${
                            zone.key === "whole" ? "bg-[#1D1F22]" : "bg-[#E3202B]"
                          }`}
                        />
                      )}
                      <OrganGlyph organKey={zone.key} className="w-3.5 h-3.5 relative z-10 flex-shrink-0" />
                      <span className="relative z-10">{zone.label}</span>
                    </motion.button>
                  );
                })}
              </div>

              {/* Mobile Compact Horizontal Organ Bar */}
              <div className="flex md:hidden items-center gap-1.5 absolute top-2 inset-x-2 z-20 overflow-x-auto overscroll-x-contain no-scrollbar">
                {visibleQuickZones.map((zone) => {
                  const active = activeOrganKey === zone.key;
                  return (
                    <button
                      key={zone.key}
                      type="button"
                      suppressHydrationWarning
                      onClick={() => handleSelectOrganPreset(zone.key)}
                      className={`flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border backdrop-blur-md transition-colors cursor-pointer ${
                        active
                          ? zone.key === "whole"
                            ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                            : "bg-[#E3202B] text-white border-[#E3202B]"
                          : "bg-white/90 border-slate-200/80 text-[#475569]"
                      }`}
                    >
                      <OrganGlyph organKey={zone.key} className="w-3 h-3" />
                      <span>{zone.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Top-Right Compact Camera Tools */}
              <div className="absolute top-15 md:top-3 right-2 md:right-3 z-20 flex flex-col md:flex-row items-center md:gap-1 p-1 rounded-xl bg-white/88 backdrop-blur-xl border border-slate-200/80 shadow-xs">
                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={() => setZoomCommand((z) => ({ dir: 1, seq: (z?.seq || 0) + 1 }))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#1D1F22] hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Zoom in"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={() => setZoomCommand((z) => ({ dir: -1, seq: (z?.seq || 0) + 1 }))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#1D1F22] hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Zoom out"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="h-px w-4 md:w-px md:h-4 bg-slate-200" />
                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={() => setState((prev) => ({ ...prev, rotate: !prev.rotate }))}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    state.rotate
                      ? "bg-[#E3202B] text-white"
                      : "text-[#1D1F22] hover:bg-slate-100"
                  }`}
                  title={state.rotate ? "Pause 360° rotation" : "Auto-rotate 360°"}
                  aria-label="Toggle auto rotate"
                >
                  <RotateCw className={`w-3.5 h-3.5 ${state.rotate ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={handleReset}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#586577] hover:text-[#1D1F22] hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Reset view"
                  aria-label="Reset view"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Isolated Active Banner */}
              <AnimatePresence>
                {state.isolate && (
                  <motion.button
                    type="button"
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                    onClick={() => setState((prev) => ({ ...prev, isolate: false }))}
                    className="absolute top-15 left-2 md:top-3 md:left-1/2 md:-translate-x-1/2 z-20 bg-[#1D1F22]/95 backdrop-blur-md hover:bg-black text-white px-3.5 py-1.5 rounded-full text-[11px] font-semibold shadow-md flex items-center gap-2 cursor-pointer"
                  >
                    <span className="truncate max-w-[180px]">
                      Isolated: {selectedConcept?.name || "Part"}
                    </span>
                    <span className="text-rose-300">Show All ✕</span>
                  </motion.button>
                )}
              </AnimatePresence>

              {/* Floating Bottom Camera Views + Quick Actions Bar */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[95%] overflow-x-auto scrollbar-none">
                <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white/90 backdrop-blur-xl border border-slate-200/85 shadow-sm text-xs font-medium whitespace-nowrap">
                  {VIEW_OPTIONS.map((v) => {
                    const active = state.view === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        suppressHydrationWarning
                        onClick={() => setView(v.id)}
                        className={`relative pointer-coarse:min-w-11 px-2.5 py-1 rounded-xl transition-colors cursor-pointer ${
                          active ? "text-white font-semibold" : "text-[#475569] hover:text-[#1D1F22]"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="be-view-pill"
                            transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-xl bg-[#1D1F22]"
                          />
                        )}
                        <span className="relative z-10">{v.label}</span>
                      </button>
                    );
                  })}

                  <span className="w-px h-4 bg-slate-200 mx-0.5" />

                  <button
                    type="button"
                    suppressHydrationWarning
                    disabled={state.selected.length === 0}
                    onClick={() => setState((prev) => ({ ...prev, isolate: !prev.isolate }))}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
                      state.isolate
                        ? "bg-[#E3202B] text-white font-semibold"
                        : "text-[#475569] hover:bg-slate-100"
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>{state.isolate ? "Show All" : "Isolate"}</span>
                  </button>

                  <button
                    type="button"
                    suppressHydrationWarning
                    onClick={() =>
                      setState((prev) => ({ ...prev, explode: prev.explode > 0 ? 0 : 0.45 }))
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl transition-colors cursor-pointer ${
                      state.explode > 0
                        ? "bg-[#E3202B] text-white font-semibold"
                        : "text-[#475569] hover:bg-slate-100"
                    }`}
                  >
                    <Expand className="w-3 h-3" />
                    <span>{state.explode > 0 ? "Assemble" : "Explode"}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Clean Adjustments Strip (Explode + X-Ray Opacity) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 px-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2.5 text-xs text-[#475569]">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#586577]" />
                  <span className="font-medium text-[#1D1F22]">Explode</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(state.explode * 100)}
                    suppressHydrationWarning
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        explode: Number(e.target.value) / 100,
                        view: Number(e.target.value) > 80 ? "front" : prev.view,
                        rotate: false,
                      }))
                    }
                    className="w-24 pointer-coarse:h-11 accent-[#E3202B] cursor-pointer"
                    aria-label="Explode anatomy parts"
                  />
                  <span className="font-mono text-[11px] text-[#586577] w-8">
                    {Math.round(state.explode * 100)}%
                  </span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-[#475569]">
                  <span className="font-medium text-[#1D1F22]">X-Ray Skin</span>
                  <input
                    type="range"
                    min={10}
                    max={95}
                    value={Math.round((state.skinOpacity ?? 0.65) * 100)}
                    suppressHydrationWarning
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        skinOpacity: Number(e.target.value) / 100,
                        visible: prev.visible.includes("integumentary")
                          ? prev.visible
                          : ["integumentary", ...prev.visible],
                      }))
                    }
                    className="w-24 pointer-coarse:h-11 accent-[#E3202B] cursor-pointer"
                    aria-label="Skin opacity"
                  />
                  <span className="font-mono text-[11px] text-[#586577] w-8">
                    {Math.round((state.skinOpacity ?? 0.65) * 100)}%
                  </span>
                </label>
              </div>

              <p className="text-[11px] text-[#586577]">
                Drag to rotate · Ctrl+Scroll or +/− to zoom
              </p>
            </div>
          </motion.section>

          {/* RIGHT: Animated Structure & Health Guide Panel */}
          <aside className="lg:sticky lg:top-24">
            <AnimatePresence mode="wait">
              {hasSelection ? (
                <motion.div
                  key={selectedConcept?.id || activeOrganKey}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-white rounded-[28px] border border-slate-200/80 shadow-[0_10px_32px_rgba(29,31,34,0.04)] p-5 space-y-4"
                >
                  {/* Structure Header */}
                  <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{
                            background:
                              selectedSystemMeta?.color ||
                              activeOrganDetail?.color ||
                              "#E3202B",
                          }}
                        />
                        <span className="text-[11px] font-semibold text-[#586577] truncate">
                          {selectedSystemMeta?.name ||
                            activeOrganDetail?.systemName ||
                            "Anatomical Structure"}
                        </span>
                      </div>
                      <h2
                        className="text-lg font-semibold text-[#1D1F22] leading-snug mt-1"
                        style={{ fontFamily: "'Inter Tight', sans-serif" }}
                      >
                        {selectedConcept?.name || activeOrganDetail?.name}
                      </h2>
                      {selectedParts.length > 0 && (
                        <p className="text-[11px] text-[#586577] mt-0.5">
                          {selectedRegistryEntry?.sourceStructureId || primarySelectedPart?.conceptId} ·{" "}
                          {selectedParts.length}{" "}
                          {selectedParts.length === 1 ? "part selected" : "parts selected"}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      suppressHydrationWarning
                      onClick={() => {
                        setState((prev) => ({ ...prev, selected: [], isolate: false }));
                        setSelectedConcept(null);
                        setActiveOrganKey("whole");
                      }}
                      className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-[#475569] flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
                      aria-label="Clear selection"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Plain-language Overview */}
                  <p className="text-xs sm:text-[13px] text-[#475569] leading-relaxed">
                    {primarySelectedPart
                      ? getStructureExplanation(
                          selectedConcept?.name || primarySelectedPart.name,
                          primarySelectedPart.system
                        )
                      : activeOrganDetail?.description}
                  </p>

                  {/* Personal Health Context (when matched to a clinical zone) */}
                  {activeOrganDetail && (
                    <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#1D1F22] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#E3202B]" />
                          Health Context
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[#475569]">
                          {activeOrganDetail.badge}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {activeOrganDetail.biomarkers.map((b) => (
                          <div
                            key={b.label}
                            className="flex items-center justify-between gap-2 text-xs bg-white px-3 py-2 rounded-xl border border-slate-100"
                          >
                            <span className="text-[#586577]">{b.label}</span>
                            <span className="font-semibold text-[#1D1F22] flex items-center gap-1.5">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  b.status === "optimal"
                                    ? "bg-emerald-500"
                                    : b.status === "watch"
                                    ? "bg-amber-500"
                                    : "bg-[#E3202B]"
                                }`}
                              />
                              {b.value}
                            </span>
                          </div>
                        ))}
                      </div>

                      <p className="text-[11.5px] text-[#475569] leading-relaxed pt-0.5">
                        <strong className="text-[#1D1F22]">Care tip:</strong>{" "}
                        {activeOrganDetail.careRecommendation}
                      </p>
                    </div>
                  )}

                  {/* Parent Structure Expansion */}
                  {parentConcept && selectedParts.length === 1 && parentConcept.elements.length > 1 && (
                    <button
                      type="button"
                      onClick={() => selectSearchConcept(parentConcept)}
                      className="w-full text-left p-3 rounded-2xl bg-rose-50/70 hover:bg-rose-100/70 border border-rose-200/70 transition-colors cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[11px] uppercase font-semibold text-[#C8161F] block">
                          Parent Group
                        </span>
                        <span className="text-xs font-semibold text-[#1D1F22] truncate block">
                          {parentConcept.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-[#C8161F] flex-shrink-0">
                        {parentConcept.elements.length} parts ↑
                      </span>
                    </button>
                  )}

                  {/* Collapsible Sub-Parts & Related Structures */}
                  {(subPartsBreakdown.length > 1 || relatedSystemParts.length > 0) && (
                    <div className="border-t border-slate-100 pt-3 space-y-2.5">
                      <button
                        type="button"
                        onClick={() => setSubPartsOpen((v) => !v)}
                        className="w-full flex items-center justify-between text-xs font-semibold text-[#1D1F22] cursor-pointer hover:text-[#E3202B] transition-colors"
                      >
                        <span>
                          Explore Sub-parts &amp; Nearby (
                          {subPartsBreakdown.length > 1
                            ? subPartsBreakdown.length
                            : relatedSystemParts.length}
                          )
                        </span>
                        <ChevronRight
                          className={`w-4 h-4 transition-transform duration-200 ${
                            subPartsOpen ? "rotate-90" : ""
                          }`}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {subPartsOpen && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden space-y-3"
                          >
                            {subPartsBreakdown.length > 1 && (
                              <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                                {subPartsBreakdown.slice(0, 40).map((sub) => {
                                  const isActiveSub =
                                    state.selected.length === 1 && state.selected[0] === sub.id;
                                  return (
                                    <button
                                      key={sub.id}
                                      type="button"
                                      onClick={() => handleSelectPart(sub.id)}
                                      className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                        isActiveSub
                                          ? "bg-[#1D1F22] text-white border-[#1D1F22] font-semibold"
                                          : "bg-slate-50 hover:bg-slate-100 text-[#1D1F22] border-slate-200/70"
                                      }`}
                                    >
                                      <span className="truncate">{sub.name}</span>
                                      <ChevronRight className="w-3.5 h-3.5 flex-shrink-0 opacity-60" />
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {relatedSystemParts.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {relatedSystemParts.map((rel) => (
                                  <button
                                    key={rel.id}
                                    type="button"
                                    onClick={() => handleSelectPart(rel.id)}
                                    className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-rose-50 hover:text-[#E3202B] text-[11px] font-medium text-[#475569] transition-colors cursor-pointer truncate max-w-[155px]"
                                  >
                                    {rel.name}
                                  </button>
                                ))}
                              </div>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}

                  {/* Actions Footer */}
                  <div className="pt-2 space-y-2">
                    <button
                      type="button"
                      onClick={() => setAiAssistantOpen(true)}
                      className="w-full py-2.5 px-4 rounded-full text-xs font-semibold text-white shadow-[0_6px_18px_rgba(227,32,43,0.22)] hover:opacity-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ask AI about this organ</span>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setState((prev) => ({
                            ...prev,
                            isolate: !prev.isolate,
                            explode: 0,
                          }))
                        }
                        className={`flex-1 py-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          state.isolate
                            ? "bg-[#E3202B] text-white"
                            : "bg-[#1D1F22] text-white hover:bg-black"
                        }`}
                      >
                        {state.isolate ? "Show Full Body" : "Isolate Part"}
                      </button>
                      <Link
                        href="/doctors"
                        className="tap inline-flex items-center gap-1 px-4 py-2.5 rounded-full border border-slate-200 hover:border-slate-300 text-xs font-semibold text-[#1D1F22] transition-colors"
                      >
                        <Stethoscope className="w-3.5 h-3.5 text-[#E3202B]" />
                        <span>Consult</span>
                      </Link>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="overview"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-white rounded-[28px] border border-slate-200/80 shadow-[0_10px_32px_rgba(29,31,34,0.04)] p-5 space-y-5"
                >
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#C8161F] bg-rose-50 px-2.5 py-1 rounded-full">
                      <Sparkles className="w-3 h-3" />
                      Interactive Guide
                    </span>
                    <h2
                      className="text-lg font-semibold text-[#1D1F22] mt-2.5"
                      style={{ fontFamily: "'Inter Tight', sans-serif" }}
                    >
                      Select a region to begin
                    </h2>
                    <p className="text-xs text-[#586577] mt-1 leading-relaxed">
                      Click directly on the 3D body, search any bone or organ, or jump to a key area below.
                    </p>
                  </div>

                  {/* Quick Jump Cards */}
                  <div className="grid grid-cols-2 gap-2">
                    {["heart", "lungs", "brain", "metabolic", "shoulder", "back"].map((key) => {
                      const item = ORGAN_DATABASE[key];
                      if (!item) return null;
                      return (
                        <motion.button
                          key={key}
                          type="button"
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => handleSelectOrganPreset(key)}
                          className="p-3 rounded-2xl bg-[#F8FAFC] hover:bg-rose-50/60 border border-slate-200/70 hover:border-rose-200 text-left transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className="w-7 h-7 rounded-xl flex items-center justify-center text-white"
                              style={{ background: item.color }}
                            >
                              <OrganGlyph organKey={key} className="w-3.5 h-3.5" />
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#586577] group-hover:text-[#E3202B] group-hover:translate-x-0.5 transition-all" />
                          </div>
                          <p className="text-xs font-semibold text-[#1D1F22] mt-2">
                            {item.shortLabel}
                          </p>
                          <p className="text-[11px] text-[#586577] truncate">{item.badge}</p>
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Live Snapshot (if patient has recorded vitals) */}
                  {(healthReport || livePatientRecord?.bp || livePatientRecord?.bmi) && (
                    <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#1D1F22]">Your Health Snapshot</span>
                        <Link
                          href="/health-analysis"
                          className="tap text-[11px] font-semibold text-[#C8161F] inline-flex items-center gap-0.5 hover:underline"
                        >
                          <span>Full check</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {(healthReport || livePatientRecord?.bp) && (
                          <div className="bg-white rounded-xl p-2.5 border border-slate-100">
                            <span className="text-[11px] text-[#586577] block">Blood Pressure</span>
                            <span className="font-semibold text-[#1D1F22]">
                              {healthReport
                                ? `${healthReport.systolicBp}/${healthReport.diastolicBp}`
                                : livePatientRecord?.bp}
                            </span>
                          </div>
                        )}
                        {(healthReport?.bmi || livePatientRecord?.bmi) && (
                          <div className="bg-white rounded-xl p-2.5 border border-slate-100">
                            <span className="text-[11px] text-[#586577] block">BMI</span>
                            <span className="font-semibold text-[#1D1F22]">
                              {healthReport?.bmi ?? livePatientRecord?.bmi}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Quick Tips */}
                  <div className="text-[11px] text-[#586577] space-y-1.5 pt-1 border-t border-slate-100">
                    <p>• Use <strong className="text-[#1D1F22]">Surface / Muscle / Organs</strong> tabs to peel body layers.</p>
                    <p>• Slide <strong className="text-[#1D1F22]">Explode</strong> to separate overlapping organs cleanly.</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </aside>
        </div>
      </main>

      {(() => {
        const selectedOrganTitle =
          selectedConcept?.name || activeOrganDetail?.name || primarySelectedPart?.name || "Selected Organ";
        const selectedOrganSystem =
          selectedSystemMeta?.name || activeOrganDetail?.systemName || "Anatomical Structure";
        const selectedOrganOverview = primarySelectedPart
          ? getStructureExplanation(
              selectedConcept?.name || primarySelectedPart.name,
              primarySelectedPart.system
            )
          : activeOrganDetail?.description || "";
        return (
          <AiAssistantDrawer
            open={aiAssistantOpen}
            onClose={() => setAiAssistantOpen(false)}
            title={`Ask AI: ${selectedOrganTitle}`}
            subtitle={selectedOrganSystem}
            initialPrompt={`Explain the ${selectedOrganTitle} (${selectedOrganSystem}), how my vitals relate to it, and simple care steps or when to see a doctor.`}
            context={{
              organName: selectedOrganTitle,
              organSystem: selectedOrganSystem,
              organDescription: selectedOrganOverview,
              systolicBP: healthReport?.systolicBp,
              diastolicBP: healthReport?.diastolicBp,
              bpCategory: healthReport?.bpCategory,
              bmi: healthReport ? Number(healthReport.bmi) : livePatientRecord?.bmi ?? undefined,
              sleepHours: healthReport?.sleepHours ?? livePatientRecord?.sleepHours ?? undefined,
              overallScore: healthReport?.vitalityScore,
            }}
            quickPrompts={[
              `What symptoms affect the ${selectedOrganTitle}?`,
              `Daily habits to protect my ${selectedOrganTitle}`,
              "Should I book a specialist for this?",
            ]}
          />
        );
      })()}
    </div>
  );
}
