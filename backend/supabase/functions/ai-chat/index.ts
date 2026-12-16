import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { runWithAiGateway } from "../_shared/ai-gateway.ts";
import { callGeminiJson, extractPersonalSuggestion, resolveLanguageName } from "../_shared/gemini.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const body = await req.json().catch(() => null);
  const question = String(body?.question || "").trim();
  if (question.length < 2 || question.length > 1000) {
    return jsonResponse({ error: "Question must be between 2 and 1000 characters." }, 400);
  }

  const languageName = resolveLanguageName(body?.language || "en");

  return runWithAiGateway(req, "ai_prompt", async ({ userId, admin }) => {
    const { data: profile } = await admin
      .from("user_profiles")
      .select("diet, goals, health_profile")
      .eq("id", userId)
      .maybeSingle();

    const personalSuggestion = extractPersonalSuggestion(
      body?.personalSuggestion,
      profile?.health_profile
    );
    const suggestionLine = personalSuggestion
      ? `\n- Personal Suggestion / User Notes: ${personalSuggestion}`
      : "";

    const prompt = `You are AETHRIZ AI Wellness Assistant. Answer clearly in ${languageName}.
RULES:
- Non-diagnostic educational wellness guidance only.
- Never prescribe medications or clinical treatments.
- User context: Diet=${profile?.diet || "Balanced"}, Goals=${(profile?.goals || []).join(", ") || "General health"}.${suggestionLine}

Question: "${question}"

Return ONLY valid JSON:
{
  "reply": string,
  "actionTips": string[],
  "disclaimer": string
}`;

    const result = await callGeminiJson<Record<string, unknown>>([{ text: prompt }]);
    if (!result.reply) throw new Error("Invalid AI chat response.");

    return {
      result,
      summary: `AI Chat: "${question.slice(0, 60)}"`,
    };
  });
});
