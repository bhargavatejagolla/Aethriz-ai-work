import type { MessageKey } from "./catalog";

/** Codes come from backend/lib/gemini.ts. */
export function aiErrorKey(code: unknown): MessageKey {
  if (code === "AI_WRONG_LANGUAGE") return "ai.e_language";
  if (code === "AI_MALFORMED") return "ai.e_malformed";
  return "ai.e_unavailable";
}
