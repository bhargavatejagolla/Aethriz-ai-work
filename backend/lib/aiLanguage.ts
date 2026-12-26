import { normalizeLanguage, SUPPORTED_LANGUAGES } from "@/lib/languages-shared";

/** Unicode scripts a reply may be written in. Languages that share a script are told apart by common words below. */
const SCRIPTS: Record<string, RegExp> = {
  bn: /\p{Script=Bengali}/u,
  as: /\p{Script=Bengali}/u,
  mni: /\p{Script=Bengali}|\p{Script=Meetei_Mayek}/u,
  te: /\p{Script=Telugu}/u,
  ta: /\p{Script=Tamil}/u,
  gu: /\p{Script=Gujarati}/u,
  kn: /\p{Script=Kannada}/u,
  ml: /\p{Script=Malayalam}/u,
  pa: /\p{Script=Gurmukhi}/u,
  or: /\p{Script=Oriya}/u,
  sat: /\p{Script=Ol_Chiki}/u,
  ur: /\p{Script=Arabic}/u,
  sd: /\p{Script=Arabic}|\p{Script=Devanagari}/u,
  ks: /\p{Script=Arabic}|\p{Script=Devanagari}/u,
  ar: /\p{Script=Arabic}/u,
  en: /\p{Script=Latin}/u,
  es: /\p{Script=Latin}/u,
  fr: /\p{Script=Latin}/u,
};
const DEVANAGARI = /\p{Script=Devanagari}/u;

/** Hindi and Marathi share a script, so a reply in the wrong one of the two is caught by its commonest words. */
const COMMON_WORDS: Record<string, Set<string>> = {
  hi: new Set(["है", "हैं", "और", "नहीं", "करें", "के", "की", "का", "से", "में", "आपका", "आपकी", "आपके", "लें"]),
  mr: new Set(["आहे", "आहेत", "आणि", "नाही", "करा", "तुमचा", "तुमची", "तुमचे", "तुमच्या", "घ्या", "किंवा", "व"]),
};

/** Assamese shares the Bengali script but writes "ra" and "wa" with its own letters. */
const ASSAMESE_LETTERS = /[ৰৱ]/g;
const BENGALI_RA = /র/g;

/** Shares of a reply's letters that must be in the expected script. The rest leaves room for names such as "HbA1c". */
const MIN_OVERALL_SHARE = 0.6;
const MIN_FIELD_SHARE = 0.4;
const SHORT_FIELD_LETTERS = 12;

export function resolveAiLanguage(value: unknown): string {
  return normalizeLanguage(typeof value === "string" ? value : null);
}

export function languageInstruction(language: string, { simple = false, strict = false } = {}): string {
  const entry = SUPPORTED_LANGUAGES.find((l) => l.code === language) ?? SUPPORTED_LANGUAGES[0];
  const name = entry.label === entry.nativeLabel ? entry.label : `${entry.label} (${entry.nativeLabel})`;
  return [
    `Write every sentence the user will read in ${name}, using its own script. The user may write in any language; still answer in ${name}.`,
    "Keep medical names, medicine names and test names exact; you may add a short explanation in the same language.",
    "Copy every measurement, date and number exactly as given, with digits 0-9 and the original unit symbols (mmHg, mg/dL, bpm, kg, cm).",
    "Keep all JSON keys in English.",
    simple ? "Use short sentences and familiar words. Explain each medical term in plain words and keep its clinical name." : "",
    strict ? `Your previous answer was not fully in ${name}. Do not use any other language for sentences.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const ZERO_DIGITS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];

/** Rewrites native digits as 0-9, so readings look the same in every language. The values do not change. */
export function normalizeDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0)!;
    const zero = ZERO_DIGITS.find((z) => code >= z && code <= z + 9);
    return zero === undefined ? digit : String(code - zero);
  });
}

function scriptShare(text: string, script: RegExp): { letters: number; share: number } {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return { letters: 0, share: 1 };
  return { letters: letters.length, share: letters.filter((l) => script.test(l)).length / letters.length };
}

function countWords(text: string, words: Set<string>): number {
  return (text.match(/[\p{L}\p{M}]+/gu) ?? []).filter((word) => words.has(word)).length;
}

/**
 * Whether the reply is written in the requested language. It judges the script, plus common words for Hindi and
 * Marathi and the letters that separate Bengali from Assamese, so it catches English or mixed replies. It cannot judge grammar or medical accuracy.
 */
export function isInLanguage(fields: string[], language: string): boolean {
  const script = SCRIPTS[language] ?? DEVANAGARI;
  const text = fields.join("\n");
  const overall = scriptShare(text, script);
  if (overall.letters === 0 || overall.share < MIN_OVERALL_SHARE) return false;
  const everyFieldMatches = fields.every((field) => {
    const { letters, share } = scriptShare(field, script);
    return letters <= SHORT_FIELD_LETTERS || share >= MIN_FIELD_SHARE;
  });
  if (!everyFieldMatches) return false;
  // The model sometimes drops stray Latin letters into the middle of a word. Suffixes after "BP" or "mmHg" are fine.
  if (!script.test("a")) {
    const broken = new RegExp(`(?:${script.source})\\p{Script=Latin}+(?:${script.source})`, "u");
    if (broken.test(text)) return false;
  }
  if (language === "hi") return countWords(text, COMMON_WORDS.mr) <= countWords(text, COMMON_WORDS.hi);
  if (language === "mr") return countWords(text, COMMON_WORDS.hi) <= countWords(text, COMMON_WORDS.mr);
  const assamese = (text.match(ASSAMESE_LETTERS) ?? []).length;
  const bengaliRa = (text.match(BENGALI_RA) ?? []).length;
  if (language === "as") return assamese > bengaliRa;
  if (language === "bn") return assamese <= bengaliRa;
  return true;
}
