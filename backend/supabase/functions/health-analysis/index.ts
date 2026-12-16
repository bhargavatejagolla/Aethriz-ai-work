import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser, getAdminClient } from "../_shared/supabase.ts";
import { runWithAiGateway } from "../_shared/ai-gateway.ts";
import { callGeminiJson, extractPersonalSuggestion, resolveLanguageName } from "../_shared/gemini.ts";

const FREE_ANALYSIS_LIMIT = 3;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  if (req.method === "GET") {
    const { user, userClient, error } = await requireAuthenticatedUser(req);
    if (error || !user) return jsonResponse({ error: "Authentication required." }, 401);

    const { data: profile } = await userClient
      .from("user_profiles")
      .select("health_profile, health_consent")
      .eq("id", user.id)
      .maybeSingle();

    const [{ data: analyses }, { count: totalAnalysesCount }, { data: creditRow }] = await Promise.all([
      userClient
        .from("health_analyses")
        .select("id, input_json, result_json, language, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(5),
      userClient
        .from("health_analyses")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id),
      userClient
        .from("user_credits")
        .select("account_type")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    return jsonResponse({
      ok: true,
      savedProfile: profile?.health_profile ?? null,
      consentGiven: Boolean(profile?.health_consent),
      freeAnalysisLimit: FREE_ANALYSIS_LIMIT,
      freeAnalysesUsed: totalAnalysesCount ?? (analyses?.length || 0),
      accountType: creditRow?.account_type === "paid" ? "paid" : "free",
      analyses: (analyses || []).map((a) => ({
        id: a.id,
        input: a.input_json,
        result: a.result_json,
        language: a.language,
        createdAt: a.created_at,
      })),
    });
  }

  if (req.method === "DELETE") {
    const { user, error } = await requireAuthenticatedUser(req);
    if (error || !user) return jsonResponse({ error: "Authentication required." }, 401);

    const admin = getAdminClient();
    await admin
      .from("user_profiles")
      .update({ health_profile: null, health_consent: false })
      .eq("id", user.id);
    await admin.from("health_analyses").delete().eq("user_id", user.id);

    return jsonResponse({ ok: true, message: "Health profile and analyses deleted." });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const body = await req.json().catch(() => null);
  const p = body?.profile ?? body;
  if (!p || p.consentGiven !== true || !p.age || !p.heightCm || !p.weightKg) {
    return jsonResponse(
      { error: "Valid health profile parameters and explicit consent are required." },
      400
    );
  }

  const { user, userClient, error: authErr } = await requireAuthenticatedUser(req);
  if (authErr || !user) {
    return jsonResponse({ error: "Authentication required.", code: "UNAUTHORIZED" }, 401);
  }

  const [{ data: creditRow }, { count: existingAnalysesCount }] = await Promise.all([
    userClient.from("user_credits").select("account_type").eq("user_id", user.id).maybeSingle(),
    userClient
      .from("health_analyses")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);

  if (creditRow?.account_type !== "paid" && (existingAnalysesCount ?? 0) >= FREE_ANALYSIS_LIMIT) {
    return jsonResponse(
      {
        error: `Free AI Health Analysis is limited to ${FREE_ANALYSIS_LIMIT} runs.`,
        code: "FREE_ANALYSIS_LIMIT_REACHED",
        freeAnalysisLimit: FREE_ANALYSIS_LIMIT,
        freeAnalysesUsed: existingAnalysesCount ?? FREE_ANALYSIS_LIMIT,
        upgradeRequired: true,
      },
      402
    );
  }

  const languageCode = body?.language || "en";
  const languageName = resolveLanguageName(languageCode);
  const bmi = Number((Number(p.weightKg) / Math.pow(Number(p.heightCm) / 100, 2)).toFixed(1));

  return runWithAiGateway(req, "health_analysis", async ({ userId, admin }) => {
    const { data: storedProfileRow } = await admin
      .from("user_profiles")
      .select("health_profile")
      .eq("id", userId)
      .maybeSingle();

    const personalSuggestion = extractPersonalSuggestion(
      body?.personalSuggestion ?? p.personalSuggestion ?? p.moreHealthDetails,
      storedProfileRow?.health_profile
    );
    const extraDetails = personalSuggestion
      ? `, PersonalSuggestion=${personalSuggestion}`
      : "";

    const prompt = `You are AETHRIZ Wellness AI, a non-diagnostic preventive health educator.
Generate a personalized health and lifestyle analysis in ${languageName}.
RULES:
- Do NOT diagnose any disease or medical condition.
- Do NOT prescribe or recommend medication or clinical treatment.
- Preserve all numbers and measurement units.
- Include a clear non-diagnostic medical disclaimer in ${languageName}.

Profile: Age=${p.age}, Height=${p.heightCm}cm, Weight=${p.weightKg}kg, BMI=${bmi}, Activity=${p.activityLevel}, Diet=${p.dietaryPreferences}, Food=${p.foodPreferences}, Water=${p.dailyWaterLiters}L, Sleep=${p.sleepHours}h, Exercise=${p.exerciseFrequencyPerWeek}/wk, Habits=${p.lifestyleHabits}, Goals=${(p.healthGoals || []).join(", ")}${extraDetails}.

Return ONLY valid JSON:
{
  "wellnessScore": number (0-100),
  "bmi": ${bmi},
  "bmiCategory": string,
  "lifestyleAnalysis": string,
  "wellnessInsights": string[],
  "foodRecommendations": string[],
  "hydrationRecommendation": { "targetLiters": number, "guidance": string },
  "sleepRecommendation": { "targetHours": number, "guidance": string },
  "physicalActivitySuggestions": string[],
  "dailySuggestions": string[],
  "weeklySuggestions": string[],
  "pillarScores": { "nutrition": number, "hydration": number, "sleep": number, "activity": number },
  "disclaimer": string
}`;

    const result = await callGeminiJson<Record<string, unknown>>([{ text: prompt }]);
    if (typeof result.wellnessScore !== "number") {
      throw new Error("Invalid AI response structure.");
    }

    const updatedProfile = personalSuggestion
      ? { ...p, personalSuggestion, moreHealthDetails: personalSuggestion }
      : p;

    await admin
      .from("user_profiles")
      .update({ health_profile: updatedProfile, health_consent: true, updated_at: new Date().toISOString() })
      .eq("id", userId);

    await admin.from("health_analyses").insert({
      user_id: userId,
      input_json: p,
      result_json: result,
      language: languageCode,
    });

    return {
      result,
      summary: `Health & lifestyle analysis (Score: ${result.wellnessScore}/100)`,
    };
  });
});
