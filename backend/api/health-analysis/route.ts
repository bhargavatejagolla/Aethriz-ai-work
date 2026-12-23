import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser } from "@backend/lib/authGuard";
import { getErrorMessage } from "@backend/lib/supabase/config";

interface AnalysisPayload {
  language?: string;
  symptoms?: string;
  age: number;
  heightCm: number;
  weightKg: number;
  systolicBp: number;
  diastolicBp: number;
  heartRate: number;
  dailyWaterLiters: number;
  sleepHours: number;
  exerciseFrequencyPerWeek: number;
  activityLevel: string;
  dietaryPreferences: string;
  foodPreferences: string;
  lifestyleHabits: string;
  healthGoals: string[];
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-flash-lite-latest";

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "GEMINI_API_KEY is not configured in .env." },
        { status: 500 }
      );
    }

    const body = (await req.json()) as Partial<AnalysisPayload>;
    const age = Number(body.age || 0);
    const heightCm = Number(body.heightCm || 0);
    const weightKg = Number(body.weightKg || 0);
    const systolicBp = Number(body.systolicBp || 0);
    const diastolicBp = Number(body.diastolicBp || 0);
    const heartRate = Number(body.heartRate || 0);
    const dailyWaterLiters = Number(body.dailyWaterLiters || 0);
    const sleepHours = Number(body.sleepHours || 0);
    const exerciseFrequencyPerWeek = Number(body.exerciseFrequencyPerWeek || 0);
    const activityLevel = String(body.activityLevel || "moderate");
    const dietaryPreferences = String(body.dietaryPreferences || "Balanced");
    const foodPreferences = String(body.foodPreferences || "Home-cooked meals");
    const lifestyleHabits = String(body.lifestyleHabits || "");
    const healthGoals = Array.isArray(body.healthGoals) ? body.healthGoals.map(String) : [];
    const symptoms = String(body.symptoms || "").trim();
    const language = String(body.language || "en");

    if (!age || !heightCm || !weightKg || !systolicBp || !diastolicBp || !heartRate || !sleepHours) {
      return NextResponse.json(
        { success: false, error: "Please provide all required health parameters." },
        { status: 400 }
      );
    }

    const heightM = Math.max(0.5, heightCm / 100);
    const bmi = Number((weightKg / (heightM * heightM)).toFixed(1));
    const bmiCategory =
      bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal" : bmi < 30 ? "Overweight" : "Obese";

    const prompt = [
      "You are AETHRIZ, a careful, non-diagnostic wellness & lifestyle AI assistant.",
      `Respond in language code: ${language}.`,
      "Analyze the user's combined health parameters AND reported symptoms below.",
      "Do NOT diagnose diseases or prescribe medicines. Keep advice practical, clear, and tailored specifically to the user's symptoms and vitals.",
      "",
      `Parameters:
- Age: ${age} years
- Height: ${heightCm} cm
- Weight: ${weightKg} kg
- BMI: ${bmi} (${bmiCategory})
- Blood Pressure: ${systolicBp}/${diastolicBp} mmHg
- Resting Heart Rate: ${heartRate} bpm
- Water intake: ${dailyWaterLiters} L/day
- Sleep: ${sleepHours} hours/night
- Exercise: ${exerciseFrequencyPerWeek} days/week (${activityLevel})
- Diet: ${dietaryPreferences}
- Food preferences: ${foodPreferences}
- Lifestyle habits: ${lifestyleHabits || "Not specified"}
- Goals: ${healthGoals.join(", ") || "General wellness"}
- Reported symptoms / health issues: ${symptoms || "None reported"}`,
      "",
      "Return ONLY valid JSON matching this exact schema (no markdown, no extra text):",
      `{
  "wellnessScore": number (0-100),
  "bmi": ${bmi},
  "bmiCategory": "${bmiCategory}",
  "lifestyleAnalysis": "3-4 sentence combined summary addressing BOTH the vitals AND specifically the reported symptoms",
  "wellnessInsights": ["3-5 specific bullet points linking vitals and symptoms"],
  "foodRecommendations": ["2-4 tailored meal suggestions"],
  "hydrationRecommendation": { "targetLiters": number, "guidance": "short guidance" },
  "sleepRecommendation": { "targetHours": number, "guidance": "short guidance" },
  "physicalActivitySuggestions": ["2-3 safe activity tips considering symptoms"],
  "dailySuggestions": ["2-3 daily action steps"],
  "weeklySuggestions": ["2-3 weekly checkpoints"],
  "pillarScores": { "nutrition": number, "hydration": number, "sleep": number, "activity": number },
  "recommendedSpecialty": "Single best medical specialty name (e.g. Cardiology, Orthopedics, Endocrinology, General Physician, Neurology, Dermatology, Gastroenterology)",
  "recommendedSpecialtyReason": "1 short sentence explaining why this specialty fits the user's vitals and symptoms",
  "disclaimer": "Short non-diagnostic medical disclaimer"
}`,
    ].join("\n");

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(25000),
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text().catch(() => "");
      console.error("[Health Analysis Gemini Error]:", geminiRes.status, errText);
      return NextResponse.json(
        { success: false, error: `Gemini API error (${geminiRes.status}).` },
        { status: 502 }
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText =
      geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = extractJsonObject(String(rawText));

    if (!parsed) {
      return NextResponse.json(
        { success: false, error: "Gemini returned an invalid analysis format." },
        { status: 502 }
      );
    }

    const clampScore = (val: unknown, fallback: number) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fallback;
    };

    const asStringArray = (val: unknown, fallback: string[]) =>
      Array.isArray(val) && val.length > 0 ? val.map((v) => String(v)) : fallback;

    const pScores =
      parsed.pillarScores && typeof parsed.pillarScores === "object"
        ? (parsed.pillarScores as Record<string, unknown>)
        : {};
    const hyd =
      parsed.hydrationRecommendation && typeof parsed.hydrationRecommendation === "object"
        ? (parsed.hydrationRecommendation as Record<string, unknown>)
        : {};
    const slp =
      parsed.sleepRecommendation && typeof parsed.sleepRecommendation === "object"
        ? (parsed.sleepRecommendation as Record<string, unknown>)
        : {};

    const recommendedSpecialty = String(parsed.recommendedSpecialty || "").trim();
    const recommendedSpecialtyReason = String(parsed.recommendedSpecialtyReason || "").trim();

    // Match verified doctor in Supabase database for the recommended specialty
    let recommendedDoctor: {
      id: string;
      name: string;
      specialization: string;
      hospital: string;
      videoFee: number;
      profileImage: string | null;
    } | null = null;

    if (recommendedSpecialty) {
      const { data: verifiedDocs } = await auth.supabaseAdmin
        .from("doctor_profiles")
        .select("id, name, specialization, availability, profile_image, verification_status")
        .eq("verification_status", "verified");

      if (Array.isArray(verifiedDocs) && verifiedDocs.length > 0) {
        const needle = recommendedSpecialty.toLowerCase();
        const root = needle.slice(0, Math.min(needle.length, 6));
        const match =
          verifiedDocs.find((d) =>
            String(d.specialization || "").toLowerCase().includes(needle)
          ) ||
          verifiedDocs.find((d) => {
            const spec = String(d.specialization || "").toLowerCase();
            return spec.includes(root) || needle.includes(spec.slice(0, Math.min(spec.length, 6)));
          }) ||
          null;

        if (match) {
          const avail =
            match.availability && typeof match.availability === "object" && !Array.isArray(match.availability)
              ? (match.availability as Record<string, unknown>)
              : {};
          recommendedDoctor = {
            id: match.id,
            name: match.name || "AETHRIZ Specialist",
            specialization: match.specialization || recommendedSpecialty,
            hospital: String(avail.hospital || "AETHRIZ Clinical Network"),
            videoFee: typeof avail.videoFee === "number" ? avail.videoFee : 800,
            profileImage: match.profile_image || null,
          };
        }
      }
    }

    const result = {
      wellnessScore: clampScore(parsed.wellnessScore, 75),
      bmi,
      bmiCategory,
      lifestyleAnalysis: String(parsed.lifestyleAnalysis || ""),
      wellnessInsights: asStringArray(parsed.wellnessInsights, []),
      foodRecommendations: asStringArray(parsed.foodRecommendations, []),
      hydrationRecommendation: {
        targetLiters: Number.isFinite(Number(hyd.targetLiters))
          ? Number(hyd.targetLiters)
          : Math.max(2.5, Number((weightKg * 0.035).toFixed(1))),
        guidance: String(hyd.guidance || "Stay consistently hydrated across the day."),
      },
      sleepRecommendation: {
        targetHours: Number.isFinite(Number(slp.targetHours)) ? Number(slp.targetHours) : 7.5,
        guidance: String(slp.guidance || "Aim for 7–8 hours of consistent sleep."),
      },
      physicalActivitySuggestions: asStringArray(parsed.physicalActivitySuggestions, []),
      dailySuggestions: asStringArray(parsed.dailySuggestions, []),
      weeklySuggestions: asStringArray(parsed.weeklySuggestions, []),
      pillarScores: {
        nutrition: clampScore(pScores.nutrition, 75),
        hydration: clampScore(pScores.hydration, 75),
        sleep: clampScore(pScores.sleep, 75),
        activity: clampScore(pScores.activity, 75),
      },
      symptoms: symptoms || undefined,
      recommendedSpecialty: recommendedSpecialty || undefined,
      recommendedSpecialtyReason: recommendedSpecialtyReason || undefined,
      recommendedDoctor,
      disclaimer: String(
        parsed.disclaimer ||
          "This AI-generated analysis is educational and non-diagnostic. Consult a qualified doctor for medical advice."
      ),
    };

    return NextResponse.json({ success: true, data: result });
  } catch (err: unknown) {
    console.error("[Health Analysis POST Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to generate AI analysis.") },
      { status: 500 }
    );
  }
}
