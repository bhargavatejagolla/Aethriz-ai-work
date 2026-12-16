"use client";

import React, { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Camera,
  Upload,
  Utensils,
  Package,
  CupSoda,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Flame,
  Dumbbell,
  Wheat,
  Droplets,
} from "lucide-react";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import UpgradeModal from "@/components/ai/UpgradeModal";
import PersonalSuggestionBox from "@/components/ai/PersonalSuggestionBox";
import { useLanguage } from "@/lib/language";
import { invokeEdgeFunction } from "@/lib/supabase/client";
import { getStoredPersonalSuggestion } from "@/lib/personalSuggestion";

type ScanCategory = "plate" | "packaged" | "beverage";

interface ScanResult {
  name: string;
  category: string;
  healthScore: number;
  calories: number;
  protein: number;
  fiber: number;
  carbs: number;
  sugar: number;
  fats: number;
  verdict: string;
  recommendations: string[];
}

const SAMPLE_PRESETS: Array<{ id: string; label: string; type: ScanCategory; data: ScanResult }> = [
  {
    id: "thali",
    label: "Home Meal Plate",
    type: "plate",
    data: {
      name: "Dal Tadka, Brown Rice & Bhindi",
      category: "Home Cooked Meal Plate",
      healthScore: 91,
      calories: 420,
      protein: 16,
      fiber: 9.5,
      carbs: 62,
      sugar: 4,
      fats: 11,
      verdict: "Balanced high-fibre Indian meal with steady energy release.",
      recommendations: [
        "Great fibre and plant protein balance from dal and vegetables.",
        "Add a small bowl of curd or salad for extra gut support.",
        "A 10-minute walk after eating keeps blood sugar steady.",
      ],
    },
  },
  {
    id: "granola",
    label: "Packaged Snack",
    type: "packaged",
    data: {
      name: "Almond & Flax Seed Granola",
      category: "Packaged Food",
      healthScore: 84,
      calories: 220,
      protein: 8.5,
      fiber: 6.2,
      carbs: 24,
      sugar: 4.5,
      fats: 9.8,
      verdict: "Clean snack with good soluble fibre and low added sugar.",
      recommendations: [
        "Keep portion to 1 small bowl (45g) to manage calories.",
        "Pair with unsweetened milk or plain yogurt.",
      ],
    },
  },
  {
    id: "drink",
    label: "Sweet Beverage",
    type: "beverage",
    data: {
      name: "Packaged Mango Drink (250ml)",
      category: "Beverage",
      healthScore: 38,
      calories: 145,
      protein: 0.2,
      fiber: 0.3,
      carbs: 35,
      sugar: 32,
      fats: 0,
      verdict: "High added sugar with almost no fibre or protein.",
      recommendations: [
        "High sugar can spike blood glucose quickly.",
        "Swap with fresh whole fruit, coconut water, or plain buttermilk.",
      ],
    },
  },
];

export default function FoodScannerPage() {
  const [language] = useLanguage();
  const [scanType, setScanType] = useState<ScanCategory>("plate");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [foodQuery, setFoodQuery] = useState<string>("");
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [scanError, setScanError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runAnalysis = async (label: string, imageDataUrl?: string | null) => {
    setScanning(true);
    setScanError("");
    try {
      const fnName = scanType === "packaged" ? "product-scan" : "food-scan";
      const personalSuggestion = getStoredPersonalSuggestion().trim();
      const res = await invokeEdgeFunction<{
        code?: string;
        data?: {
          foodName?: string;
          productName?: string;
          healthScore?: number;
          calories?: number;
          protein?: number;
          fiber?: number;
          carbs?: number;
          sugar?: number;
          fats?: number;
          summary?: string;
          recommendations?: string[];
        };
      }>(fnName, {
        method: "POST",
        body: {
          query: label || "Food image scan",
          scanType,
          language,
          ...(personalSuggestion ? { personalSuggestion } : {}),
          ...(imageDataUrl ? { imageBase64: imageDataUrl } : {}),
        },
      });

      if (res.status === 402 || res.data?.code === "NO_CREDITS") {
        setShowUpgradeModal(true);
        setScanning(false);
        return;
      }

      if (res.ok && res.data?.data) {
        const d = res.data.data;
        setResult({
          name: d.foodName || d.productName || label || "Scanned Food",
          category:
            scanType === "plate"
              ? "Food Plate"
              : scanType === "packaged"
              ? "Packaged Food"
              : "Beverage",
          healthScore: d.healthScore ?? 0,
          calories: d.calories ?? 0,
          protein: d.protein ?? 0,
          fiber: d.fiber ?? 0,
          carbs: d.carbs ?? 0,
          sugar: d.sugar ?? 0,
          fats: d.fats ?? 0,
          verdict: d.summary || "Analysis completed.",
          recommendations: d.recommendations || [],
        });
      } else {
        setResult(null);
        setScanError(
          res.error ||
            "Unable to complete food scan. Please sign in and try again."
        );
      }
    } catch {
      setResult(null);
      setScanError("AI Food Scanner service is currently unavailable. Please try again.");
    } finally {
      setScanning(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      setPreviewUrl(dataUrl);
      void runAnalysis(file.name.replace(/\.[^.]+$/, ""), dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const scoreColor = (s: number) =>
    s >= 75
      ? { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", stroke: "#10B981" }
      : s >= 55
      ? { badge: "bg-amber-50 text-amber-700 border-amber-200", stroke: "#F59E0B" }
      : { badge: "bg-rose-50 text-[#C8161F] border-rose-200", stroke: "#E3202B" };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1D1F22] pb-20 relative overflow-x-hidden">
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 h-72 opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% 0%, rgba(16, 185, 129, 0.12), transparent 70%)",
        }}
      />

      <PatientNavbar activeTab="food-scanner" />
      <UpgradeModal open={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />

      <main className="relative z-10 max-w-[1100px] mx-auto px-4 sm:px-6 pt-8 space-y-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 mb-1">
              AI NUTRITION & LABEL SCANNER
            </p>
            <h1
              className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Scan Your Food
            </h1>
            <p className="text-sm text-[#545B61] mt-1">
              Upload a photo of your plate, packaged snack, or drink for instant nutrition & dietary advice.
            </p>
          </div>
        </motion.div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2.5">
          {(
            [
              { id: "plate", label: "Food Plate", icon: Utensils },
              { id: "packaged", label: "Packaged Food", icon: Package },
              { id: "beverage", label: "Snack / Beverage", icon: CupSoda },
            ] as const
          ).map((cat) => {
            const Icon = cat.icon;
            const active = scanType === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setScanType(cat.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                  active
                    ? "bg-[#1D1F22] text-white border-[#1D1F22] shadow-sm"
                    : "bg-white text-[#545B61] border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Common Personal Suggestion Box */}
        <PersonalSuggestionBox compact />

        {/* Upload & Quick Test Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Upload Dropzone */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="lg:col-span-7 bg-white rounded-[28px] p-6 sm:p-8 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)] flex flex-col justify-between"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-3xl border-2 border-dashed border-slate-300 hover:border-[#E3202B] bg-slate-50/70 hover:bg-rose-50/30 transition-all p-8 text-center cursor-pointer group"
            >
              {previewUrl ? (
                <div className="space-y-3">
                  <img
                    src={previewUrl}
                    alt={fileName || "Food preview"}
                    className="max-h-44 mx-auto rounded-2xl object-cover shadow-sm"
                  />
                  <p className="text-xs font-semibold text-[#1D1F22]">
                    {fileName} — Tap to change photo
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 shadow-xs text-[#E3202B] flex items-center justify-center mx-auto group-hover:scale-105 transition-transform">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-[#1D1F22]">
                      Tap to Take Photo or Upload Image
                    </p>
                    <p className="text-xs text-[#545B61] mt-1">
                      Works with home plates, ingredient labels, snacks, and drinks
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold">
                    <Upload className="w-3.5 h-3.5" />
                    Choose Image
                  </span>
                </div>
              )}
            </button>

            {/* Optional Quick Text Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (foodQuery.trim()) void runAnalysis(foodQuery.trim());
              }}
              className="mt-4 flex items-center gap-2"
            >
              <input
                type="text"
                value={foodQuery}
                onChange={(e) => setFoodQuery(e.target.value)}
                placeholder="Or type a food name (e.g. Masala Dosa, Oat Milk)..."
                className="flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-rose-200"
              />
              <button
                type="submit"
                disabled={scanning || !foodQuery.trim()}
                className="px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
              >
                {scanning ? "Scanning..." : "Analyse"}
              </button>
            </form>

            {scanError && (
              <div className="mt-3 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-medium text-[#C8161F]">
                {scanError}
              </div>
            )}
          </motion.section>

          {/* 1-Tap Visual Samples */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="lg:col-span-5 bg-white rounded-[28px] p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)] flex flex-col justify-between"
          >
            <div>
              <h2 className="text-base font-bold text-[#1D1F22] mb-1">Quick Sample Scans</h2>
              <p className="text-xs text-[#545B61] mb-4">
                No photo handy? Tap any item below to see an instant visual breakdown.
              </p>

              <div className="space-y-2.5">
                {SAMPLE_PRESETS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setScanType(sample.type);
                      setPreviewUrl(null);
                      void runAnalysis(sample.data.name);
                    }}
                    className="w-full text-left p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 hover:bg-white hover:border-rose-200 hover:shadow-xs transition-all flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#1D1F22]">{sample.data.name}</p>
                      <p className="text-[11px] text-[#545B61]">{sample.label}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-[#1D1F22]">
                      Try →
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200/70 text-[11px] text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>Photos are analysed privately and never stored.</span>
            </div>
          </motion.section>
        </div>

        {/* Animated Nutrition Results Card */}
        <AnimatePresence mode="wait">
          {result && (
            <motion.section
              key={result.name}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="bg-white rounded-[28px] p-6 sm:p-8 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.05)] space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
                <div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border mb-2 ${
                      scoreColor(result.healthScore).badge
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    {result.category} • Score {result.healthScore}/100
                  </span>
                  <h2 className="text-2xl font-bold text-[#1D1F22]">{result.name}</h2>
                  <p className="text-sm text-[#545B61] mt-1">{result.verdict}</p>
                </div>
              </div>

              {/* 4 Macro Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {[
                  { label: "Calories", value: `${result.calories} kcal`, icon: Flame, color: "text-orange-600 bg-orange-50" },
                  { label: "Protein", value: `${result.protein} g`, icon: Dumbbell, color: "text-emerald-600 bg-emerald-50" },
                  { label: "Fibre", value: `${result.fiber} g`, icon: Wheat, color: "text-sky-600 bg-sky-50" },
                  { label: "Sugar", value: `${result.sugar} g`, icon: Droplets, color: "text-rose-600 bg-rose-50" },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <div
                      key={m.label}
                      className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4"
                    >
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2.5 ${m.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <p className="text-xs text-[#545B61] font-medium">{m.label}</p>
                      <p className="text-xl font-bold text-[#1D1F22] mt-0.5">{m.value}</p>
                    </div>
                  );
                })}
              </div>

              {/* Dietary Recommendations */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                  {result.healthScore < 60 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  )}
                  Dietary Recommendations
                </h3>
                <ul className="space-y-2 text-sm text-[#1D1F22]">
                  {result.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B] mt-2 flex-shrink-0" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
