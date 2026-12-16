const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi (हिन्दी)",
  bn: "Bengali (বাংলা)",
  te: "Telugu (తెలుగు)",
  mr: "Marathi (मराठी)",
  ta: "Tamil (தமிழ்)",
  gu: "Gujarati (ગુજરાતી)",
  kn: "Kannada (ಕನ್ನಡ)",
  ml: "Malayalam (മലയാളം)",
  ur: "Urdu (اردو)",
  pa: "Punjabi (ਪੰਜਾਬੀ)",
  or: "Odia (ଓଡ଼ିଆ)",
  as: "Assamese (অসমীয়া)",
  mai: "Maithili (मैथिली)",
  sa: "Sanskrit (संस्कृतम्)",
  kok: "Konkani (कोंकणी)",
  ne: "Nepali (नेपाली)",
  sd: "Sindhi (سنڌي)",
  doi: "Dogri (डोगरी)",
  mni: "Manipuri (মৈতৈলোন্)",
  brx: "Bodo (बड़ो)",
  sat: "Santali (ᱥᱟᱱᱛᱟᱲᱤ)",
  ks: "Kashmiri (کٲشُر)",
  es: "Spanish (Español)",
  fr: "French (Français)",
  ar: "Arabic (العربية)",
};

export function resolveLanguageName(code?: string): string {
  const norm = (code || "en").trim().toLowerCase();
  return LANGUAGE_NAMES[norm] || "English";
}

export function extractPersonalSuggestion(
  directVal?: unknown,
  healthProfile?: unknown
): string {
  if (typeof directVal === "string" && directVal.trim()) {
    return directVal.trim();
  }
  if (healthProfile && typeof healthProfile === "object") {
    const hp = healthProfile as Record<string, unknown>;
    if (typeof hp.personalSuggestion === "string" && hp.personalSuggestion.trim()) {
      return hp.personalSuggestion.trim();
    }
    if (typeof hp.moreHealthDetails === "string" && hp.moreHealthDetails.trim()) {
      return hp.moreHealthDetails.trim();
    }
  }
  return "";
}

export class GeminiError extends Error {
  status: number;
  code: string;
  constructor(message: string, code: string, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function callGeminiJson<T = Record<string, unknown>>(
  parts: Array<Record<string, unknown>>
): Promise<T> {
  const apiKey = (Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_API_KEY"))?.trim();
  const model = Deno.env.get("GEMINI_MODEL")?.trim() || "gemini-flash-lite-latest";
  const timeoutMs = Math.max(5000, Number(Deno.env.get("AI_REQUEST_TIMEOUT")) || 25000);
  const maxRetries = Math.min(3, Math.max(0, Number(Deno.env.get("AI_MAX_RETRIES")) || 2));

  if (!apiKey) {
    throw new GeminiError("GEMINI_API_KEY is not configured in Supabase secrets.", "GEMINI_API_KEY_MISSING", 503);
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        }),
      });

      if (res.status === 429 || res.status >= 500) {
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
          continue;
        }
        throw new GeminiError(
          res.status === 429 ? "AI rate limit reached. Please retry shortly." : "Gemini API unavailable.",
          res.status === 429 ? "GEMINI_RATE_LIMIT" : "GEMINI_API_ERROR",
          res.status === 429 ? 429 : 502
        );
      }

      if (!res.ok) {
        throw new GeminiError("Failed to process Gemini AI request.", "GEMINI_BAD_REQUEST", 502);
      }

      const payload = await res.json();
      const responseParts = payload?.candidates?.[0]?.content?.parts;
      const rawText = (
        Array.isArray(responseParts)
          ? responseParts.find(
              (p: { thought?: boolean; text?: unknown }) =>
                !p?.thought && typeof p?.text === "string" && p.text.trim().length > 0
            )?.text ?? responseParts[0]?.text
          : undefined
      )?.trim();
      if (!rawText) {
        throw new GeminiError("Empty AI response.", "AI_EMPTY_RESPONSE", 502);
      }

      const cleaned = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();

      return JSON.parse(cleaned) as T;
    } catch (err) {
      if (err instanceof GeminiError) throw err;
      if (err instanceof DOMException && err.name === "AbortError") {
        if (attempt < maxRetries) continue;
        throw new GeminiError("AI request timed out.", "AI_TIMEOUT", 504);
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
        continue;
      }
      throw new GeminiError("AI request failed.", "AI_PROCESSING_FAILED", 502);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new GeminiError("AI request failed.", "AI_PROCESSING_FAILED", 502);
}
