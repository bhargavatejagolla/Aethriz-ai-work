import { NextRequest, NextResponse } from "next/server";

// Server-side in-memory translation cache per language
const serverCache = new Map<string, Map<string, string>>();

function getLangCache(lang: string): Map<string, string> {
  let m = serverCache.get(lang);
  if (!m) {
    m = new Map<string, string>();
    serverCache.set(lang, m);
  }
  return m;
}

async function translateViaGoogleBatch(
  texts: string[],
  targetLang: string
): Promise<Record<string, string> | null> {
  try {
    const joined = texts.join("\n|||\n");
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(joined)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown[];
    const sentences = Array.isArray(data?.[0]) ? (data[0] as unknown[][]) : [];
    const translatedText = sentences.map((s) => String(s?.[0] ?? "")).join("");
    const parts = translatedText.split(/\s*\|\|\|\s*/);
    if (parts.length !== texts.length) return null;
    const out: Record<string, string> = {};
    texts.forEach((orig, idx) => {
      const tr = parts[idx]?.trim();
      if (tr) out[orig] = tr;
    });
    return out;
  } catch {
    return null;
  }
}

async function translateViaMyMemorySingle(
  text: string,
  targetLang: string
): Promise<string | null> {
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 480)
    )}&langpair=en|${encodeURIComponent(targetLang)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    if (json?.responseStatus !== 200) return null;
    const tr = json?.responseData?.translatedText?.trim();
    if (!tr || tr.toUpperCase().includes("MYMEMORY WARNING")) return null;
    return tr;
  } catch {
    return null;
  }
}

async function translateViaMyMemoryBatch(
  texts: string[],
  targetLang: string
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const concurrency = 8;
  for (let i = 0; i < texts.length; i += concurrency) {
    const slice = texts.slice(i, i + concurrency);
    const results = await Promise.all(
      slice.map(async (orig) => {
        const tr = await translateViaMyMemorySingle(orig, targetLang);
        return [orig, tr] as const;
      })
    );
    for (const [orig, tr] of results) {
      if (tr) out[orig] = tr;
    }
  }
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const targetLang = String(body?.targetLang || "").trim().toLowerCase();
    const rawTexts: unknown[] = Array.isArray(body?.texts) ? body.texts : [];

    if (!targetLang || targetLang === "en" || rawTexts.length === 0) {
      return NextResponse.json({ translations: {} });
    }

    const cache = getLangCache(targetLang);
    const translations: Record<string, string> = {};
    const missing: string[] = [];

    for (const item of rawTexts) {
      const text = String(item || "").trim();
      if (!text || text.length > 500) continue;
      const hit = cache.get(text);
      if (hit) {
        translations[text] = hit;
      } else if (!missing.includes(text)) {
        missing.push(text);
      }
    }

    if (missing.length > 0) {
      // Cap per-request batch to keep response fast
      const batch = missing.slice(0, 80);

      // 1. Try Google batch first
      let fetched = await translateViaGoogleBatch(batch, targetLang);

      // 2. If Google rate-limits (429), fall back to MyMemory concurrent translation
      if (!fetched || Object.keys(fetched).length === 0) {
        fetched = await translateViaMyMemoryBatch(batch, targetLang);
      }

      for (const [k, v] of Object.entries(fetched)) {
        if (v) {
          cache.set(k, v);
          translations[k] = v;
        }
      }
    }

    return NextResponse.json({ translations });
  } catch {
    return NextResponse.json({ translations: {} }, { status: 200 });
  }
}
