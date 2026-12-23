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
  sleepHours?: number;
  sleepScore?: number;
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
  organName?: string;
  organSystem?: string;
  organDescription?: string;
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
  const bmiCat =
    ctx.bmiCategory ||
    (bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal" : bmi < 30 ? "Overweight" : "Obese");
  const sleepHrs = ctx.sleepHours ?? 7.2;
  const sleepScore =
    ctx.sleepScore ?? Math.min(100, Math.max(40, Math.round((sleepHrs / 8) * 100)));
  const ldl = ctx.ldl ?? 108;
  const hdl = ctx.hdl ?? 52;
  const score = ctx.overallScore ?? 84;

  // 1. Explicit Organ / Body Explorer Context
  const knownOrgans = [
    "heart", "lungs", "lung", "brain", "liver", "kidney", "kidneys", "stomach",
    "pancreas", "thyroid", "spine", "shoulder", "knee", "ribcage", "skull",
    "pelvis", "spleen", "small intestine", "colon", "esophagus", "trachea",
    "diaphragm", "uterus", "ovary", "prostate", "bladder", "femur", "humerus",
    "biceps", "deltoid", "quadriceps", "hamstring",
  ];
  const matchedOrganFromPrompt = knownOrgans.find((o) =>
    new RegExp(`\\b${o.replace(/\s+/g, "\\s+")}\\b`, "i").test(prompt)
  );
  const organLabel = (ctx.organName || matchedOrganFromPrompt || "").trim();

  if (organLabel && (ctx.organName || matchedOrganFromPrompt) && !q.includes("hba1c") && !q.includes("cholesterol")) {
    const sysContext = ctx.organSystem ? ` (${ctx.organSystem})` : "";
    const descPart = ctx.organDescription ? ` ${ctx.organDescription}` : "";
    const needsDoctorReview = sys >= 130 || dia >= 80 || bmi >= 30 || bmi < 18.5 || sleepHrs < 6;
    return {
      reply: `Regarding the ${organLabel}${sysContext}:${descPart} Based on your current vitals (BP ${sys}/${dia} mmHg · ${bpCat}, resting HR ${hr} bpm, BMI ${bmi} · ${bmiCat}, sleep ${sleepHrs} hrs), maintaining steady circulation, hydration, and recovery directly supports ${organLabel} function.${needsDoctorReview ? " Because some of your tracked vitals are outside the optimal range, consider booking an Aethriz specialist consultation for a personalized review." : ""}`,
      actionTips: [
        `Monitor any localized discomfort, swelling, or unusual fatigue related to your ${organLabel}`,
        `Support ${organLabel} health with balanced nutrition, 2.5L daily hydration, and 7–8 hours of sleep`,
        "Book a doctor consultation via /doctors if symptoms persist beyond 5–7 days",
      ],
    };
  }

  // 2. Combined or Dedicated Sleep + BMI + Vitals Queries
  if (q.includes("sleep") || q.includes("bmi") || q.includes("vitals") || q.includes("score") || q.includes("next step")) {
    const bpStatusNote =
      sys >= 140 || dia >= 90
        ? "in the Stage 2 high range — booking a physician consultation is strongly recommended"
        : sys >= 130 || dia >= 80
        ? "mildly elevated — track daily readings and consider a doctor check-in"
        : sys < 90 || dia < 60
        ? "on the lower side — stay hydrated and consult a clinician if dizzy"
        : "in the normal range (< 120/80 mmHg)";
    const sleepNote =
      sleepHrs >= 7 && sleepHrs <= 9
        ? "within the optimal 7–9 hour recovery window"
        : sleepHrs < 7
        ? "below the 7-hour target, which can raise cortisol and blood pressure"
        : "above 9 hours — monitor daytime energy";

    return {
      reply: `Your vitals snapshot: Blood Pressure is ${sys}/${dia} mmHg (${bpCat}, ${bpStatusNote}), BMI is ${bmi} (${bmiCat}), and Sleep is ${sleepHrs} hrs/night (Sleep Score ~${sleepScore}/100, ${sleepNote}). Overall Wellness Score: ${score}/100.`,
      actionTips: [
        sys >= 130 || dia >= 80
          ? "Limit sodium under 2,000 mg/day, take a 15-minute post-meal walk, and book a doctor visit if readings stay elevated"
          : "Maintain your healthy BP with regular aerobic movement and potassium-rich whole foods",
        bmi >= 25
          ? "Aim for a modest calorie deficit with high-protein, high-fiber meals and 150 min/week of activity"
          : bmi < 18.5
          ? "Increase nutrient-dense calories and resistance training, and review with a nutritionist"
          : "Keep your BMI steady with balanced protein, vegetables, and whole grains",
        sleepHrs < 7
          ? "Set a consistent bedtime, dim screens 45 minutes before sleep, and avoid caffeine after 2 PM"
          : "Keep your consistent sleep-wake schedule to protect metabolic and cardiac recovery",
      ],
    };
  }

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

interface ClinicianPatientPayload {
  name?: string;
  age?: number | string;
  gender?: string;
  bp?: string;
  bloodSugar?: string | number;
  bmi?: number | string | null;
  sleepHours?: number | string | null;
  diet?: string;
  activity?: string;
  allergies?: string;
  medicalHistory?: string;
  goals?: string[];
}

function buildClinicianPatientSummary(p: ClinicianPatientPayload): {
  reply: string;
  actionTips: string[];
} {
  const name = p.name || "Patient";
  const demo = [p.age ? `${p.age}y` : null, p.gender || null].filter(Boolean).join(" · ");
  const vitals: string[] = [];
  if (p.bp) vitals.push(`BP ${p.bp}`);
  if (p.bloodSugar !== undefined && p.bloodSugar !== "" && p.bloodSugar !== "—") {
    vitals.push(`Blood Sugar ${p.bloodSugar}`);
  }
  if (p.bmi !== undefined && p.bmi !== null && p.bmi !== "") vitals.push(`BMI ${p.bmi}`);
  if (p.sleepHours !== undefined && p.sleepHours !== null && p.sleepHours !== "") {
    vitals.push(`Sleep ${p.sleepHours}h`);
  }

  const flags: string[] = [];
  const bpMatch = String(p.bp || "").match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  if (bpMatch) {
    const sys = Number(bpMatch[1]);
    const dia = Number(bpMatch[2]);
    if (sys >= 140 || dia >= 90) flags.push(`Elevated BP (${sys}/${dia} mmHg — Stage 2 range)`);
    else if (sys >= 130 || dia >= 80) flags.push(`Borderline/Stage 1 BP (${sys}/${dia} mmHg)`);
  }
  const bmiNum = Number(p.bmi);
  if (Number.isFinite(bmiNum) && bmiNum > 0) {
    if (bmiNum >= 30) flags.push(`BMI ${bmiNum} (Obese range)`);
    else if (bmiNum >= 25) flags.push(`BMI ${bmiNum} (Overweight range)`);
    else if (bmiNum < 18.5) flags.push(`BMI ${bmiNum} (Underweight range)`);
  }
  const sleepNum = Number(p.sleepHours);
  if (Number.isFinite(sleepNum) && sleepNum > 0 && sleepNum < 6.5) {
    flags.push(`Short sleep (${sleepNum}h/night)`);
  }

  const allergyLine = p.allergies?.trim()
    ? `Allergies: ${p.allergies.trim()}.`
    : "No documented allergies.";
  const historyLine = p.medicalHistory?.trim()
    ? `History: ${p.medicalHistory.trim()}.`
    : "No major past medical history recorded.";
  const vitalsLine = vitals.length > 0 ? vitals.join(" · ") : "No recent vitals recorded";

  return {
    reply: `Clinical Summary for ${name}${demo ? ` (${demo})` : ""}: Vitals — ${vitalsLine}. ${allergyLine} ${historyLine}`,
    actionTips: [
      flags.length > 0 ? `Key clinical flags: ${flags.join("; ")}` : "Vitals within stable baseline parameters",
      p.allergies?.trim()
        ? `Verify allergy precautions (${p.allergies.trim()}) prior to prescribing`
        : "Confirm allergy status verbally during consultation",
      p.goals && p.goals.length > 0
        ? `Align care plan with patient goals: ${p.goals.join(", ")}`
        : "Review medication adherence, lifestyle targets, and follow-up interval",
    ],
  };
}

function buildClinicianArticleAssist(
  action: "draft" | "simplify" | "structure",
  title: string,
  category: string,
  content: string
): { reply: string; actionTips: string[] } {
  const cleanTitle = title.trim() || "Clinical Health Guide";
  const cleanCategory = category.trim() || "General Health";
  const cleanContent = content.trim();

  if (action === "draft") {
    return {
      reply: `${cleanTitle}\n\nOverview\n${cleanTitle} is an important focus area in ${cleanCategory}. Early awareness, regular monitoring of key vitals, and evidence-based daily habits can significantly improve long-term patient outcomes.\n\nKey Warning Signs & When to Seek Care\n• Persistent or worsening symptoms lasting more than 5–7 days\n• Sudden changes in blood pressure, blood glucose, or energy levels\n• Any acute chest discomfort, shortness of breath, or dizziness\n\nPractical Daily Steps\n• Track core vitals consistently and share updates with your clinician\n• Prioritize balanced nutrition, 2.5L daily hydration, and 7–8 hours of sleep\n• Schedule a preventive consultation with a verified AETHRIZ specialist for personalized guidance.`,
      actionTips: [
        "Review and customize clinical thresholds for your target patient group",
        "Add a real-world clinical takeaway or patient example before submitting",
      ],
    };
  }

  if (action === "simplify") {
    const base =
      cleanContent ||
      `${cleanTitle} affects everyday energy and long-term wellness. Keeping track of simple daily numbers like blood pressure, sleep, and nutrition helps you and your doctor catch changes early.`;
    const simplified = base
      .replace(/\bhypertension\b/gi, "high blood pressure")
      .replace(/\bhyperglycemia\b/gi, "high blood sugar")
      .replace(/\bhypoglycemia\b/gi, "low blood sugar")
      .replace(/\bcardiovascular\b/gi, "heart and blood vessel")
      .replace(/\bmetabolic\b/gi, "energy and metabolism")
      .replace(/\betiology\b/gi, "root cause")
      .replace(/\bprognosis\b/gi, "expected recovery")
      .replace(/\bsymptomatic\b/gi, "showing symptoms");
    return {
      reply: `Plain-Language Patient Version (${cleanTitle}):\n\n${simplified}\n\nWhat this means for you:\n• Focus on small, steady daily habits rather than sudden changes.\n• Keep your doctor updated if new symptoms appear or persist.`,
      actionTips: [
        "Replaced complex clinical terms with patient-friendly language",
        "Added clear bulleted takeaways for readability",
      ],
    };
  }

  // structure
  const sentences = (cleanContent || `${cleanTitle} overview and clinical guidance for ${cleanCategory}.`)
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  const intro = sentences.slice(0, Math.max(1, Math.ceil(sentences.length / 2))).join(" ");
  const details = sentences.slice(Math.max(1, Math.ceil(sentences.length / 2))).join(" ");

  return {
    reply: `1. Clinical Overview — ${cleanTitle}\n${intro}\n\n2. Key Insights (${cleanCategory})\n${details || "Regular preventive monitoring and structured lifestyle adjustments help reduce long-term complications."}\n\n3. Actionable Next Steps for Patients\n• Monitor relevant vitals and log changes in the AETHRIZ portal\n• Follow balanced nutrition, hydration, and sleep routines\n• Consult a verified AETHRIZ specialist if symptoms persist`,
    actionTips: [
      "Organized into 3 clear sections: Overview, Key Insights, and Next Steps",
      "Ready for editorial review and patient publication",
    ],
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = typeof body?.mode === "string" ? body.mode.trim() : "";

    if (mode === "clinician_patient_summary") {
      const patient = (body?.patient || {}) as ClinicianPatientPayload;
      return NextResponse.json(buildClinicianPatientSummary(patient));
    }

    if (mode === "clinician_article_assist") {
      const actionRaw = String(body?.action || "draft").toLowerCase();
      const action: "draft" | "simplify" | "structure" =
        actionRaw === "simplify" || actionRaw === "structure" ? actionRaw : "draft";
      const title = String(body?.title || "");
      const category = String(body?.category || "");
      const content = String(body?.content || "");
      return NextResponse.json(buildClinicianArticleAssist(action, title, category, content));
    }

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
