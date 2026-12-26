"use client";

import UrgentWarnings from "@/components/common/UrgentWarnings";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Stethoscope,
  HeartPulse,
  Scale,
  Moon,
  Utensils,
  Droplets,
  Activity,
  Sun,
  CalendarCheck,
  Loader2,
  ShieldAlert,
  Save,
  Check,
} from "lucide-react";
import { getLanguageLabel } from "@/lib/language";
import UpgradeModal from "./UpgradeModal";
import CreditBadge from "./CreditBadge";
import AiAssistantDrawer from "./AiAssistantDrawer";
import type { ClientCreditStatus } from "@/lib/auth";
import { getSession } from "@/lib/auth";
import { getSupabaseClient, invokeEdgeFunction } from "@/lib/supabase/client";
import { saveLatestHealthReport, type PatientHealthReport } from "@/lib/patientStore";
import {
  setStoredPersonalSuggestion,
  subscribePersonalSuggestion,
} from "@/lib/personalSuggestion";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { aiErrorKey } from "@/lib/i18n/aiErrors";
import ReadAloud from "@/components/i18n/ReadAloud";
import SafetyText from "@/components/i18n/SafetyText";

const FREE_ANALYSIS_LIMIT = 3;

function getFreeAnalysisStorageKey(): string {
  const uid = getSession()?.id || "guest";
  return `aethriz_free_ai_analysis_count_${uid}`;
}

function writeLocalFreeAnalysisCount(count: number): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getFreeAnalysisStorageKey(), String(Math.max(0, count)));
  } catch {
    // ignore storage quota errors
  }
}

interface HealthAnalysisResult {
  wellnessScore: number;
  bmi: number;
  bmiCategory: string;
  lifestyleAnalysis: string;
  wellnessInsights: string[];
  foodRecommendations: string[];
  hydrationRecommendation: { targetLiters: number; guidance: string };
  sleepRecommendation: { targetHours: number; guidance: string };
  physicalActivitySuggestions: string[];
  dailySuggestions: string[];
  weeklySuggestions: string[];
  pillarScores: {
    nutrition: number;
    hydration: number;
    sleep: number;
    activity: number;
  };
  symptoms?: string;
  recommendedSpecialty?: string;
  recommendedSpecialtyReason?: string;
  recommendedDoctor?: {
    id: string;
    name: string;
    specialization: string;
    hospital: string;
    videoFee: number;
    profileImage: string | null;
  } | null;
  /** Missing on reports saved before the language was recorded. */
  language?: string;
}

export default function HealthLifestylePanel() {
  const { t, tv, te, preference, simple } = useI18n();
  const hasTyped = useRef(false);
  // 0 means "not entered yet": readings are never pre-filled with made-up values.
  const [age, setAge] = useState(0);
  const [heightCm, setHeightCm] = useState(0);
  const [weightKg, setWeightKg] = useState(0);
  const [activityLevel, setActivityLevel] = useState<
    "sedentary" | "light" | "moderate" | "active" | "athlete"
  >("moderate");
  const [dietaryPreferences, setDietaryPreferences] = useState("");
  const [foodPreferences, setFoodPreferences] = useState("");
  const [dailyWaterLiters, setDailyWaterLiters] = useState(0);
  const [sleepHours, setSleepHours] = useState(0);
  const [exerciseFrequencyPerWeek, setExerciseFrequencyPerWeek] = useState(3);
  const [systolicBp, setSystolicBp] = useState(0);
  const [diastolicBp, setDiastolicBp] = useState(0);
  const [heartRate, setHeartRate] = useState(0);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [lifestyleHabits, setLifestyleHabits] = useState("");
  const [moreHealthDetails, setMoreHealthDetails] = useState("");
  const [healthGoals, setHealthGoals] = useState<string[]>([]);
  const [consentGiven, setConsentGiven] = useState(false);

  const [credits, setCredits] = useState<ClientCreditStatus | null>(null);
  const [isSignedIn, setIsSignedIn] = useState<boolean>(false);
  const [freeAnalysesUsed, setFreeAnalysesUsed] = useState<number>(0);
  const [result, setResult] = useState<HealthAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingParams, setSavingParams] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState("");
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  useEffect(() => {
    let active = true;
    const sb = getSupabaseClient();

    // Hydrate strictly from the authenticated Supabase user (prevents cross-account leaks)
    void (async () => {
      try {
        const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
        const token = authSession?.access_token;
        const authUserId = authSession?.user?.id;
        if (!active) return;

        if (!token || !authUserId) {
          setIsSignedIn(false);
          setMoreHealthDetails("");
          setResult(null);
          return;
        }

        setIsSignedIn(true);
        const dbRes = await fetch(`/api/patient/data`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const dbJson = await dbRes.json().catch(() => ({}));
        if (!active) return;

        if (dbRes.ok && dbJson.success && dbJson.health) {
          const h = dbJson.health;
          const used =
            typeof h.freeAnalysesUsed === "number" ? h.freeAnalysesUsed : 0;
          setFreeAnalysesUsed(used);
          writeLocalFreeAnalysisCount(used);

          // Saved readings must never replace what someone has already started typing.
          if (!hasTyped.current) {
            if (h.age) setAge(Number(h.age));
            if (h.height) setHeightCm(Number(h.height));
            if (h.weight) setWeightKg(Number(h.weight));
            if (h.sleepHours) setSleepHours(Number(h.sleepHours));
            if (h.heartRate) setHeartRate(Number(h.heartRate));
            if (h.dailyWaterLiters) setDailyWaterLiters(Number(h.dailyWaterLiters));
            if (typeof h.exerciseFrequencyPerWeek === "number") {
              setExerciseFrequencyPerWeek(Number(h.exerciseFrequencyPerWeek));
            }
            if (h.diet) setDietaryPreferences(String(h.diet));
            if (h.foodPreferences) setFoodPreferences(String(h.foodPreferences));
            if (h.lifestyleHabits) setLifestyleHabits(String(h.lifestyleHabits));
            if (
              h.activity === "sedentary" ||
              h.activity === "light" ||
              h.activity === "moderate" ||
              h.activity === "active" ||
              h.activity === "athlete"
            ) {
              setActivityLevel(h.activity);
            }
            if (Array.isArray(h.goals) && h.goals.length > 0) {
              setHealthGoals(h.goals as string[]);
            }
            if (typeof h.bp === "string" && h.bp.includes("/")) {
              const [s, d] = h.bp.split("/").map((n: string) => Number(n.trim()));
              if (Number.isFinite(s) && s > 0) setSystolicBp(s);
              if (Number.isFinite(d) && d > 0) setDiastolicBp(d);
            }
          }

          const dbSymptoms =
            typeof h.personalSuggestion === "string" ? h.personalSuggestion : "";
          if (!hasTyped.current) setMoreHealthDetails(dbSymptoms);
          setStoredPersonalSuggestion(dbSymptoms, authUserId);

          if (h.lastAnalysisResult && typeof h.lastAnalysisResult === "object") {
            setResult(h.lastAnalysisResult as HealthAnalysisResult);
          } else {
            setResult(null);
          }
        } else {
          setMoreHealthDetails("");
          setResult(null);
        }
      } catch {
        // Ignore transient errors
      }
    })();

    const unsubSuggestion = subscribePersonalSuggestion((nextVal) => {
      setMoreHealthDetails(nextVal);
    });

    invokeEdgeFunction<{ credits?: ClientCreditStatus }>("check-user-credits", {
      method: "GET",
    })
      .then((res) => {
        if (active && res.ok && res.data?.credits) setCredits(res.data.credits);
      })
      .catch(() => {});

    return () => {
      active = false;
      unsubSuggestion();
    };
  }, []);

  const toggleGoal = (goal: string) => {
    setHealthGoals((prev) =>
      prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]
    );
  };

  const classifyBp = (sys: number, dia: number): PatientHealthReport["bpCategory"] => {
    if (sys < 90 || dia < 60) return "Low";
    if (sys >= 140 || dia >= 90) return "High (Stage 2)";
    if (sys >= 130 || dia >= 80) return "High (Stage 1)";
    if (sys >= 120 && dia < 80) return "Elevated";
    return "Normal";
  };

  const bpCategory = classifyBp(Number(systolicBp), Number(diastolicBp));
  const needsDoctorCheck =
    (systolicBp > 0 && diastolicBp > 0 && bpCategory !== "Normal") ||
    (result ? result.bmi < 18.5 || result.bmi >= 25 || result.pillarScores.sleep < 70 : false);

  const reportLanguage = result?.language ?? "en";
  const isPaidPlan = credits?.accountType === "paid";
  const isFreeLimitReached = !isPaidPlan && freeAnalysesUsed >= FREE_ANALYSIS_LIMIT;
  const freeAnalysesRemaining = Math.max(0, FREE_ANALYSIS_LIMIT - freeAnalysesUsed);

  const effectiveCredits: ClientCreditStatus | null =
    credits ||
    (isSignedIn
      ? {
          userId: getSession()?.id || "member",
          availableCredits: freeAnalysesRemaining,
          totalCredits: FREE_ANALYSIS_LIMIT,
          usedCredits: freeAnalysesUsed,
          accountType: "free",
          trialGranted: true,
          trialStatus: isFreeLimitReached ? "exhausted" : "active",
          subscription: null,
        }
      : null);

  const hasMissingReadings = [
    age,
    heightCm,
    weightKg,
    dailyWaterLiters,
    sleepHours,
    systolicBp,
    diastolicBp,
    heartRate,
  ].some((reading) => !(reading > 0));

  const handleSaveParameters = async () => {
    setErrorMsg("");
    setSaveNotice("");
    if (hasMissingReadings) {
      setErrorMsg(t("an.e_fields"));
      return;
    }
    setSavingParams(true);
    try {
      const sb = getSupabaseClient();
      const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
      const token = authSession?.access_token;
      const userId = authSession?.user?.id;
      if (!token || !userId) {
        setErrorMsg(t("an.e_signin_save"));
        return;
      }

      const heightM = Math.max(0.5, Number(heightCm) / 100);
      const computedBmi = Number((Number(weightKg) / (heightM * heightM)).toFixed(1));
      const trimmedSymptoms = moreHealthDetails.trim();

      const res = await fetch("/api/patient/data", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId,
          age: age || undefined,
          height: Number(heightCm),
          weight: Number(weightKg),
          bmi: String(computedBmi),
          bp: `${Number(systolicBp)}/${Number(diastolicBp)}`,
          bpCategory: classifyBp(Number(systolicBp), Number(diastolicBp)),
          heartRate: heartRate || undefined,
          dailyWaterLiters: Number(dailyWaterLiters),
          sleepHours: sleepHours || undefined,
          exerciseFrequencyPerWeek: Number(exerciseFrequencyPerWeek),
          activity: activityLevel,
          diet: dietaryPreferences,
          foodPreferences,
          lifestyleHabits,
          goals: healthGoals,
          personalSuggestion: trimmedSymptoms,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setErrorMsg(te(json?.error, "an.e_save"));
        return;
      }

      setStoredPersonalSuggestion(trimmedSymptoms, userId);
      setSaveNotice(t("an.saved"));
      window.setTimeout(() => setSaveNotice(""), 3200);
    } catch {
      setErrorMsg(t("an.e_net"));
    } finally {
      setSavingParams(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSaveNotice("");

    if (isFreeLimitReached) {
      setShowUpgradeModal(true);
      return;
    }

    if (hasMissingReadings) {
      setErrorMsg(t("an.e_fields"));
      return;
    }

    if (!consentGiven) {
      setErrorMsg(
        t("an.e_consent")
      );
      return;
    }

    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
      const token = authSession?.access_token;
      const userId = authSession?.user?.id;

      if (!token || !userId) {
        setErrorMsg(t("an.e_signin_run"));
        return;
      }

      const suggestionText = moreHealthDetails.trim();

      // Call Next.js Gemini API route strictly (no static fallback)
      const directRes = await fetch("/api/health-analysis", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          language: preference,
          simple,
          symptoms: suggestionText,
          age: age || undefined,
          heightCm: Number(heightCm),
          weightKg: Number(weightKg),
          systolicBp: Number(systolicBp),
          diastolicBp: Number(diastolicBp),
          heartRate: heartRate || undefined,
          dailyWaterLiters: Number(dailyWaterLiters),
          sleepHours: sleepHours || undefined,
          exerciseFrequencyPerWeek: Number(exerciseFrequencyPerWeek),
          activityLevel,
          dietaryPreferences,
          foodPreferences,
          lifestyleHabits,
          healthGoals,
        }),
      });
      const directJson = await directRes.json().catch(() => null);
      if (!directRes.ok || !directJson?.success || !directJson?.data) {
        setErrorMsg(
          directJson?.error ? te(directJson.error, "ai.e_unavailable") : t(aiErrorKey(directJson?.code))
        );
        return;
      }

      const finalResult = directJson.data as HealthAnalysisResult;
      setResult(finalResult);
      const nextUsed = freeAnalysesUsed + 1;
      setFreeAnalysesUsed(nextUsed);
      writeLocalFreeAnalysisCount(nextUsed);
      setStoredPersonalSuggestion(suggestionText, userId);

      // Persist combined analysis summary, parameters, symptoms, and credit usage to Supabase database
      const saveRes = await fetch("/api/patient/data", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId,
          age: age || undefined,
          height: Number(heightCm),
          weight: Number(weightKg),
          bmi: String(finalResult.bmi),
          bp: `${Number(systolicBp)}/${Number(diastolicBp)}`,
          bpCategory: classifyBp(Number(systolicBp), Number(diastolicBp)),
          heartRate: heartRate || undefined,
          dailyWaterLiters: Number(dailyWaterLiters),
          sleepHours: sleepHours || undefined,
          exerciseFrequencyPerWeek: Number(exerciseFrequencyPerWeek),
          diet: dietaryPreferences,
          foodPreferences,
          lifestyleHabits,
          activity: activityLevel,
          goals: healthGoals,
          vitalityScore: finalResult.wellnessScore,
          summary: finalResult.lifestyleAnalysis,
          recommendations: finalResult.wellnessInsights,
          personalSuggestion: suggestionText,
          freeAnalysesUsed: nextUsed,
          lastAnalysisResult: finalResult,
          generatedAt: new Date().toISOString(),
        }),
      });
      if (!saveRes.ok) {
        const saveErr = await saveRes.json().catch(() => ({}));
        setErrorMsg(te(saveErr?.error, "an.e_notsaved"));
      } else {
        setSaveNotice(t("an.both_saved"));
        window.setTimeout(() => setSaveNotice(""), 3500);
      }

      saveLatestHealthReport({
        id: `rep-ai-${Date.now()}`,
        generatedAt: new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
        age: Number(age),
        heightCm: Number(heightCm),
        weightKg: Number(weightKg),
        bmi: String(finalResult.bmi),
        systolicBp: Number(systolicBp),
        diastolicBp: Number(diastolicBp),
        bpCategory: classifyBp(Number(systolicBp), Number(diastolicBp)),
        activityLevel:
          activityLevel === "sedentary"
            ? "Sedentary"
            : activityLevel === "light"
            ? "Light"
            : activityLevel === "moderate"
            ? "Moderate"
            : "Active",
        sleepHours: Number(sleepHours),
        dietPreference: (["Vegetarian", "Eggetarian", "Non-vegetarian", "Vegan", "Jain"].includes(dietaryPreferences)
          ? dietaryPreferences
          : "Vegetarian") as "Vegetarian" | "Eggetarian" | "Non-vegetarian" | "Vegan" | "Jain",
        healthGoal: healthGoals[0] || "",
        vitalityScore: finalResult.wellnessScore,
        summary: finalResult.lifestyleAnalysis,
        recommendations: finalResult.wellnessInsights,
      });

      const crRes = await invokeEdgeFunction<{ credits?: ClientCreditStatus }>(
        "check-user-credits",
        { method: "GET" }
      );
      if (crRes.ok && crRes.data?.credits) {
        setCredits(crRes.data.credits);
      }
    } catch {
      setErrorMsg(t("ai.e_unavailable"));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteData = async () => {
    setErrorMsg("");
    const res = await invokeEdgeFunction("health-analysis", { method: "DELETE" });
    if (res.ok) {
      setResult(null);
      setConsentGiven(false);
    } else {
      setErrorMsg(t("an.e_delete"));
    }
  };

  const GOAL_OPTIONS = [
    "Blood sugar balance",
    "Heart health",
    "Better sleep",
    "Healthy weight",
    "Energy & focus",
    "Muscle strength",
  ];

  return (
    <section className="bg-white rounded-[32px] p-6 sm:p-8 border border-slate-200/80 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-6">
      <UpgradeModal
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        accountType={credits?.accountType}
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-50 text-[#C8161F] border border-red-200/70">
            {t("an.engine")}
          </span>
          <h2
            className="text-2xl font-semibold text-[#1D1F22] mt-2"
            style={{ fontFamily: "'Inter Tight', sans-serif" }}
          >
            {t("an.panel")}
          </h2>
          <p className="text-xs text-[#586577] mt-1">
            {t("an.panel_d")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!isPaidPlan && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                isFreeLimitReached
                  ? "bg-red-50 border-red-200 text-[#C8161F]"
                  : "bg-slate-50 border-slate-200 text-[#1D1F22]"
              }`}
            >
              {t("an.runs", { n: freeAnalysesRemaining, total: FREE_ANALYSIS_LIMIT })}
            </span>
          )}
          <CreditBadge credits={effectiveCredits} isSignedIn={isSignedIn} compact />
          {result && (
            <button
              type="button"
              onClick={handleDeleteData}
              className="px-3 py-1.5 rounded-full text-[11px] font-semibold text-slate-500 hover:text-red-600 hover:bg-red-50 border border-slate-200 transition-colors cursor-pointer"
            >
              {t("an.delete")}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {errorMsg}
        </div>
      )}

      {saveNotice && (
        <div role="status" className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 flex-shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      <form
        noValidate
        onSubmit={handleAnalyze}
        onInputCapture={() => {
          hasTyped.current = true;
        }}
        className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label htmlFor="ai-healthlifestylepanel-age" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.age")}</label>
          <input id="ai-healthlifestylepanel-age"
            type="number"
            required
            min={10}
            max={120}
            value={age || ""}
            onChange={(e) => setAge(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-height" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.height")}</label>
          <input id="ai-healthlifestylepanel-height"
            type="number"
            required
            min={80}
            max={250}
            value={heightCm || ""}
            onChange={(e) => setHeightCm(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-weight" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.weight")}</label>
          <input id="ai-healthlifestylepanel-weight"
            type="number"
            required
            min={20}
            max={300}
            value={weightKg || ""}
            onChange={(e) => setWeightKg(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div>
          <label htmlFor="ai-healthlifestylepanel-activity-level" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.activity")}</label>
          <select id="ai-healthlifestylepanel-activity-level"
            value={activityLevel}
            onChange={(e) => setActivityLevel(e.target.value as typeof activityLevel)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#DC2626]"
          >
            <option value="sedentary">{t("opt.sedentary")}</option>
            <option value="light">{t("an.act_light")}</option>
            <option value="moderate">{t("an.act_mod")}</option>
            <option value="active">{t("an.act_very")}</option>
            <option value="athlete">{t("an.act_ath")}</option>
          </select>
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-dietary-preference" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.diet")}</label>
          <input id="ai-healthlifestylepanel-dietary-preference"
            type="text"
            value={dietaryPreferences}
            placeholder={t("prof.diet_ph")}
            onChange={(e) => setDietaryPreferences(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-daily-water" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.water")}</label>
          <input id="ai-healthlifestylepanel-daily-water"
            type="number"
            required
            step="0.1"
            min={0.2}
            max={12}
            value={dailyWaterLiters || ""}
            onChange={(e) => setDailyWaterLiters(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div>
          <label htmlFor="ai-healthlifestylepanel-sleep-duration" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.sleep")}</label>
          <input id="ai-healthlifestylepanel-sleep-duration"
            type="number"
            required
            step="0.1"
            min={2}
            max={16}
            value={sleepHours || ""}
            onChange={(e) => setSleepHours(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-exercise-days-week" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.exercise")}</label>
          <input id="ai-healthlifestylepanel-exercise-days-week"
            type="number"
            min={0}
            max={14}
            value={exerciseFrequencyPerWeek}
            onChange={(e) => setExerciseFrequencyPerWeek(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-food-preferences" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.food")}</label>
          <input id="ai-healthlifestylepanel-food-preferences"
            type="text"
            value={foodPreferences}
            onChange={(e) => setFoodPreferences(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div>
          <label htmlFor="ai-healthlifestylepanel-systolic-bp" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.sys")}</label>
          <input id="ai-healthlifestylepanel-systolic-bp"
            type="number"
            required
            min={70}
            max={240}
            value={systolicBp || ""}
            onChange={(e) => setSystolicBp(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-diastolic-bp" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.dia")}</label>
          <input id="ai-healthlifestylepanel-diastolic-bp"
            type="number"
            required
            min={40}
            max={150}
            value={diastolicBp || ""}
            onChange={(e) => setDiastolicBp(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label htmlFor="ai-healthlifestylepanel-resting-heart-rate" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.hr")}</label>
          <input id="ai-healthlifestylepanel-resting-heart-rate"
            type="number"
            required
            min={35}
            max={200}
            value={heartRate || ""}
            onChange={(e) => setHeartRate(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div className="md:col-span-3">
          <label htmlFor="ai-healthlifestylepanel-lifestyle-habits" className="block text-xs font-semibold text-slate-600 mb-1">{t("an.habits")}</label>
          <input id="ai-healthlifestylepanel-lifestyle-habits"
            type="text"
            value={lifestyleHabits}
            onChange={(e) => setLifestyleHabits(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div className="md:col-span-3">
          <label htmlFor="ai-healthlifestylepanel-symptoms" className="block text-xs font-semibold text-slate-600 mb-1">
            {t("an.symptoms")}{" "}<span className="font-normal text-[#586577]">{t("an.symptoms_d")}</span>
          </label>
          <textarea id="ai-healthlifestylepanel-symptoms"
            rows={2}
            value={moreHealthDetails}
            onChange={(e) => {
              const next = e.target.value;
              setMoreHealthDetails(next);
            }}
            placeholder={t("an.symptoms_ph")}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626] resize-y"
          />
          <div className="mt-2 empty:hidden">
            <UrgentWarnings symptoms={moreHealthDetails} />
          </div>
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-2">{t("an.goals")}</label>
          <div className="flex flex-wrap gap-2">
            {GOAL_OPTIONS.map((g) => {
              const active = healthGoals.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggleGoal(g)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                    active
                      ? "bg-[#1D1F22] text-white border-[#1D1F22]"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {tv(g)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="md:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <label className="tap flex items-start gap-2.5 py-1 text-xs text-slate-600 cursor-pointer max-w-xl">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 accent-[#DC2626]"
            />
            <span>
              <SafetyText k="safety.ai_consent" />
            </span>
          </label>

          <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:flex-shrink-0">
            <button
              type="button"
              onClick={() => void handleSaveParameters()}
              disabled={savingParams || loading}
              className="inline-flex items-center gap-1.5 px-5 py-3 rounded-full bg-white hover:bg-slate-50 border border-slate-300 text-[#1D1F22] text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
            >
              {savingParams ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{savingParams ? t("common.saving") : t("an.save")}</span>
            </button>

            <button
              type="submit"
              disabled={loading || savingParams}
              className="px-6 py-3 rounded-full text-xs font-semibold text-white shadow-[0_8px_20px_rgba(220,38,38,0.25)] hover:opacity-95 transition-all cursor-pointer disabled:opacity-60 min-w-0"
              style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
            >
              {loading
                ? t("an.running")
                : isFreeLimitReached
                ? t("an.limit", { n: FREE_ANALYSIS_LIMIT })
                : t("an.run", { n: freeAnalysesRemaining, total: FREE_ANALYSIS_LIMIT })}
            </button>
          </div>
        </div>
      </form>

      <AnimatePresence mode="wait">
        {loading && (
          <motion.div
            key="analysis-loading"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="pt-6 border-t border-slate-100 space-y-5"
          >
            <div className="rounded-3xl bg-gradient-to-br from-rose-50/70 via-white to-slate-50 border border-rose-100/90 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="relative w-14 h-14 flex items-center justify-center flex-shrink-0">
                <motion.span
                  animate={{ scale: [1, 1.35, 1], opacity: [0.55, 0.15, 0.55] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute inset-0 rounded-2xl bg-rose-300/40"
                />
                <div className="relative w-14 h-14 rounded-2xl bg-[#E3202B] text-white flex items-center justify-center shadow-md">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              </div>

              <div className="flex-1 space-y-2.5 min-w-0">
                <div>
                  <h3 className="text-base font-bold text-[#1D1F22]">
                    {t("an.generating")}
                  </h3>
                  <p className="text-xs text-[#586577] mt-0.5">
                    {t("an.combining")}
                  </p>
                </div>
                <div className="w-full h-1.5 rounded-full bg-rose-100 overflow-hidden">
                  <motion.div
                    initial={{ x: "-60%" }}
                    animate={{ x: "160%" }}
                    transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                    className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#E3202B] to-rose-400"
                  />
                </div>
              </div>
            </div>

            {/* Shimmer Skeleton Preview */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 animate-pulse">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-2.5"
                >
                  <div className="h-3 w-24 rounded-full bg-slate-200" />
                  <div className="h-6 w-28 rounded-lg bg-slate-200" />
                  <div className="h-3 w-full rounded-full bg-slate-100" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 animate-pulse">
              <div className="md:col-span-5 h-44 rounded-2xl bg-slate-50 border border-slate-200/70" />
              <div className="md:col-span-7 h-44 rounded-2xl bg-slate-50 border border-slate-200/70" />
            </div>
          </motion.div>
        )}

        {!loading && result && (
          <motion.div
            key="analysis-report"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="pt-7 border-t border-slate-100 space-y-6"
          >
            <UrgentWarnings sys={systolicBp} dia={diastolicBp} symptoms={result.symptoms} />

            {/* Editorial Report Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3
                  className="text-xl font-semibold tracking-tight text-[#1D1F22]"
                  style={{ fontFamily: "'Inter Tight', sans-serif" }}
                >
                  {t("an.report")}
                </h3>
                <p className="text-xs text-[#586577]">
                  {t("an.report_d")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAiDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-rose-50 hover:bg-rose-100 text-[#C8161F] border border-rose-200/80 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t("an.followup")}</span>
                </button>
                {needsDoctorCheck && (
                  <Link
                    href="/doctors"
                    className="tap inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] hover:bg-black text-white text-xs font-semibold transition-colors"
                  >
                    <Stethoscope className="w-3.5 h-3.5 text-rose-400" />
                    <span>{t("common.book_doctor")}</span>
                  </Link>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <ReadAloud
                text={[result.lifestyleAnalysis, ...result.wellnessInsights, ...result.dailySuggestions].join("\n")}
                language={reportLanguage}
              />
              {reportLanguage !== preference && (
                <p role="note" className="text-xs font-medium text-amber-900">
                  {t("an.other_lang", { lang: getLanguageLabel(reportLanguage) })}
                </p>
              )}
            </div>

            {simple && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-[#1D1F22] space-y-2">
                <p>
                  <SafetyText k="safety.plain_bp" note={false} />
                </p>
                <p>
                  <SafetyText k="safety.plain_bmi" />
                </p>
              </div>
            )}

            {/* Vitals Snapshot Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="rounded-2xl bg-white border border-slate-200/80 border-l-4 border-l-[#E3202B] p-4 shadow-[0_2px_10px_rgba(29,31,34,0.03)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#586577]">
                    <HeartPulse className="w-3.5 h-3.5 text-[#E3202B]" />
                    {t("an.bp_hr")}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      bpCategory === "Normal"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : bpCategory === "Elevated"
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : "bg-rose-50 text-[#C8161F] border border-rose-200"
                    }`}
                  >
                    <span lang="en">{bpCategory}</span>
                  </span>
                </div>
                <p className="text-xl font-bold tracking-tight text-[#1D1F22]">
                  {systolicBp || "—"}/{diastolicBp || "—"}{" "}
                  <span className="text-xs font-medium text-[#586577]">
                    mmHg · {heartRate || "—"} bpm
                  </span>
                </p>
              </div>

              <div className="rounded-2xl bg-white border border-slate-200/80 border-l-4 border-l-sky-500 p-4 shadow-[0_2px_10px_rgba(29,31,34,0.03)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#586577]">
                    <Scale className="w-3.5 h-3.5 text-sky-600" />
                    {t("an.bmi")}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 border border-sky-200 text-sky-700">
                    <span lang="en">{result.bmiCategory}</span>
                  </span>
                </div>
                <p className="text-xl font-bold tracking-tight text-[#1D1F22]">
                  {result.bmi}{" "}
                  <span className="text-xs font-medium text-[#586577]">kg/m²</span>
                </p>
              </div>

              <div className="rounded-2xl bg-white border border-slate-200/80 border-l-4 border-l-indigo-500 p-4 shadow-[0_2px_10px_rgba(29,31,34,0.03)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#586577]">
                    <Moon className="w-3.5 h-3.5 text-indigo-600" />
                    {t("an.sleep_q")}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {t("an.per_night", { h: sleepHours || "—" })}
                  </span>
                </div>
                <p className="text-xl font-bold tracking-tight text-[#1D1F22]">
                  {result.pillarScores.sleep}%{" "}
                  <span className="text-xs font-medium text-[#586577]">{t("an.score")}</span>
                </p>
              </div>
            </div>

            {/* Wellness Index + Pillar Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 rounded-3xl bg-gradient-to-br from-slate-50 to-white border border-slate-200/80 p-6 space-y-4">
                <div className="flex items-center gap-5">
                  <div className="relative w-24 h-24 flex-shrink-0 flex items-center justify-center">
                    <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                      <circle cx="50" cy="50" r="40" fill="none" stroke="#E2E8F0" strokeWidth="8" />
                      <motion.circle
                        cx="50"
                        cy="50"
                        r="40"
                        fill="none"
                        stroke="#E3202B"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 40}
                        initial={{ strokeDashoffset: 2 * Math.PI * 40 }}
                        animate={{
                          strokeDashoffset: 2 * Math.PI * 40 * (1 - result.wellnessScore / 100),
                        }}
                        transition={{ duration: 0.9, ease: "easeOut" }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-bold text-[#1D1F22] leading-none">
                        {result.wellnessScore}
                      </span>
                      <span className="text-[11px] font-medium text-[#586577] mt-0.5">/ 100</span>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-widest text-[#586577]">
                        {t("an.index")}
                      </p>
                      <p className="text-sm font-bold text-[#1D1F22] mt-0.5">
                        BMI {result.bmi} · <span lang="en">{result.bmiCategory}</span>
                      </p>
                    </div>
                    <div className="h-2 rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 via-amber-400 to-rose-500 relative max-w-[200px]">
                      <motion.span
                        initial={{ left: "0%" }}
                        animate={{
                          left: `${Math.min(95, Math.max(5, ((result.bmi - 15) / 20) * 100))}%`,
                        }}
                        transition={{ duration: 0.7 }}
                        className="absolute -top-1 w-4 h-4 rounded-full bg-white border-2 border-[#1D1F22] shadow -translate-x-1/2"
                      />
                    </div>
                  </div>
                </div>

                {result.symptoms && (
                  <div className="rounded-2xl bg-rose-50/70 border border-rose-200/70 px-3.5 py-2.5 text-xs text-[#1D1F22]">
                    <span className="font-semibold text-[#C8161F]">{t("an.reported")}{" "}</span>
                    {result.symptoms}
                  </div>
                )}

                <p lang={reportLanguage} className="text-xs sm:text-[13px] text-[#475569] leading-relaxed">
                  {result.lifestyleAnalysis}
                </p>
              </div>

              <div className="lg:col-span-6 rounded-3xl bg-gradient-to-br from-slate-50 to-white border border-slate-200/80 p-6 flex flex-col justify-center space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-semibold uppercase tracking-widest text-[#586577]">
                    {t("an.pillars")}
                  </h4>
                  <span className="text-[11px] text-[#586577]">{t("an.scale")}</span>
                </div>
                {(
                  [
                    ["opt.nutrition", result.pillarScores.nutrition, "bg-emerald-500"],
                    ["an.hydration", result.pillarScores.hydration, "bg-sky-500"],
                    ["an.sleep_q", result.pillarScores.sleep, "bg-indigo-500"],
                    ["an.phys", result.pillarScores.activity, "bg-[#E3202B]"],
                  ] as const
                ).map(([label, score, color]) => (
                  <div key={label} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold text-[#1D1F22]">
                      <span>{t(label)}</span>
                      <span>{score}%</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-200/80 overflow-hidden">
                      <motion.div
                        className={`h-full rounded-full ${color}`}
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                        transition={{ duration: 0.8, ease: "easeOut" }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Structured Action Plan Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(29,31,34,0.02)] space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-rose-50 text-[#C8161F] flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs font-bold text-[#1D1F22]">{t("an.insights")}</h4>
                </div>
                <ul lang={reportLanguage} className="space-y-2 text-xs text-[#475569] leading-relaxed">
                  {result.wellnessInsights.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#E3202B] flex-shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(29,31,34,0.02)] space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <Utensils className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs font-bold text-[#1D1F22]">{t("an.nutrition")}</h4>
                </div>
                <ul lang={reportLanguage} className="space-y-2 text-xs text-[#475569] leading-relaxed">
                  {result.foodRecommendations.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500 flex-shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(29,31,34,0.02)] space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Droplets className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs font-bold text-[#1D1F22]">{t("an.hyd_sleep")}</h4>
                </div>
                <div className="space-y-2.5 text-xs text-[#475569] leading-relaxed">
                  <div className="rounded-xl bg-sky-50/60 border border-sky-100 p-3">
                    <p className="font-semibold text-sky-900">
                      {t("an.water_day", { n: result.hydrationRecommendation.targetLiters })}
                    </p>
                    <p lang={reportLanguage} className="mt-0.5 text-[#475569]">
                      {result.hydrationRecommendation.guidance}
                    </p>
                  </div>
                  <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3">
                    <p className="font-semibold text-indigo-900">
                      {t("an.sleep_night", { n: result.sleepRecommendation.targetHours })}
                    </p>
                    <p lang={reportLanguage} className="mt-0.5 text-[#475569]">
                      {result.sleepRecommendation.guidance}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(29,31,34,0.02)] space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-rose-50 text-[#C8161F] flex items-center justify-center">
                    <Activity className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs font-bold text-[#1D1F22]">{t("an.phys")}</h4>
                </div>
                <ul lang={reportLanguage} className="space-y-2 text-xs text-[#475569] leading-relaxed">
                  {result.physicalActivitySuggestions.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#E3202B] flex-shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(29,31,34,0.02)] space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Sun className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs font-bold text-[#1D1F22]">{t("an.daily")}</h4>
                </div>
                <ul lang={reportLanguage} className="space-y-2 text-xs text-[#475569] leading-relaxed">
                  {result.dailySuggestions.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(29,31,34,0.02)] space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <CalendarCheck className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs font-bold text-[#1D1F22]">{t("an.weekly")}</h4>
                </div>
                <ul lang={reportLanguage} className="space-y-2 text-xs text-[#475569] leading-relaxed">
                  {result.weeklySuggestions.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-500 flex-shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Recommended Specialist & Matched Database Doctor */}
            {(result.recommendedSpecialty || result.recommendedDoctor) && (
              <div className="rounded-3xl bg-gradient-to-r from-rose-50/80 via-white to-slate-50 border border-rose-200/80 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-4 min-w-0">
                  {result.recommendedDoctor?.profileImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={result.recommendedDoctor.profileImage}
                      alt={result.recommendedDoctor.name}
                      className="w-14 h-14 rounded-2xl object-cover border border-rose-200 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-2xl bg-rose-100 text-[#C8161F] font-bold text-sm flex items-center justify-center flex-shrink-0">
                      {result.recommendedDoctor ? (
                        result.recommendedDoctor.name
                          .replace(/^Dr\.?\s*/i, "")
                          .split(" ")
                          .filter(Boolean)
                          .map((w) => w[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase() || "DR"
                      ) : (
                        <Stethoscope className="w-6 h-6" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 space-y-1">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-[#C8161F]">
                      {t("an.rec", { specialty: tv(result.recommendedSpecialty || result.recommendedDoctor?.specialization || "") })}
                    </span>
                    {result.recommendedDoctor ? (
                      <>
                        <p className="text-sm font-bold text-[#1D1F22]">
                          {result.recommendedDoctor.name}{" "}
                          <span className="font-normal text-xs text-[#586577]">
                            · {result.recommendedDoctor.specialization} · ₹{result.recommendedDoctor.videoFee}
                          </span>
                        </p>
                        <p className="text-xs text-[#545B61]">
                          {result.recommendedSpecialtyReason ||
                            t("an.available_at", { hospital: result.recommendedDoctor.hospital })}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[#545B61]">
                        {result.recommendedSpecialtyReason ||
                          t("an.rec_generic", { specialty: tv(result.recommendedSpecialty || "") })}
                      </p>
                    )}
                  </div>
                </div>

                <Link
                  href={
                    result.recommendedDoctor
                      ? `/doctor/profile?id=${encodeURIComponent(result.recommendedDoctor.id)}`
                      : "/doctors"
                  }
                  className="tap inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap flex-shrink-0"
                >
                  <Stethoscope className="w-3.5 h-3.5" />
                  <span>
                    {result.recommendedDoctor ? t("an.view_consult") : t("common.browse_doctors")}
                  </span>
                </Link>
              </div>
            )}

            <div className="rounded-2xl bg-amber-50/70 border border-amber-200/80 px-4 py-3 flex items-start gap-2.5 text-[11px] text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>
                  <SafetyText k="safety.ai_disclaimer" note={false} />
                </p>
                <p className="font-semibold">
                  <SafetyText k="safety.emergency" />
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AiAssistantDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        title={t("ai.vitals_t")}
        subtitle={t("ai.vitals_s")}
        initialPrompt={t("ai.vitals_prompt", { bp: `${systolicBp || "—"}/${diastolicBp || "—"}`, sleep: sleepHours || "—" })}
        recommendedDoctor={result?.recommendedDoctor || null}
        context={{
          age: age || undefined,
          bmi: result?.bmi ?? (heightCm && weightKg ? Number((weightKg / Math.pow(heightCm / 100, 2)).toFixed(1)) : undefined),
          bmiCategory: result?.bmiCategory,
          systolicBP: systolicBp || undefined,
          diastolicBP: diastolicBp || undefined,
          bpCategory: systolicBp && diastolicBp ? bpCategory : undefined,
          heartRate: heartRate || undefined,
          sleepHours: sleepHours || undefined,
          sleepScore: result?.pillarScores?.sleep,
          overallScore: result?.wellnessScore,
          goals: healthGoals,
          diet: dietaryPreferences,
        }}
        quickPrompts={[t("ai.q1"), t("ai.q2"), t("ai.q3")]}
      />
    </section>
  );
}
