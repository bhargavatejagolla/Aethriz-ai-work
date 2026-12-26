import { clientIp, rateLimited } from "@backend/lib/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { requireDoctor } from "@backend/lib/authGuard";
import { getSupabasePublishableKey, getSupabaseUrl, WEBSITE_DB_SCHEMA } from "@backend/lib/supabase/config";
import { createClient } from "@supabase/supabase-js";
import { resolveAiLanguage } from "@backend/lib/aiLanguage";
import { askGemini, askGeminiInLanguage } from "@backend/lib/gemini";
import { EMERGENCY_REPLY, isEmergencyMessage, vitalsSeverity } from "@backend/lib/safety";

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
    : "Allergy status not recorded.";
  const historyLine = p.medicalHistory?.trim()
    ? `History: ${p.medicalHistory.trim()}.`
    : "Medical history not recorded.";
  const vitalsLine = vitals.length > 0 ? vitals.join(" · ") : "No recent vitals recorded";

  return {
    reply: `Clinical Summary for ${name}${demo ? ` (${demo})` : ""}: Vitals — ${vitalsLine}. ${allergyLine} ${historyLine}`,
    actionTips: [
      flags.length > 0
        ? `Key clinical flags: ${flags.join("; ")}`
        : vitalsSeverity({ bp: p.bp, bloodSugar: p.bloodSugar }) === "Optimal"
          ? "Recorded blood pressure and sugar show no flags"
          : vitalsSeverity({ bp: p.bp, bloodSugar: p.bloodSugar }) === "Unknown"
            ? "No blood pressure or sugar recorded — stability cannot be assessed"
            : "Review the recorded readings: some are outside the usual range",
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

function parseReply(json: Record<string, unknown>): { reply: string; actionTips: string[] } | null {
  const reply = typeof json.reply === "string" ? json.reply.trim() : "";
  if (!reply) return null;
  const tips = Array.isArray(json.actionTips)
    ? json.actionTips.filter((tip): tip is string => typeof tip === "string" && tip.trim().length > 0)
    : [];
  return { reply, actionTips: tips.slice(0, 4) };
}

/** English keeps its built-in stand-in text. Any other language gets a reply in that language, or an error. */
async function clinicianReply(
  system: string,
  user: string,
  language: string,
  standIn: () => { reply: string; actionTips: string[] }
) {
  if (language === "en") {
    const result = await askGemini({ system, user });
    return NextResponse.json((result.ok ? parseReply(result.data) : null) ?? standIn());
  }
  const answer = await askGeminiInLanguage({
    system,
    user,
    language,
    parse: parseReply,
    readable: (data) => [data.reply, ...data.actionTips],
  });
  if (!answer.ok) {
    return NextResponse.json({ code: answer.code }, { status: answer.code === "AI_UNAVAILABLE" ? 503 : 502 });
  }
  return NextResponse.json({ ...answer.data, language });
}

const DOCTOR_SPECIALTIES = [
  "Endocrinology",
  "Cardiology",
  "Nutrition",
  "Thyroid",
  "General Physician",
] as const;

type DoctorSpecialty = (typeof DOCTOR_SPECIALTIES)[number];

/** Simple keyword and threshold rules, used when the AI gives no usable answer. Missing readings match no rule. */
function matchSpecialtyByRules(report: Record<string, unknown>): DoctorSpecialty {
  const reading = (value: unknown) => (value ? Number(value) : NaN);
  const sys = reading(report.systolicBp);
  const dia = reading(report.diastolicBp);
  const sugar = reading(report.bloodSugar);
  const bmi = reading(report.bmi);
  const goal = String(report.healthGoal || "").toLowerCase();
  const note = String(report.personalSuggestion || "").toLowerCase();

  if (note.includes("thyroid") || goal.includes("thyroid")) return "Thyroid";
  if (sys >= 130 || dia >= 80 || goal.includes("heart") || note.includes("chest") || note.includes("bp")) {
    return "Cardiology";
  }
  if (sugar >= 110 || goal.includes("sugar") || note.includes("diabetes") || note.includes("hba1c")) {
    return "Endocrinology";
  }
  if (bmi >= 25 || bmi < 18.5 || goal.includes("weight") || goal.includes("diet") || note.includes("diet")) {
    return "Nutrition";
  }
  return "General Physician";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = typeof body?.mode === "string" ? body.mode.trim() : "";
    const language = resolveAiLanguage(body?.language);
    const simple = body?.simple === true;

    if (mode === "patient_doctor_match") {
      const report = (body?.report || {}) as Record<string, unknown>;
      // Readings leave for the AI provider only when the patient has asked for it.
      if (body?.useAi !== true) {
        return NextResponse.json({ recommendedSpecialty: matchSpecialtyByRules(report), reason: null, source: "rules" });
      }
      if (rateLimited(`ai-chat:${clientIp(req)}`, 60, 10 * 60_000)) {
        return NextResponse.json({ recommendedSpecialty: matchSpecialtyByRules(report), reason: null, source: "rules" }, { status: 429 });
      }
      const match = await askGeminiInLanguage({
        system: `You are AETHRIZ Care Navigator. Based on the patient's health analysis and vitals, suggest ONE best-fit specialist from strictly this list: ${JSON.stringify(DOCTOR_SPECIALTIES)}. Return ONLY valid JSON: {"recommendedSpecialty": string, "reason": string}. Copy "recommendedSpecialty" from the list in English. Keep "reason" to 1-2 clear, empathetic sentences referencing their actual numbers/goals, and note it is only a suggestion.`,
        user: `Patient health analysis: ${JSON.stringify(report)}`,
        temperature: 0.25,
        language,
        simple,
        parse: (json) => {
          const wanted = String(json.recommendedSpecialty || "").trim().toLowerCase();
          const recommendedSpecialty = DOCTOR_SPECIALTIES.find((s) => s.toLowerCase() === wanted);
          const reason = typeof json.reason === "string" ? json.reason.trim() : "";
          return recommendedSpecialty && reason ? { recommendedSpecialty, reason } : null;
        },
        readable: (data) => [data.reason],
      });
      // `source` lets the page say when a suggestion did not come from AI.
      return NextResponse.json(
        match.ok
          ? { ...match.data, source: "ai" }
          : { recommendedSpecialty: matchSpecialtyByRules(report), reason: null, source: "rules" }
      );
    }

    if (mode === "clinician_patient_summary") {
      const doctorAuth = await requireDoctor(req, { verifiedOnly: true });
      if ("error" in doctorAuth) return doctorAuth.error;
      if (rateLimited(`ai-chat:${doctorAuth.userId}`, 60, 10 * 60_000)) {
        return NextResponse.json({ code: "AI_UNAVAILABLE" }, { status: 429 });
      }
      const patient = (body?.patient || {}) as ClinicianPatientPayload;
      return clinicianReply(
        `You are AETHRIZ Clinical Copilot assisting a verified physician. Summarize the selected patient's vitals (BP, BMI, sleep, blood sugar), allergies, and medical history in 2-4 crisp, clinically accurate sentences. Highlight any out-of-range vitals or allergy precautions. Return strictly JSON: {"reply": string, "actionTips": string[]} with 2-3 short clinical action items.`,
        `Patient record: ${JSON.stringify(patient)}`,
        language,
        () => buildClinicianPatientSummary(patient)
      );
    }

    if (mode === "clinician_article_assist") {
      const doctorAuth = await requireDoctor(req, { verifiedOnly: true });
      if ("error" in doctorAuth) return doctorAuth.error;
      if (rateLimited(`ai-chat:${doctorAuth.userId}`, 60, 10 * 60_000)) {
        return NextResponse.json({ code: "AI_UNAVAILABLE" }, { status: 429 });
      }
      const actionRaw = String(body?.action || "draft").toLowerCase();
      const action: "draft" | "simplify" | "structure" =
        actionRaw === "simplify" || actionRaw === "structure" ? actionRaw : "draft";
      const title = String(body?.title || "");
      const category = String(body?.category || "");
      const content = String(body?.content || "");

      const taskInstruction =
        action === "draft"
          ? `Draft a clear, evidence-backed medical article for patients under category "${category || "General Health"}" titled "${title}". Include an Overview, Key Warning Signs & When to Seek Care, and Practical Daily Steps.`
          : action === "simplify"
          ? `Rewrite the provided medical article in plain, empathetic patient-friendly language while preserving clinical accuracy. Add a short "What this means for you" bullet section.`
          : `Restructure the provided medical article into clean clinical sections: 1. Clinical Overview, 2. Key Insights, and 3. Actionable Next Steps for Patients.`;

      return clinicianReply(
        `You are AETHRIZ Clinical Editorial Assistant helping verified doctors write patient-ready medical articles. ${taskInstruction} Return strictly JSON: {"reply": string, "actionTips": string[]} where "reply" is the complete article text and "actionTips" has 2 short editorial notes.`,
        `Title: ${title}\nCategory: ${category}\nExisting Content:\n${content || "(none)"}`,
        language,
        () => buildClinicianArticleAssist(action, title, category, content)
      );
    }

    const message = String(body?.message || "").trim();
    const context: HealthContext = body?.context || {};

    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    // Answered by fixed wording before any lookup or AI call, so an outage can never hide it.
    if (isEmergencyMessage(message)) {
      return NextResponse.json({ reply: EMERGENCY_REPLY, actionTips: [], language: "en", emergency: true });
    }

    if (rateLimited(`ai-chat:${clientIp(req)}`, 60, 10 * 60_000)) {
      return NextResponse.json({ code: "AI_UNAVAILABLE" }, { status: 429 });
    }

    const personalSuggestion = await resolvePersonalSuggestion(
      req,
      body?.personalSuggestion,
      context?.personalSuggestion
    );
    const enrichedContext: HealthContext = personalSuggestion
      ? { ...context, personalSuggestion }
      : context;

    const organInstruction = enrichedContext.organName
      ? ` The user is currently inspecting "${enrichedContext.organName}" (${enrichedContext.organSystem || "Anatomical Structure"}) in the 3D Body Explorer. Answer their EXACT question about "${enrichedContext.organName}" directly—do not give a generic template. Structure "reply" cleanly with short labeled sections (e.g., "Role & Function:", "Vitals Connection:", "What to Watch For:") using plain text line breaks.`
      : "";
    const suggestionInstruction = personalSuggestion
      ? ` User Personal Suggestion / Preferences: ${personalSuggestion}.`
      : "";
    const historyList = Array.isArray(body?.history)
      ? (body.history as Array<{ role?: string; text?: string }>)
          .slice(-6)
          .filter((h) => typeof h?.text === "string" && h.text.trim())
          .map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.text!.trim()}`)
          .join("\n")
      : "";

    const answer = await askGeminiInLanguage({
      system: `You are AETHRIZ AI Health Assistant. Be concise, empathetic, clinically accurate, and specific to the user's exact question. Do not diagnose or prescribe. Say so when you are unsure or a reading is missing, and never invent a reading.${organInstruction}${suggestionInstruction} Patient telemetry: ${JSON.stringify(enrichedContext)}. Return strictly JSON: {"reply": string, "actionTips": string[]} with a well-structured, complete "reply" (including which medical specialist, e.g. Cardiology, Orthopedics, or General Physician, would be best if medical review is helpful) and 2-3 specific, practical tips in "actionTips". Remind the user to confirm treatment changes with their clinician.`,
      user: historyList ? `Recent conversation:\n${historyList}\n\nCurrent question: ${message}` : message,
      language,
      simple,
      parse: parseReply,
      readable: (data) => [data.reply, ...data.actionTips],
    });
    if (!answer.ok) {
      return NextResponse.json({ code: answer.code }, { status: answer.code === "AI_UNAVAILABLE" ? 503 : 502 });
    }
    return NextResponse.json({ ...answer.data, language });
  } catch (err) {
    console.error("[AI Chat POST Error]:", err instanceof Error ? err.name : "unknown error");
    return NextResponse.json({ code: "AI_UNAVAILABLE" }, { status: 500 });
  }
}
