import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { runWithAiGateway } from "../_shared/ai-gateway.ts";
import { callGeminiJson, extractPersonalSuggestion, resolveLanguageName } from "../_shared/gemini.ts";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const body = await req.json().catch(() => null);
  const mimeType = body?.mimeType;
  const cleanBase64 = String(body?.imageBase64 || "").replace(/^data:image\/[a-zA-Z+]+;base64,/, "");

  if (!ALLOWED_MIME.has(mimeType) || cleanBase64.length < 50) {
    return jsonResponse({ error: "Invalid product image. Supported: JPEG, PNG, WEBP." }, 400);
  }
  if (Math.floor((cleanBase64.length * 3) / 4) > MAX_BYTES) {
    return jsonResponse({ error: "Image exceeds 5 MB limit." }, 413);
  }

  const scanMode = body?.scanMode || "packaged_food";
  const languageCode = body?.language || "en";
  const languageName = resolveLanguageName(languageCode);

  return runWithAiGateway(req, "product_scan", async ({ userId, admin }) => {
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

    const prompt = `You are AETHRIZ Packaged Product & Label AI. Analyze this ${scanMode} / nutrition label image in ${languageName}.
RULES:
- Distinguish printed label facts ("isLabelVerified": true) vs estimates ("isLabelVerified": false).
- Return null for any unreadable or missing nutrient; never invent numbers.
- Explain additives, sugar, sodium, and ingredients clearly.${suggestionLine}

Return ONLY valid JSON matching:
{
  "itemName": string,
  "category": string,
  "portionSize": string,
  "isLabelVerified": boolean,
  "dataSourceNote": string,
  "healthScore": number,
  "glycemicIndexEstimate": number | null,
  "giRating": "Low" | "Medium" | "High" | "Unavailable",
  "nutrition": { "caloriesKcal": number | null, "proteinG": number | null, "carbsG": number | null, "fatG": number | null, "fiberG": number | null, "sugarG": number | null, "sodiumMg": number | null },
  "ingredients": string[],
  "allergens": string[],
  "nutritionalAnalysis": string,
  "foodQualityInsights": string[],
  "dietaryRecommendations": string[],
  "healthierAlternatives": string[],
  "personalizedSuggestions": string[],
  "approximateNotice": string,
  "disclaimer": string
}`;

    const result = await callGeminiJson<Record<string, unknown>>([
      { text: prompt },
      { inlineData: { mimeType, data: cleanBase64 } },
    ]);

    if (!result.itemName) throw new Error("Invalid product scan AI response.");

    await admin.from("food_scans").insert({
      user_id: userId,
      scan_type: scanMode,
      item_name: String(result.itemName),
      result_json: result,
      language: languageCode,
    });

    return {
      result,
      summary: `Product scan: ${result.itemName}`,
    };
  });
});
