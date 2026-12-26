import { readFileSync } from "node:fs";
import { join } from "node:path";
import { open } from "./open.mjs";

export const WEBSITE_LANGUAGES = ["en", "hi", "bn", "mr", "te", "ta", "gu", "or", "kn", "ml", "pa", "as"];
export const TRANSLATED = WEBSITE_LANGUAGES.filter((code) => code !== "en");

export const catalog = (code) =>
  JSON.parse(readFileSync(join(process.cwd(), `frontend/src/lib/i18n/messages/${code}.json`), "utf8"));

/** Returns t(key, vars) for one language, failing loudly instead of falling back to English. */
export function wording(code) {
  const messages = catalog(code);
  const english = catalog("en");
  return (key, vars = {}) => {
    const text = messages[key] ?? (key.startsWith("safety.") ? english[key] : undefined);
    if (!text) throw new Error(`No ${code} wording for ${key}`);
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
  };
}

/** One plausible AI sentence per language, with a reading, a unit and a test name that must survive unchanged. */
export const AI_SENTENCES = {
  en: "Your blood pressure is 145/95 mmHg and your HbA1c is 6.1%, so talk to a doctor and walk for 30 minutes.",
  hi: "आपका ब्लड प्रेशर 145/95 mmHg और HbA1c 6.1% है, इसलिए डॉक्टर से बात करें और 30 मिनट टहलें।",
  bn: "আপনার রক্তচাপ 145/95 mmHg এবং HbA1c 6.1%, তাই ডাক্তারের সঙ্গে কথা বলুন এবং 30 মিনিট হাঁটুন।",
  mr: "तुमचा रक्तदाब 145/95 mmHg आणि HbA1c 6.1% आहे, म्हणून डॉक्टरांशी बोला आणि 30 मिनिटे चाला.",
  te: "మీ రక్తపోటు 145/95 mmHg మరియు HbA1c 6.1% ఉంది, కాబట్టి డాక్టర్‌తో మాట్లాడండి, 30 నిమిషాలు నడవండి.",
  ta: "உங்கள் இரத்த அழுத்தம் 145/95 mmHg மற்றும் HbA1c 6.1% உள்ளது, எனவே மருத்துவரிடம் பேசுங்கள், 30 நிமிடங்கள் நடங்கள்.",
  gu: "તમારું બ્લડ પ્રેશર 145/95 mmHg અને HbA1c 6.1% છે, તેથી ડૉક્ટર સાથે વાત કરો અને 30 મિનિટ ચાલો.",
  or: "ଆପଣଙ୍କ ରକ୍ତଚାପ 145/95 mmHg ଏବଂ HbA1c 6.1% ଅଛି, ତେଣୁ ଡାକ୍ତରଙ୍କ ସହ କଥା ହୁଅନ୍ତୁ ଏବଂ 30 ମିନିଟ୍ ଚାଲନ୍ତୁ।",
  kn: "ನಿಮ್ಮ ರಕ್ತದೊತ್ತಡ 145/95 mmHg ಮತ್ತು HbA1c 6.1% ಇದೆ, ಆದ್ದರಿಂದ ವೈದ್ಯರೊಂದಿಗೆ ಮಾತನಾಡಿ ಮತ್ತು 30 ನಿಮಿಷ ನಡೆಯಿರಿ.",
  ml: "നിങ്ങളുടെ രക്തസമ്മർദ്ദം 145/95 mmHg, HbA1c 6.1% ആണ്, അതിനാൽ ഡോക്ടറോട് സംസാരിക്കുകയും 30 മിനിറ്റ് നടക്കുകയും ചെയ്യുക.",
  pa: "ਤੁਹਾਡਾ ਬਲੱਡ ਪ੍ਰੈਸ਼ਰ 145/95 mmHg ਅਤੇ HbA1c 6.1% ਹੈ, ਇਸ ਲਈ ਡਾਕਟਰ ਨਾਲ ਗੱਲ ਕਰੋ ਅਤੇ 30 ਮਿੰਟ ਸੈਰ ਕਰੋ।",
  as: "আপোনাৰ ৰক্তচাপ 145/95 mmHg আৰু HbA1c 6.1%, সেয়ে চিকিৎসকৰ সৈতে কথা পাতক আৰু 30 মিনিট খোজ কাঢ়ক।",
};

export function analysisReply(code) {
  const text = AI_SENTENCES[code];
  return {
    wellnessScore: 71,
    lifestyleAnalysis: text,
    wellnessInsights: [text],
    foodRecommendations: [text],
    hydrationRecommendation: { targetLiters: 2.5, guidance: text },
    sleepRecommendation: { targetHours: 8, guidance: text },
    physicalActivitySuggestions: [text],
    dailySuggestions: [text],
    weeklySuggestions: [text],
    pillarScores: { nutrition: 70, hydration: 60, sleep: 80, activity: 65 },
    recommendedSpecialty: "Cardiology",
    recommendedSpecialtyReason: text,
  };
}

/** Answers a profile request with the real test data, but with `code` as the saved language. */
export async function answerInLanguage(route, code) {
  try {
    const response = await route.fetch();
    const json = await response.json();
    const health = { ...json.health, language: code, languageIsSet: true, freeAnalysesUsed: 0 };
    await route.fulfill({ response, json: { ...json, health } });
  } catch (error) {
    // The page moved on while the request was in flight, so nobody is waiting for the answer.
    if (!/disposed|closed|already handled/i.test(String(error))) throw error;
  }
}

/**
 * Opens a route as a patient whose profile is set to `code`. The language is answered here rather than written
 * to the shared fake database, because other tests use the same account at the same time.
 */
export async function openAsPatient(page, path, code) {
  const saved = [];
  await page.route("**/api/patient/data*", async (route) => {
    const request = route.request();
    if (request.method() === "PATCH") {
      saved.push(request.postDataJSON());
      return route.fulfill({ json: { success: true } });
    }
    if (request.method() !== "GET") return route.fallback();
    await answerInLanguage(route, saved.findLast((body) => body.language)?.language ?? code);
  });
  await open(page, path, "patient");
  return saved;
}
