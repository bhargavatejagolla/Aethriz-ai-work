import { expect, test } from "@playwright/test";
import { isInLanguage, languageInstruction, normalizeDigits, resolveAiLanguage } from "../backend/lib/aiLanguage.ts";
import { parseAnalysis, readableAnalysis } from "../backend/lib/healthAnalysis.ts";
import {
  getLanguageStatus,
  isWebsiteLanguage,
  normalizeLanguage,
  SUPPORTED_LANGUAGES,
  WEBSITE_LANGUAGE_CODES,
} from "../frontend/src/lib/languages-shared.ts";
import { E2E_ENV } from "./support/env.mjs";
import { sessionFor } from "./support/fake-supabase.mjs";
import { ACCOUNTS } from "./support/fixtures.mjs";
import { AI_SENTENCES, analysisReply, catalog, TRANSLATED, WEBSITE_LANGUAGES } from "./support/i18n.mjs";

/** Checks that need no browser: the message catalogs, and the AI routes with a stand-in for Gemini. */

const english = catalog("en");
const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
const digits = (text) => (text.replace(/\{\w+\}/g, "").match(/\d+/g) ?? []).sort();

test("the registry and the catalogs list the same languages", () => {
  expect([...WEBSITE_LANGUAGE_CODES]).toEqual(WEBSITE_LANGUAGES);
  const codes = SUPPORTED_LANGUAGES.map((l) => l.code);
  expect(new Set(codes).size).toBe(codes.length);
  for (const code of WEBSITE_LANGUAGES) expect(codes).toContain(code);
});

test("unsupported and unreviewed languages are never presented as finished", () => {
  for (const code of ["xx", "", null, "hi-IN<script>"]) {
    expect(isWebsiteLanguage(code)).toBe(false);
    expect(normalizeLanguage(code)).toBe("en");
  }
  expect(getLanguageStatus("ur")).toBe("listed");
  for (const code of TRANSLATED) expect(getLanguageStatus(code)).toBe("draft");
});

for (const code of TRANSLATED) {
  test(`${code} catalog is complete and keeps placeholders and numbers`, () => {
    const messages = catalog(code);
    const wanted = Object.keys(english).filter((key) => !key.startsWith("safety."));
    expect(wanted.filter((key) => !messages[key]?.trim()), "missing").toEqual([]);
    // Medical, consent and privacy wording stays English until it has been reviewed.
    expect(Object.keys(messages).filter((key) => !(key in english) || key.startsWith("safety.")), "unexpected").toEqual([]);
    for (const key of wanted) {
      expect(placeholders(messages[key]), key).toEqual(placeholders(english[key]));
      expect(digits(messages[key]), key).toEqual(digits(english[key]));
    }
  });
}

test("language detection accepts each language and rejects the others", () => {
  for (const code of WEBSITE_LANGUAGES) {
    for (const other of WEBSITE_LANGUAGES) {
      expect(isInLanguage([AI_SENTENCES[other]], code), `${other} text for ${code}`).toBe(code === other);
    }
  }
  // One untranslated paragraph is enough to refuse an answer.
  expect(isInLanguage([AI_SENTENCES.hi, AI_SENTENCES.hi, AI_SENTENCES.en], "hi")).toBe(false);
});

test("native digits become 0-9 without changing the values", () => {
  expect(normalizeDigits("१४५/९५ mmHg, ৬.১%, ౩౦, ௮, ૨.૫ L")).toBe("145/95 mmHg, 6.1%, 30, 8, 2.5 L");
});

test("the prompt names the language and asks for exact values", () => {
  const text = languageInstruction("ta", { simple: true });
  expect(text).toContain("Tamil (தமிழ்)");
  expect(text).toContain("mmHg");
  expect(text).toContain("familiar words");
  expect(resolveAiLanguage(undefined)).toBe("en");
});

test("an analysis without real scores or guidance is refused", () => {
  const good = analysisReply("en");
  expect(parseAnalysis(good)).not.toBeNull();
  for (const broken of [
    { wellnessScore: undefined },
    { wellnessScore: 140 },
    { lifestyleAnalysis: "" },
    { wellnessInsights: [] },
    { pillarScores: { nutrition: 70 } },
    { sleepRecommendation: { targetHours: null, guidance: "Sleep well." } },
  ]) {
    expect(parseAnalysis({ ...good, ...broken }), JSON.stringify(broken)).toBeNull();
  }
  expect(readableAnalysis(parseAnalysis(good))).not.toContain("Cardiology");
});

test.describe("AI routes", () => {
  test.describe.configure({ mode: "serial" });
  const realFetch = globalThis.fetch;
  let replies;
  let prompts;

  /** Answers Gemini requests from `replies` (the last one repeats) and lets everything else through. */
  test.beforeEach(() => {
    Object.assign(process.env, E2E_ENV, { GEMINI_API_KEY: "e2e-not-a-real-key" });
    // Rate limits are counted in memory. Start each test with none, or one account runs out after two languages.
    globalThis.__aethrizHits?.clear();
    replies = [];
    prompts = [];
    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("generativelanguage.googleapis.com")) return realFetch(input, init);
      prompts.push(String(init?.body));
      return (replies.length > 1 ? replies.shift() : replies[0])();
    };
  });
  test.afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const says = (value) => () =>
    Response.json({ candidates: [{ content: { parts: [{ text: typeof value === "string" ? value : JSON.stringify(value) }] } }] });

  async function chat(language) {
    const { POST } = await import("../backend/api/ai-chat/route.ts");
    const res = await POST(
      new Request("http://local/api/ai-chat", { method: "POST", body: JSON.stringify({ message: "145/95?", language }) })
    );
    return { status: res.status, body: await res.json() };
  }
  async function analyze(language) {
    const { POST } = await import("../backend/api/health-analysis/route.ts");
    const res = await POST(
      new Request("http://local/api/health-analysis", {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionFor(ACCOUNTS.patient).access_token}` },
        body: JSON.stringify({
          language, age: 40, heightCm: 170, weightKg: 70, systolicBp: 145, diastolicBp: 95,
          heartRate: 72, dailyWaterLiters: 2, sleepHours: 7, healthGoals: [],
        }),
      })
    );
    return { status: res.status, body: await res.json() };
  }

  for (const code of WEBSITE_LANGUAGES) {
    const wrong = code === "en" ? "hi" : "en";
    const label = SUPPORTED_LANGUAGES.find((l) => l.code === code).label;

    test(`${code}: chat answers in the language and keeps readings`, async () => {
      replies = [says({ reply: AI_SENTENCES[code], actionTips: [AI_SENTENCES[code]] })];
      const { status, body } = await chat(code);
      expect(status).toBe(200);
      expect(body).toMatchObject({ reply: AI_SENTENCES[code], language: code });
      expect(body.reply).toContain("145/95 mmHg");
      expect(body.reply).toContain("HbA1c");
      expect(prompts[0]).toContain(label);
    });

    test(`${code}: a reply in the wrong or mixed language is retried, then refused`, async () => {
      replies = [says({ reply: AI_SENTENCES[wrong] }), says({ reply: AI_SENTENCES[code] })];
      expect((await chat(code)).body.reply).toBe(AI_SENTENCES[code]);
      expect(prompts).toHaveLength(2);
      replies = [says({ reply: AI_SENTENCES[wrong] })];
      expect(await chat(code)).toEqual({ status: 502, body: { code: "AI_WRONG_LANGUAGE" } });
      replies = [says({ ...analysisReply(code), wellnessInsights: [AI_SENTENCES[wrong]] })];
      expect(await analyze(code)).toMatchObject({ status: 502, body: { code: "AI_WRONG_LANGUAGE" } });
    });

    test(`${code}: errors, empty and malformed replies never become an answer`, async () => {
      replies = [() => new Response("quota", { status: 429 })];
      expect(await chat(code)).toEqual({ status: 503, body: { code: "AI_UNAVAILABLE" } });
      expect(await analyze(code)).toMatchObject({ status: 503, body: { code: "AI_UNAVAILABLE" } });
      for (const bad of ["", "not json", "{}", { reply: "" }]) {
        replies = [says(bad)];
        expect(await chat(code), JSON.stringify(bad)).toEqual({ status: 502, body: { code: "AI_MALFORMED" } });
        expect((await analyze(code)).body.data).toBeUndefined();
      }
    });

    test(`${code}: health analysis comes back in the language`, async () => {
      replies = [says(analysisReply(code))];
      const { status, body } = await analyze(code);
      expect(status).toBe(200);
      expect(body.data).toMatchObject({ language: code, wellnessScore: 71, lifestyleAnalysis: AI_SENTENCES[code], bmi: 24.2 });
      expect(prompts[0]).toContain("145/95 mmHg");
    });
  }

  test("a busy AI service is asked again before giving up", async () => {
    replies = [() => new Response("busy", { status: 503 }), says({ reply: AI_SENTENCES.kn })];
    expect((await chat("kn")).body.reply).toBe(AI_SENTENCES.kn);
    expect(prompts).toHaveLength(2);
  });

  test("a word broken by stray Latin letters is not accepted as that language", () => {
    expect(isInLanguage(["ನಿmsಮ ರಕ್ತದೊತ್ತಡ ಹೆಚ್ಚಾಗಿದೆ"], "kn")).toBe(false);
    expect(isInLanguage(["आपका रक्तचाप अdhिक है"], "hi")).toBe(false);
    expect(isInLanguage(["ನಿಮ್ಮ ರಕ್ತದೊತ್ತಡ 145/95 mmHgಗಿಂತ ಹೆಚ್ಚು, BPಯನ್ನು ಗಮನಿಸಿ"], "kn")).toBe(true);
  });

  async function doctorTool(body) {
    const { POST } = await import("../backend/api/ai-chat/route.ts");
    const res = await POST(
      new Request("http://local/api/ai-chat", {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionFor(ACCOUNTS.doctor).access_token}` },
        body: JSON.stringify(body),
      })
    );
    return { status: res.status, body: await res.json() };
  }
  const tools = {
    "patient summary": { mode: "clinician_patient_summary", patient: { name: "Test", bp: "145/95" } },
    "article writer": { mode: "clinician_article_assist", action: "draft", title: "Blood pressure" },
  };
  for (const [name, request] of Object.entries(tools)) {
    test(`the doctor's ${name} answers in the chosen language`, async () => {
      replies = [says({ reply: AI_SENTENCES.kn, actionTips: [AI_SENTENCES.kn] })];
      expect(await doctorTool({ ...request, language: "kn" })).toMatchObject({ status: 200, body: { reply: AI_SENTENCES.kn } });
      expect(prompts[0]).toContain("Kannada");
      // An English stand-in must never be shown as if it were the chosen language.
      replies = [() => new Response("quota", { status: 429 })];
      expect(await doctorTool({ ...request, language: "kn" })).toEqual({ status: 503, body: { code: "AI_UNAVAILABLE" } });
      expect(await doctorTool({ ...request, language: "en" })).toMatchObject({ status: 200 });
    });
  }

  test("without a key the AI says it is unavailable", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    const cwd = process.cwd();
    process.chdir("e2e"); // away from a developer's own .env file
    try {
      expect(await chat("hi")).toEqual({ status: 503, body: { code: "AI_UNAVAILABLE" } });
    } finally {
      process.chdir(cwd);
    }
    expect(prompts).toEqual([]);
  });
});
