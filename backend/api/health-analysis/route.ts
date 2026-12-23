import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

function readEnvVarFromDisk(key: string): string {
  const direct = process.env[key]?.trim();
  if (direct) return direct;
  try {
    const envPath = path.resolve(process.cwd(), ".env");
    if (!fs.existsSync(envPath)) return "";
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      if (trimmed.slice(0, eq).trim() === key) {
        return trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // ignore disk read errors
  }
  return "";
}

interface HealthProfileInput {
  age?: number;
  heightCm?: number;
  weightKg?: number;
  activityLevel?: string;
  dietaryPreferences?: string;
  foodPreferences?: string;
  dailyWaterLiters?: number;
  sleepHours?: number;
  exerciseFrequencyPerWeek?: number;
  lifestyleHabits?: string;
  personalSuggestion?: string;
  healthGoals?: string[];
  systolicBp?: number;
  diastolicBp?: number;
  heartRate?: number;
}

function computeFallbackAnalysis(p: HealthProfileInput) {
  const heightM = Math.max(1.0, Number(p.heightCm || 168) / 100);
  const weightKg = Math.max(25, Number(p.weightKg || 66));
  const bmi = Number((weightKg / (heightM * heightM)).toFixed(1));
  const bmiCategory =
    bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal" : bmi < 30 ? "Overweight" : "Obese";
  const water = Number(p.dailyWaterLiters || 2.2);
  const sleep = Number(p.sleepHours || 7);
  const exercise = Number(p.exerciseFrequencyPerWeek ?? 3);

  const nutritionScore = bmi >= 18.5 && bmi < 25 ? 84 : 70;
  const hydrationScore = Math.min(100, Math.round((water / 2.7) * 100));
  const sleepScore = Math.min(100, Math.max(40, Math.round((sleep / 8) * 100)));
  const activityScore = Math.min(100, Math.max(40, Math.round((exercise / 5) * 100)));
  const wellnessScore = Math.round(
    (nutritionScore + hydrationScore + sleepScore + activityScore) / 4
  );

  return {
    wellnessScore,
    bmi,
    bmiCategory,
    lifestyleAnalysis: `Your BMI is ${bmi} (${bmiCategory}) with ${sleep} hrs/night sleep and ${water} L/day hydration. Overall wellness index is ${wellnessScore}/100.`,
    wellnessInsights: [
      `BMI (${bmi}) is in the ${bmiCategory} range`,
      `Sleep duration (${sleep} hrs) scores ${sleepScore}/100 for recovery`,
      `Hydration (${water} L/day) supports metabolic and cardiovascular balance`,
    ],
    foodRecommendations: [
      "Fill half your plate with fiber-rich vegetables and leafy greens",
      "Include lean protein at every meal to stabilize post-meal blood sugar",
      "Limit ultra-processed snacks and added sugars",
    ],
    hydrationRecommendation: {
      targetLiters: 2.7,
      guidance: "Sip water steadily across the morning and afternoon.",
    },
    sleepRecommendation: {
      targetHours: 7.5,
      guidance: "Keep a consistent sleep-wake window and dim screens 45 min before bed.",
    },
    physicalActivitySuggestions: [
      "Aim for 150 minutes of moderate aerobic movement per week",
      "Add a 10–15 minute brisk walk after dinner",
    ],
    dailySuggestions: [
      "Drink 500 ml water within 30 minutes of waking",
      "Stand and stretch for 3 minutes every hour of desk work",
    ],
    weeklySuggestions: [
      "Track blood pressure and weight once weekly at the same time",
      "Plan balanced home-cooked meals ahead for busy weekdays",
    ],
    pillarScores: {
      nutrition: nutritionScore,
      hydration: hydrationScore,
      sleep: sleepScore,
      activity: activityScore,
    },
    disclaimer:
      "Educational wellness insights only — confirm any diagnosis or treatment changes with a qualified clinician.",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const profile = (body?.profile || {}) as HealthProfileInput;
    const language = typeof body?.language === "string" ? body.language : "English";
    const personalSuggestion =
      typeof body?.personalSuggestion === "string"
        ? body.personalSuggestion
        : profile.personalSuggestion || "";

    const fallback = computeFallbackAnalysis(profile);
    const geminiKey =
      readEnvVarFromDisk("GEMINI_API_KEY") || readEnvVarFromDisk("GOOGLE_API_KEY");
    const model = readEnvVarFromDisk("GEMINI_MODEL") || "gemini-flash-lite-latest";

    if (geminiKey) {
      try {
        const sysPrompt = `You are AETHRIZ AI Clinical & Lifestyle Analyst. Analyze the user's health profile and vitals (including BP ${profile.systolicBp ?? 120}/${profile.diastolicBp ?? 80} mmHg, HR ${profile.heartRate ?? 72} bpm, BMI ${fallback.bmi}, sleep ${profile.sleepHours ?? 7}h) in ${language}. Return ONLY valid JSON matching this exact structure:
{
  "wellnessScore": number (0-100),
  "bmi": number,
  "bmiCategory": string,
  "lifestyleAnalysis": string (2-3 plain-language sentences explaining vitals, BP, BMI, and sleep),
  "wellnessInsights": string[] (3 items),
  "foodRecommendations": string[] (3 items),
  "hydrationRecommendation": { "targetLiters": number, "guidance": string },
  "sleepRecommendation": { "targetHours": number, "guidance": string },
  "physicalActivitySuggestions": string[] (2-3 items),
  "dailySuggestions": string[] (2-3 simple next steps),
  "weeklySuggestions": string[] (2 items, including booking a doctor if vitals are elevated),
  "pillarScores": { "nutrition": number, "hydration": number, "sleep": number, "activity": number },
  "disclaimer": string
}`;

        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sysPrompt }] },
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: `Profile: ${JSON.stringify(profile)}${
                        personalSuggestion ? `\nPersonal Note: ${personalSuggestion}` : ""
                      }`,
                    },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.35,
                responseMimeType: "application/json",
              },
            }),
          }
        );

        if (gRes.ok) {
          const gData = await gRes.json();
          const rawText = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (rawText) {
            const cleaned = rawText
              .replace(/^```json\s*/i, "")
              .replace(/^```\s*/i, "")
              .replace(/```\s*$/i, "")
              .trim();
            const parsed = JSON.parse(cleaned) as Record<string, unknown>;
            if (typeof parsed?.wellnessScore === "number" && typeof parsed?.lifestyleAnalysis === "string") {
              return NextResponse.json({ data: { ...fallback, ...parsed, bmi: fallback.bmi } });
            }
          }
        }
      } catch {
        // fall through to deterministic fallback
      }
    }

    return NextResponse.json({ data: fallback });
  } catch {
    return NextResponse.json({ error: "Invalid health analysis payload." }, { status: 400 });
  }
}
