"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Sparkles, Stethoscope } from "lucide-react";
import { useLanguage } from "@/lib/language";
import UpgradeModal from "./UpgradeModal";
import CreditBadge from "./CreditBadge";
import AiAssistantDrawer from "./AiAssistantDrawer";
import type { ClientCreditStatus } from "@/lib/auth";
import { getSession } from "@/lib/auth";
import { invokeEdgeFunction } from "@/lib/supabase/client";
import { saveLatestHealthReport, type PatientHealthReport } from "@/lib/patientStore";
import {
  getStoredPersonalSuggestion,
  loadPersonalSuggestionFromServer,
  savePersonalSuggestionToServer,
  subscribePersonalSuggestion,
} from "@/lib/personalSuggestion";

const FREE_ANALYSIS_LIMIT = 3;

function getFreeAnalysisStorageKey(): string {
  const uid = getSession()?.id || "guest";
  return `aethriz_free_ai_analysis_count_${uid}`;
}

function readLocalFreeAnalysisCount(): number {
  if (typeof window === "undefined") return 0;
  try {
    const n = Number(localStorage.getItem(getFreeAnalysisStorageKey()) || "0");
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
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
  disclaimer: string;
}

export default function HealthLifestylePanel() {
  const [language] = useLanguage();
  const [age, setAge] = useState(32);
  const [heightCm, setHeightCm] = useState(168);
  const [weightKg, setWeightKg] = useState(66);
  const [activityLevel, setActivityLevel] = useState<
    "sedentary" | "light" | "moderate" | "active" | "athlete"
  >("moderate");
  const [dietaryPreferences, setDietaryPreferences] = useState("Vegetarian");
  const [foodPreferences, setFoodPreferences] = useState(
    "South Indian & North Indian home-cooked meals"
  );
  const [dailyWaterLiters, setDailyWaterLiters] = useState(2.2);
  const [sleepHours, setSleepHours] = useState(6.8);
  const [exerciseFrequencyPerWeek, setExerciseFrequencyPerWeek] = useState(3);
  const [systolicBp, setSystolicBp] = useState(120);
  const [diastolicBp, setDiastolicBp] = useState(80);
  const [heartRate, setHeartRate] = useState(72);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [lifestyleHabits, setLifestyleHabits] = useState(
    "Desk work 8 hrs/day, light evening walk"
  );
  const [moreHealthDetails, setMoreHealthDetails] = useState("");
  const [healthGoals, setHealthGoals] = useState<string[]>([
    "Blood sugar balance",
    "Better sleep",
    "Cardiovascular fitness",
  ]);
  const [consentGiven, setConsentGiven] = useState(false);

  const [credits, setCredits] = useState<ClientCreditStatus | null>(null);
  const [freeAnalysesUsed, setFreeAnalysesUsed] = useState<number>(0);
  const [result, setResult] = useState<HealthAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (!active) return;
      setFreeAnalysesUsed(readLocalFreeAnalysisCount());
      const storedSuggestion = getStoredPersonalSuggestion();
      if (storedSuggestion) {
        setMoreHealthDetails(storedSuggestion);
      }
    });

    void loadPersonalSuggestionFromServer().then((serverSuggestion) => {
      if (serverSuggestion) {
        setMoreHealthDetails(serverSuggestion);
      }
    });

    const unsubSuggestion = subscribePersonalSuggestion((nextVal) => {
      setMoreHealthDetails(nextVal);
    });

    invokeEdgeFunction<{ credits?: ClientCreditStatus }>("check-user-credits", {
      method: "GET",
    })
      .then((res) => {
        if (res.ok && res.data?.credits) setCredits(res.data.credits);
      })
      .catch(() => {});

    invokeEdgeFunction<{
      savedProfile?: Record<string, unknown>;
      consentGiven?: boolean;
      freeAnalysesUsed?: number;
      analyses?: Array<{ result: HealthAnalysisResult }>;
    }>("health-analysis", { method: "GET" })
      .then((res) => {
        const d = res.data;
        const serverUsed =
          typeof d?.freeAnalysesUsed === "number"
            ? d.freeAnalysesUsed
            : Array.isArray(d?.analyses)
            ? d.analyses.length
            : 0;
        const mergedUsed = Math.max(serverUsed, readLocalFreeAnalysisCount());
        setFreeAnalysesUsed(mergedUsed);
        writeLocalFreeAnalysisCount(mergedUsed);

        if (d?.savedProfile) {
          const p = d.savedProfile as Record<string, unknown>;
          if (p.age) setAge(Number(p.age));
          if (p.heightCm) setHeightCm(Number(p.heightCm));
          if (p.weightKg) setWeightKg(Number(p.weightKg));
          if (p.activityLevel) setActivityLevel(p.activityLevel as typeof activityLevel);
          if (p.dietaryPreferences) setDietaryPreferences(String(p.dietaryPreferences));
          if (p.foodPreferences) setFoodPreferences(String(p.foodPreferences));
          if (p.dailyWaterLiters) setDailyWaterLiters(Number(p.dailyWaterLiters));
          if (p.sleepHours) setSleepHours(Number(p.sleepHours));
          if (p.exerciseFrequencyPerWeek !== undefined)
            setExerciseFrequencyPerWeek(Number(p.exerciseFrequencyPerWeek));
          if (p.lifestyleHabits) setLifestyleHabits(String(p.lifestyleHabits));
          const savedSuggestion =
            (typeof p.personalSuggestion === "string" && p.personalSuggestion) ||
            (typeof p.moreHealthDetails === "string" && p.moreHealthDetails) ||
            "";
          if (savedSuggestion && !getStoredPersonalSuggestion().trim()) {
            setMoreHealthDetails(savedSuggestion);
          }
          if (Array.isArray(p.healthGoals)) setHealthGoals(p.healthGoals as string[]);
          if (d.consentGiven) setConsentGiven(true);
        }
        if (d?.analyses?.[0]?.result) {
          setResult(d.analyses[0].result);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      unsubSuggestion();
    };
  }, []);

  const toggleGoal = (goal: string) => {
    setHealthGoals((prev) =>
      prev.includes(goal)
        ? prev.length > 1
          ? prev.filter((g) => g !== goal)
          : prev
        : [...prev, goal]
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
    bpCategory !== "Normal" ||
    (result ? result.bmi < 18.5 || result.bmi >= 25 || result.pillarScores.sleep < 70 : false);

  const isPaidPlan = credits?.accountType === "paid";
  const isFreeLimitReached = !isPaidPlan && freeAnalysesUsed >= FREE_ANALYSIS_LIMIT;
  const freeAnalysesRemaining = Math.max(0, FREE_ANALYSIS_LIMIT - freeAnalysesUsed);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (isFreeLimitReached) {
      setShowUpgradeModal(true);
      return;
    }

    if (!consentGiven) {
      setErrorMsg(
        "Please provide consent to process your wellness & lifestyle parameters."
      );
      return;
    }

    setLoading(true);
    try {
      const suggestionText = (moreHealthDetails || getStoredPersonalSuggestion()).trim();
      if (suggestionText !== getStoredPersonalSuggestion().trim()) {
        await savePersonalSuggestionToServer(suggestionText);
      }

      const idempotencyKey = `ha-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const requestPayload = {
        language,
        ...(suggestionText ? { personalSuggestion: suggestionText } : {}),
        profile: {
          age: Number(age),
          heightCm: Number(heightCm),
          weightKg: Number(weightKg),
          systolicBp: Number(systolicBp),
          diastolicBp: Number(diastolicBp),
          heartRate: Number(heartRate),
          activityLevel,
          dietaryPreferences,
          foodPreferences,
          dailyWaterLiters: Number(dailyWaterLiters),
          sleepHours: Number(sleepHours),
          exerciseFrequencyPerWeek: Number(exerciseFrequencyPerWeek),
          lifestyleHabits,
          ...(suggestionText
            ? {
                personalSuggestion: suggestionText,
                moreHealthDetails: suggestionText,
              }
            : {}),
          healthGoals,
          consentGiven: true,
        },
      };

      const res = await invokeEdgeFunction<{
        code?: string;
        freeAnalysesUsed?: number;
        data: HealthAnalysisResult;
      }>("health-analysis", {
        method: "POST",
        idempotencyKey,
        body: requestPayload,
      });

      if (res.status === 402 || res.data?.code === "FREE_ANALYSIS_LIMIT_REACHED") {
        if (res.data?.code === "FREE_ANALYSIS_LIMIT_REACHED") {
          const usedCount = res.data?.freeAnalysesUsed ?? FREE_ANALYSIS_LIMIT;
          setFreeAnalysesUsed(usedCount);
          writeLocalFreeAnalysisCount(usedCount);
        }
        setShowUpgradeModal(true);
        setLoading(false);
        return;
      }

      let finalResult: HealthAnalysisResult | null = res.ok && res.data?.data ? res.data.data : null;

      if (!finalResult) {
        const localRes = await fetch("/api/health-analysis", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestPayload),
        });
        const localJson = await localRes.json().catch(() => ({}));
        if (localRes.ok && localJson?.data) {
          finalResult = localJson.data as HealthAnalysisResult;
        }
      }

      if (!finalResult) {
        setErrorMsg(
          res.error ||
            "AI health analysis service is unavailable. Please try again."
        );
        setLoading(false);
        return;
      }

      setResult(finalResult);
      const nextUsed = freeAnalysesUsed + 1;
      setFreeAnalysesUsed(nextUsed);
      writeLocalFreeAnalysisCount(nextUsed);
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
        bloodSugar: 100,
        sugarType: "Fasting",
        sugarCategory: "Normal",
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
        healthGoal: healthGoals[0] || "Blood sugar balance",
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
      setErrorMsg("Unable to complete analysis right now.");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteData = async () => {
    const res = await invokeEdgeFunction("health-analysis", { method: "DELETE" });
    if (res.ok) {
      setResult(null);
      setConsentGiven(false);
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
            GEMINI AI WELLNESS ENGINE · 1 CREDIT
          </span>
          <h2
            className="text-2xl font-semibold text-[#1D1F22] mt-2"
            style={{ fontFamily: "'Inter Tight', sans-serif" }}
          >
            Personalized Health & Lifestyle Analysis
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Non-diagnostic educational lifestyle insights tailored to your diet, sleep, hydration, and activity in your selected language.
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
              Free AI Runs: {freeAnalysesRemaining} / {FREE_ANALYSIS_LIMIT} left
            </span>
          )}
          <CreditBadge credits={credits} compact />
          {result && (
            <button
              type="button"
              onClick={handleDeleteData}
              className="px-3 py-1.5 rounded-full text-[11px] font-semibold text-slate-500 hover:text-red-600 hover:bg-red-50 border border-slate-200 transition-colors cursor-pointer"
            >
              Delete Saved Data
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleAnalyze} className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Age (years)</label>
          <input
            type="number"
            min={10}
            max={120}
            value={age}
            onChange={(e) => setAge(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Height (cm)</label>
          <input
            type="number"
            min={80}
            max={250}
            value={heightCm}
            onChange={(e) => setHeightCm(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Weight (kg)</label>
          <input
            type="number"
            min={20}
            max={300}
            value={weightKg}
            onChange={(e) => setWeightKg(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Activity Level</label>
          <select
            value={activityLevel}
            onChange={(e) => setActivityLevel(e.target.value as typeof activityLevel)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#DC2626]"
          >
            <option value="sedentary">Sedentary</option>
            <option value="light">Lightly Active</option>
            <option value="moderate">Moderately Active</option>
            <option value="active">Very Active</option>
            <option value="athlete">Athlete</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Dietary Preference</label>
          <input
            type="text"
            value={dietaryPreferences}
            onChange={(e) => setDietaryPreferences(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Daily Water (Liters)</label>
          <input
            type="number"
            step="0.1"
            min={0.2}
            max={12}
            value={dailyWaterLiters}
            onChange={(e) => setDailyWaterLiters(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Sleep Duration (hours)</label>
          <input
            type="number"
            step="0.5"
            min={2}
            max={16}
            value={sleepHours}
            onChange={(e) => setSleepHours(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Exercise Days / Week</label>
          <input
            type="number"
            min={0}
            max={14}
            value={exerciseFrequencyPerWeek}
            onChange={(e) => setExerciseFrequencyPerWeek(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Food Preferences</label>
          <input
            type="text"
            value={foodPreferences}
            onChange={(e) => setFoodPreferences(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Systolic BP (mmHg)</label>
          <input
            type="number"
            min={70}
            max={240}
            value={systolicBp}
            onChange={(e) => setSystolicBp(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Diastolic BP (mmHg)</label>
          <input
            type="number"
            min={40}
            max={150}
            value={diastolicBp}
            onChange={(e) => setDiastolicBp(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Resting Heart Rate (bpm)</label>
          <input
            type="number"
            min={35}
            max={200}
            value={heartRate}
            onChange={(e) => setHeartRate(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Lifestyle Habits</label>
          <input
            type="text"
            value={lifestyleHabits}
            onChange={(e) => setLifestyleHabits(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Personal Suggestion <span className="font-normal text-slate-400">(Common AI Context · Optional)</span>
          </label>
          <textarea
            rows={2}
            value={moreHealthDetails}
            onChange={(e) => {
              const next = e.target.value;
              setMoreHealthDetails(next);
            }}
            onBlur={() => {
              void savePersonalSuggestionToServer(moreHealthDetails);
            }}
            placeholder="Shared personal note (symptoms, allergies, medications, preferences, or instructions for AI)..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC2626] resize-y"
          />
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-2">Health & Fitness Goals</label>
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
                  {g}
                </button>
              );
            })}
          </div>
        </div>

        <div className="md:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer max-w-xl">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 accent-[#DC2626]"
            />
            <span>
              I consent to Aethriz AI processing my wellness parameters to generate non-diagnostic educational lifestyle insights.
            </span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 rounded-full text-xs font-semibold text-white shadow-[0_8px_20px_rgba(220,38,38,0.25)] hover:opacity-95 transition-all cursor-pointer disabled:opacity-60 flex-shrink-0"
            style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
          >
            {loading
              ? "Analysing with Gemini AI..."
              : isFreeLimitReached
              ? `Free Limit Reached (${FREE_ANALYSIS_LIMIT}/${FREE_ANALYSIS_LIMIT} Used)`
              : `Run Free AI Analysis (${freeAnalysesRemaining}/${FREE_ANALYSIS_LIMIT} left)`}
          </button>
        </div>
      </form>

      {result && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="pt-6 border-t border-slate-100 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#1D1F22]">Your Visual Health Report</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAiDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-[#C8161F] border border-rose-200/80 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Explain Vitals &amp; Next Steps</span>
              </button>
              {needsDoctorCheck && (
                <Link
                  href="/doctors"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1D1F22] hover:bg-black text-white text-xs font-semibold transition-colors"
                >
                  <Stethoscope className="w-3.5 h-3.5 text-rose-400" />
                  <span>Book a Doctor</span>
                </Link>
              )}
            </div>
          </div>

          {/* Vitals, BP, BMI & Sleep Plain-Language Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Blood Pressure &amp; HR
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    bpCategory === "Normal"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : bpCategory === "Elevated"
                      ? "bg-amber-50 text-amber-800 border border-amber-200"
                      : "bg-rose-50 text-[#C8161F] border border-rose-200"
                  }`}
                >
                  {bpCategory}
                </span>
              </div>
              <p className="text-lg font-bold text-[#1D1F22]">
                {systolicBp}/{diastolicBp} <span className="text-xs font-medium text-slate-500">mmHg · {heartRate} bpm</span>
              </p>
              <p className="text-xs text-[#545B61]">
                {bpCategory === "Normal"
                  ? "Healthy circulation. Keep sodium moderate and stay active."
                  : "Outside optimal (<120/80). Track morning readings and consider a doctor check-in."}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  BMI Score
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-[#1D1F22]">
                  {result.bmiCategory}
                </span>
              </div>
              <p className="text-lg font-bold text-[#1D1F22]">
                {result.bmi} <span className="text-xs font-medium text-slate-500">kg/m²</span>
              </p>
              <p className="text-xs text-[#545B61]">
                {result.bmi >= 18.5 && result.bmi < 25
                  ? "In the balanced range. Maintain protein, fiber, and weekly movement."
                  : "Adjust daily meal portions and activity; discuss targets with a clinician if needed."}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Sleep Score
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {sleepHours}h / night
                </span>
              </div>
              <p className="text-lg font-bold text-[#1D1F22]">
                {result.pillarScores.sleep}% <span className="text-xs font-medium text-slate-500">quality</span>
              </p>
              <p className="text-xs text-[#545B61]">
                {sleepHours >= 7
                  ? "Supporting overnight metabolic and cardiovascular recovery."
                  : "Below 7 hours — aim for an earlier wind-down and limit late caffeine."}
              </p>
            </div>
          </div>

          {/* Top Metrics & Animated Pillar Charts */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            <div className="md:col-span-5 bg-slate-50 rounded-2xl p-5 border border-slate-200/70 flex flex-col justify-between">
              <div className="flex items-center gap-4">
                <div className="relative w-24 h-24 flex-shrink-0 flex items-center justify-center">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="40" fill="none" stroke="#E2E8F0" strokeWidth="9" />
                    <motion.circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="#E3202B"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 40}
                      initial={{ strokeDashoffset: 2 * Math.PI * 40 }}
                      animate={{ strokeDashoffset: 2 * Math.PI * 40 * (1 - result.wellnessScore / 100) }}
                      transition={{ duration: 0.9, ease: "easeOut" }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-[#1D1F22]">{result.wellnessScore}</span>
                    <span className="text-[10px] text-slate-500">/ 100</span>
                  </div>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Wellness Index
                  </span>
                  <div className="text-sm font-bold text-[#1D1F22] mt-1">
                    BMI: {result.bmi} ({result.bmiCategory})
                  </div>
                  {/* Visual BMI Scale */}
                  <div className="mt-2 w-40">
                    <div className="h-2 rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 via-amber-400 to-rose-500 relative">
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
              </div>
              <p className="text-xs text-[#475569] mt-4 leading-relaxed">
                {result.lifestyleAnalysis}
              </p>
            </div>

            <div className="md:col-span-7 bg-slate-50 rounded-2xl p-5 border border-slate-200/70 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Lifestyle Pillar Breakdown
              </h3>
              {(
                [
                  ["Nutrition", result.pillarScores.nutrition, "bg-emerald-500"],
                  ["Hydration", result.pillarScores.hydration, "bg-sky-500"],
                  ["Sleep Quality", result.pillarScores.sleep, "bg-indigo-500"],
                  ["Physical Activity", result.pillarScores.activity, "bg-[#DC2626]"],
                ] as const
              ).map(([label, score, color]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-[#1D1F22]">
                    <span>{label}</span>
                    <span>{score}%</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                    <motion.div
                      className={`h-full rounded-full ${color}`}
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                      transition={{ duration: 0.75, ease: "easeOut" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recommendations Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
              <h4 className="text-xs font-bold text-[#1D1F22]">Wellness Insights</h4>
              <ul className="space-y-1.5 text-xs text-[#475569]">
                {result.wellnessInsights.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
              <h4 className="text-xs font-bold text-[#1D1F22]">Food Recommendations</h4>
              <ul className="space-y-1.5 text-xs text-[#475569]">
                {result.foodRecommendations.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
              <h4 className="text-xs font-bold text-[#1D1F22]">
                Hydration & Sleep Targets
              </h4>
              <p className="text-xs text-[#475569]">
                <strong>Water:</strong> {result.hydrationRecommendation.targetLiters} L/day —{" "}
                {result.hydrationRecommendation.guidance}
              </p>
              <p className="text-xs text-[#475569]">
                <strong>Sleep:</strong> {result.sleepRecommendation.targetHours} hrs/night —{" "}
                {result.sleepRecommendation.guidance}
              </p>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
              <h4 className="text-xs font-bold text-[#1D1F22]">Physical Activity</h4>
              <ul className="space-y-1.5 text-xs text-[#475569]">
                {result.physicalActivitySuggestions.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
              <h4 className="text-xs font-bold text-[#1D1F22]">Daily Improvements</h4>
              <ul className="space-y-1.5 text-xs text-[#475569]">
                {result.dailySuggestions.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
              <h4 className="text-xs font-bold text-[#1D1F22]">Weekly Improvements</h4>
              <ul className="space-y-1.5 text-xs text-[#475569]">
                {result.weeklySuggestions.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900">
            <strong>Medical Disclaimer:</strong> {result.disclaimer}
          </div>
        </motion.div>
      )}

      <AiAssistantDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        title="Vitals & Health Explanation"
        subtitle="Plain-language BP, BMI, sleep & next steps"
        initialPrompt="Explain my vitals, BP, BMI, and sleep scores, and give me simple next steps or let me know if I should book a doctor."
        context={{
          age: Number(age),
          bmi: result?.bmi ?? Number((weightKg / Math.pow(heightCm / 100, 2)).toFixed(1)),
          bmiCategory: result?.bmiCategory,
          systolicBP: Number(systolicBp),
          diastolicBP: Number(diastolicBp),
          bpCategory,
          heartRate: Number(heartRate),
          sleepHours: Number(sleepHours),
          sleepScore: result?.pillarScores?.sleep,
          overallScore: result?.wellnessScore,
          goals: healthGoals,
          diet: dietaryPreferences,
        }}
        quickPrompts={[
          "Explain my blood pressure in simple words",
          "What simple next steps improve my sleep score?",
          "Should I book a doctor for these vitals?",
        ]}
      />
    </section>
  );
}
