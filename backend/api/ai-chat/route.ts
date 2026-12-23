import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getSupabasePublishableKey, getSupabaseUrl, WEBSITE_DB_SCHEMA } from "@backend/lib/supabase/config";
import { createClient } from "@supabase/supabase-js";

interface HealthContext {
  age?: number;
  bmi?: number;
  bmiCategory?: string;
  systolicBP?: number;
  diastolicBP?: number;
  bpCategory?: string;
  heartRate?: number;
  fastingGlucose?: number;
  hba1c?: number;
  totalCholesterol?: number;
  ldl?: number;
  hdl?: number;
  triglycerides?: number;
  symptoms?: string[];
  goals?: string[];
  diet?: string;
  personalSuggestion?: string;
  overallScore?: number;
}

async function resolvePersonalSuggestion(req: NextRequest, bodyVal?: unknown, ctxVal?: unknown): Promise<string> {
  const direct =
    (typeof bodyVal === "string" ? bodyVal.trim() : "") ||
    (typeof ctxVal === "string" ? ctxVal.trim() : "");
  if (direct) return direct;

  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return "";

  try {
    const authClient = createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
      db: { schema: WEBSITE_DB_SCHEMA },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await authClient.auth.getUser(token);
    const userId = data?.user?.id;
    if (!userId) return "";

    const admin = getSupabaseAdminClient();
    const { data: healthRow } = await admin
      .from("health_details")
      .select("other_details")
      .eq("user_id", userId)
      .maybeSingle();

    if (healthRow?.other_details) {
      const parsed = JSON.parse(healthRow.other_details) as { personalSuggestion?: unknown };
      if (typeof parsed?.personalSuggestion === "string" && parsed.personalSuggestion.trim()) {
        return parsed.personalSuggestion.trim();
      }
    }
  } catch {
    // non-fatal lookup fallback
  }
  return "";
}

function buildPersonalizedClinicalReply(prompt: string, ctx: HealthContext): {
  reply: string;
  actionTips: string[];
} {
  const q = prompt.toLowerCase();
  const hba1c = ctx.hba1c ?? 5.7;
  const glucose = ctx.fastingGlucose ?? 96;
  const sys = ctx.systolicBP ?? 118;
  const dia = ctx.diastolicBP ?? 76;
  const bpCat = ctx.bpCategory || "Normal";
  const hr = ctx.heartRate ?? 72;
  const bmi = ctx.bmi ?? 23.1;
  const ldl = ctx.ldl ?? 108;
  const hdl = ctx.hdl ?? 52;
  const score = ctx.overallScore ?? 84;

  if (q.includes("hba1c") || q.includes("a1c") || q.includes("sugar") || q.includes("glucose") || q.includes("diabet")) {
    const status =
      hba1c >= 6.5
        ? "in the diabetic range and needs prompt physician follow-up"
        : hba1c >= 5.7
        ? "in the pre-diabetic / borderline range"
        : "in the healthy optimal range (< 5.7%)";
    return {
      reply: `Your latest HbA1c is ${hba1c}% (with fasting glucose ${glucose} mg/dL), which is ${status}. HbA1c measures the percentage of hemoglobin coated with glucose over the past 8–12 weeks, giving a reliable picture of long-term glycemic control.`,
      actionTips: [
        "Pair carbohydrates with 20–25g protein or soluble fiber to blunt post-meal glucose spikes",
        "Take a 15-minute brisk walk after dinner to improve insulin sensitivity",
        "Recheck fasting glucose and HbA1c in 12 weeks and review with your physician",
      ],
    };
  }

  if (q.includes("bp") || q.includes("blood pressure") || q.includes("hypertens") || q.includes("pressure")) {
    return {
      reply: `Your recorded blood pressure is ${sys}/${dia} mmHg (${bpCat}) with a resting heart rate of ${hr} bpm. Maintaining systolic pressure below 120 mmHg and diastolic below 80 mmHg protects arterial elasticity and reduces long-term cardiovascular load.`,
      actionTips: [
        "Keep daily sodium under 2,000 mg and prioritize potassium-rich foods (spinach, bananas, lentils)",
        "Measure BP seated after 5 minutes of rest at the same time each morning",
        "Practice 5 minutes of slow nasal breathing (4s inhale / 6s exhale) to lower sympathetic tone",
      ],
    };
  }

  if (q.includes("cholest") || q.includes("ldl") || q.includes("hdl") || q.includes("lipid") || q.includes("trigly")) {
    return {
      reply: `Your lipid profile shows LDL at ${ldl} mg/dL and HDL at ${hdl} mg/dL. Keeping LDL below 100 mg/dL while supporting protective HDL (> 45–50 mg/dL) helps minimize arterial plaque buildup.`,
      actionTips: [
        "Replace refined oils and trans fats with olive oil, walnuts, flaxseed, or fatty fish",
        "Add oats, chia, or legumes daily for beta-glucan soluble fiber to bind LDL cholesterol",
        "Aim for 150 minutes of moderate aerobic activity per week",
      ],
    };
  }

  if (q.includes("heart") || q.includes("pulse") || q.includes("bpm") || q.includes("cardio")) {
    return {
      reply: `Your resting heart rate is ${hr} bpm alongside a blood pressure of ${sys}/${dia} mmHg (${bpCat}). A resting heart rate between 60–80 bpm generally indicates balanced autonomic recovery and cardiovascular efficiency.`,
      actionTips: [
        "Stay hydrated (2.5–3 L/day) and keep caffeine before 2 PM",
        "Include Zone 2 cardio (brisk walking or cycling) 3–4 times weekly",
        "Consult a cardiologist promptly if you experience palpitations, dizziness, or chest tightness",
      ],
    };
  }

  if (q.includes("diet") || q.includes("food") || q.includes("eat") || q.includes("meal") || q.includes("nutrition")) {
    return {
      reply: `Based on your current health score (${score}/100), HbA1c (${hba1c}%), and BMI (${bmi}), a balanced anti-inflammatory plate works best: half non-starchy vegetables, one quarter lean protein, and one quarter high-fiber complex carbs.`,
      actionTips: [
        "Start meals with fiber/vegetables before eating rice, bread, or starches",
        "Pair carbohydrates with protein and healthy fats to steady blood glucose",
        "Space dinner at least 2.5–3 hours before sleep for better overnight glucose recovery",
      ],
    };
  }

  if (q.includes("shoulder") || q.includes("back") || q.includes("pain") || q.includes("neck") || q.includes("posture")) {
    return {
      reply: `For musculoskeletal stiffness or desk-related shoulder/lumbar strain, gentle mobility every 45–60 minutes and scapular stabilization help decompress irritated tendons and paraspinal muscles.`,
      actionTips: [
        "Perform 10 slow shoulder-blade squeezes and chin tucks every hour of screen time",
        "Align monitor top edge at eye level and support your lower lumbar curve",
        "Use the 3D Body Explorer to inspect the affected muscle/joint layer and book physiotherapy if pain persists",
      ],
    };
  }

  return {
    reply: `Your current AETHRIZ Health Score is ${score}/100 (BP ${sys}/${dia} mmHg · ${bpCat}, resting HR ${hr} bpm, HbA1c ${hba1c}%, fasting glucose ${glucose} mg/dL, BMI ${bmi}). Your core cardiovascular and metabolic telemetry is actively tracked—ask me about any biomarker, meal choice, or symptom for tailored guidance.`,
    actionTips: [
      "Review your 3D Body Explorer markers and daily care checklist",
      "Log a fresh Health Check-In whenever new lab values or vitals arrive",
      "Book a specialist consultation via Doctors if any symptom persists beyond 7 days",
    ],
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body?.message || "").trim();
    const context: HealthContext = body?.context || {};

    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    const personalSuggestion = await resolvePersonalSuggestion(
      req,
      body?.personalSuggestion,
      context?.personalSuggestion
    );
    const enrichedContext: HealthContext = personalSuggestion
      ? { ...context, personalSuggestion }
      : context;

    const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)?.trim();
    if (geminiKey) {
      const configuredModel = process.env.GEMINI_MODEL?.trim();
      const candidateModels = Array.from(
        new Set(
          [
            configuredModel,
            "gemini-flash-lite-latest",
            "gemini-3.5-flash-lite",
            "gemini-3.8-flash",
          ].filter((m): m is string => Boolean(m))
        )
      );
      const suggestionInstruction = personalSuggestion
        ? ` User Personal Suggestion / Preferences: ${personalSuggestion}.`
        : "";
      const sysPrompt = `You are AETHRIZ AI Clinical Assistant. Be concise, empathetic, accurate, and practical. Patient telemetry: ${JSON.stringify(enrichedContext)}.${suggestionInstruction} Return 2-4 sentences plus 2-3 short bullet tips. Remind user to confirm treatment changes with their clinician.`;

      for (const model of candidateModels) {
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": geminiKey,
            },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: `${sysPrompt}\n\nUser question: ${message}` }] }],
            }),
          }
        );
        if (gRes.ok) {
          const gData = await gRes.json();
          const parts = gData?.candidates?.[0]?.content?.parts;
          const text = Array.isArray(parts)
            ? (
                parts.find(
                  (p: { thought?: boolean; text?: unknown }) =>
                    !p?.thought && typeof p?.text === "string" && p.text.trim().length > 0
                )?.text ?? parts[0]?.text
              )?.trim()
            : undefined;
          if (text) {
            return NextResponse.json({ reply: text, actionTips: [] });
          }
        }
        if (gRes.status !== 404 && gRes.status !== 429 && gRes.status < 500) {
          break;
        }
      }
    }

    const result = buildPersonalizedClinicalReply(message, enrichedContext);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      {
        reply: "I can help interpret your HbA1c, blood pressure, cholesterol, heart rate, diet, or symptoms. Try asking a specific question about your latest check-in.",
        actionTips: [],
      },
      { status: 200 }
    );
  }
}
