import fs from "node:fs";
import path from "node:path";
import { isInLanguage, languageInstruction, normalizeDigits } from "@backend/lib/aiLanguage";

/** Sent to the browser, which shows its own localized message for each one. */
export type AiFailureCode = "AI_UNAVAILABLE" | "AI_MALFORMED" | "AI_WRONG_LANGUAGE";
export type AiResult<T> = { ok: true; data: T } | { ok: false; code: AiFailureCode };

const DEFAULT_MODEL = "gemini-flash-lite-latest";
const TIMEOUT_MS = 20_000;
/** Gemini often answers "busy" (5xx) for a moment, so the same request is made again after these waits. */
const BUSY_RETRY_DELAYS_MS = [700, 2000];

function readEnvVar(key: string): string {
  const direct = process.env[key]?.trim();
  if (direct) return direct;
  try {
    const envPath = path.resolve(process.cwd(), ".env");
    if (!fs.existsSync(envPath)) return "";
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      const eq = trimmed.indexOf("=");
      if (trimmed.startsWith("#") || eq === -1) continue;
      if (trimmed.slice(0, eq).trim() === key) {
        return trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // An unreadable file means the key is not configured.
  }
  return "";
}

export function parseJsonObject(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

interface GeminiPrompt {
  system: string;
  user: string;
  temperature?: number;
}

/** Returns the model's JSON object. Never returns loose text: a reply that is not JSON counts as malformed. */
export async function askGemini({ system, user, temperature = 0.4 }: GeminiPrompt): Promise<AiResult<Record<string, unknown>>> {
  const key = readEnvVar("GEMINI_API_KEY") || readEnvVar("GOOGLE_API_KEY");
  if (!key) return { ok: false, code: "AI_UNAVAILABLE" };

  let code: AiFailureCode = "AI_UNAVAILABLE";
  for (const model of new Set([readEnvVar("GEMINI_MODEL") || DEFAULT_MODEL, DEFAULT_MODEL])) {
    try {
      const request = () =>
        fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: "user", parts: [{ text: user }] }],
              generationConfig: { temperature, responseMimeType: "application/json" },
            }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          }
        );
      let res = await request();
      for (const delay of BUSY_RETRY_DELAYS_MS) {
        if (res.status < 500) break;
        console.error("[Gemini] busy, trying again:", model, res.status);
        await new Promise((resolve) => setTimeout(resolve, delay));
        res = await request();
      }
      if (!res.ok) {
        console.error("[Gemini] request failed:", model, res.status);
        if (res.status !== 404 && res.status !== 429 && res.status < 500) break;
        continue;
      }
      const json = await res.json();
      const parts: Array<{ thought?: boolean; text?: unknown }> = json?.candidates?.[0]?.content?.parts ?? [];
      const text = parts.find((p) => !p.thought && typeof p.text === "string" && p.text.trim())?.text;
      const parsed = typeof text === "string" ? parseJsonObject(text) : null;
      if (parsed) return { ok: true, data: parsed };
      code = "AI_MALFORMED";
    } catch (err) {
      console.error("[Gemini] request failed:", model, err instanceof Error ? err.name : "unknown error");
    }
  }
  return { ok: false, code };
}

function mapStrings(value: unknown, fn: (text: string) => string): unknown {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, fn)]));
  }
  return value;
}

/**
 * Asks for an answer in `language` and checks that it came back in that language, asking once more if not.
 * Failing is deliberate: an English or incomplete answer must never be shown as if it were the requested one.
 */
export async function askGeminiInLanguage<T>(
  prompt: GeminiPrompt & {
    language: string;
    simple?: boolean;
    /** Returns null when a required part is missing. */
    parse: (json: Record<string, unknown>) => T | null;
    /** The sentences the user will read. */
    readable: (data: T) => string[];
  }
): Promise<AiResult<T>> {
  let code: AiFailureCode = "AI_MALFORMED";
  for (const strict of [false, true]) {
    const instruction = languageInstruction(prompt.language, {
      simple: prompt.simple,
      strict: strict && code === "AI_WRONG_LANGUAGE",
    });
    const reply = await askGemini({ ...prompt, system: `${prompt.system}\n${instruction}` });
    if (!reply.ok) {
      if (reply.code === "AI_UNAVAILABLE") return reply;
      code = reply.code;
      continue;
    }
    const data = prompt.parse(mapStrings(reply.data, normalizeDigits) as Record<string, unknown>);
    if (!data) {
      code = "AI_MALFORMED";
      continue;
    }
    if (isInLanguage(prompt.readable(data), prompt.language)) return { ok: true, data };
    code = "AI_WRONG_LANGUAGE";
  }
  return { ok: false, code };
}
