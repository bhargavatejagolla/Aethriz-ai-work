import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";
import { runWithAiGateway } from "../_shared/ai-gateway.ts";
import { callGeminiJson, extractPersonalSuggestion, resolveLanguageName } from "../_shared/gemini.ts";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  if (req.method === "GET") {
    const { user, userClient, error } = await requireAuthenticatedUser(req);
    if (error || !user) return jsonResponse({ error: "Authentication required." }, 401);

    const { data: scans } = await userClient
      .from("food_scans")
      .select("id, scan_type, item_name, result_json, language, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    return jsonResponse({
      ok: true,
      scans: (scans || []).map((s) => ({
        id: s.id,
        scanType: s.scan_type,
        itemName: s.item_name,
        result: s.result_json,
        language: s.language,
        createdAt: s.created_at,
      })),
    });
  }

  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const body = await req.json().catch(() => null);
  const mimeType = body?.mimeType;
  const cleanBase64 = String(body?.imageBase64 || "").replace(/^data:image\/[a-zA-Z+]+;base64,/, "");

  if (!ALLOWED_MIME.has(mimeType) || cleanBase64.length < 50) {
    return jsonResponse({ error: "Invalid image. Supported: JPEG, PNG, WEBP." }, 400);
  }
  if (Math.floor((cleanBase64.length * 3) / 4) > MAX_BYTES) {
    return jsonResponse({ error: "Image exceeds 5 MB limit." }, 413);
  }

  const scanMode = body?.scanMode || "food";
  const languageCode = body?.language || "en";
  const languageName = resolveLanguageName(languageCode);

  return runWithAiGateway(req, "food_scan", async ({ userId, admin }) => {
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

    const prompt = `You are AETHRIZ Nutrition Vision AI. Analyze this ${scanMode} image in ${languageName}.
Keep numeric nutritional values and units (kcal, g, mg) accurate.
ACCURACY RULES:
- Clearly set "isLabelVerified": true ONLY if values come from a readable printed nutrition label, else false.
- NEVER invent unavailable values; return null for unknown nutrients.
- State in "approximateNotice" that image-based portion and calorie estimates are approximate.
- User context: Diet=${profile?.diet || "Balanced"}, Goals=${(profile?.goals || []).join(", ") || "General"}.${suggestionLine}
- User query: ${body?.userQuery || body?.query || "None"}

Return ONLY valid JSON:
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

    if (!result.itemName) throw new Error("Invalid food scan AI response.");

    await admin.from("food_scans").insert({
      user_id: userId,
      scan_type: scanMode,
      item_name: String(result.itemName),
      result_json: result,
      language: languageCode,
    });

    return {
      result,
      summary: `Scanned ${result.itemName} (${scanMode})`,
    };
  });
});
