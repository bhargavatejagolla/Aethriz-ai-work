import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser } from "@backend/lib/authGuard";
import { rateLimited } from "@backend/lib/rateLimit";
import { sanitizeMultilineText, stripControlChars } from "@backend/lib/security";
import { resolveAiLanguage } from "@backend/lib/aiLanguage";
import { askGeminiInLanguage } from "@backend/lib/gemini";
import { parseAnalysis, readableAnalysis } from "@backend/lib/healthAnalysis";
import { validateReadings } from "@backend/lib/safety";

interface AnalysisPayload {
  language?: string;
  simple?: boolean;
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

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    if (rateLimited(`health-analysis:${auth.userId}`, 15, 10 * 60_000)) {
      return NextResponse.json(
        { success: false, error: "Too many analysis requests. Please wait a few minutes." },
        { status: 429 }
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
    const activityLevel = stripControlChars(body.activityLevel || "moderate", 60) || "moderate";
    const dietaryPreferences = stripControlChars(body.dietaryPreferences || "Not specified", 120) || "Not specified";
    const foodPreferences = stripControlChars(body.foodPreferences || "Not specified", 240) || "Not specified";
    const lifestyleHabits = stripControlChars(body.lifestyleHabits || "", 400);
    const healthGoals = Array.isArray(body.healthGoals)
      ? body.healthGoals.slice(0, 12).map((g) => stripControlChars(g, 80)).filter(Boolean)
      : [];
    const symptoms = sanitizeMultilineText(body.symptoms || "", 1200);
    const language = resolveAiLanguage(body.language);

    const invalid = validateReadings({ ...body, height: body.heightCm, weight: body.weightKg });
    if (invalid) return NextResponse.json({ success: false, error: invalid }, { status: 400 });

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
  "recommendedSpecialty": "Single best medical specialty name, always in English (e.g. Cardiology, Orthopedics, Endocrinology, General Physician, Neurology, Dermatology, Gastroenterology)",
  "recommendedSpecialtyReason": "1 short sentence explaining why this specialty fits the user's vitals and symptoms"
}`,
    ].join("\n");

    const analysis = await askGeminiInLanguage({
      system: prompt,
      user: "Write the analysis now.",
      language,
      simple: body.simple === true,
      parse: parseAnalysis,
      readable: readableAnalysis,
    });
    if (!analysis.ok) {
      return NextResponse.json(
        { success: false, code: analysis.code },
        { status: analysis.code === "AI_UNAVAILABLE" ? 503 : 502 }
      );
    }
    const { recommendedSpecialty, recommendedSpecialtyReason, ...written } = analysis.data;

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
      ...written,
      language,
      bmi,
      bmiCategory,
      symptoms: symptoms || undefined,
      recommendedSpecialty: recommendedSpecialty || undefined,
      recommendedSpecialtyReason: recommendedSpecialtyReason || undefined,
      recommendedDoctor,
    };

    return NextResponse.json({ success: true, data: result });
  } catch (err: unknown) {
    console.error("[Health Analysis POST Error]:", err);
    return NextResponse.json(
      { success: false, code: "AI_UNAVAILABLE" },
      { status: 500 }
    );
  }
}
