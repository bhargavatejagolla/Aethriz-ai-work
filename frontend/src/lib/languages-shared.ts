export interface SupportedLanguage {
  code: string;
  label: string;
  nativeLabel: string;
}

/** Languages the website itself is available in: each one has a message catalog in lib/i18n/messages. */
export const WEBSITE_LANGUAGE_CODES = ["en", "hi", "bn", "mr", "te", "ta", "gu", "or", "kn", "ml", "pa", "as"] as const;
export type WebsiteLanguage = (typeof WEBSITE_LANGUAGE_CODES)[number];

/**
 * How far a language has got. Move a code to "reviewed" only after a fluent reader has approved its catalog.
 * - "source": the original wording.
 * - "draft": has a complete catalog, but no fluent reader has approved it yet.
 * - "listed": can be stored as a preference; the website is shown in English.
 */
export type LanguageStatus = "source" | "reviewed" | "draft" | "listed";
const REVIEWED_LANGUAGES: readonly string[] = [];

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी" },
  { code: "bn", label: "Bengali", nativeLabel: "বাংলা" },
  { code: "te", label: "Telugu", nativeLabel: "తెలుగు" },
  { code: "mr", label: "Marathi", nativeLabel: "मराठी" },
  { code: "ta", label: "Tamil", nativeLabel: "தமிழ்" },
  { code: "gu", label: "Gujarati", nativeLabel: "ગુજરાતી" },
  { code: "kn", label: "Kannada", nativeLabel: "ಕನ್ನಡ" },
  { code: "ml", label: "Malayalam", nativeLabel: "മലയാളം" },
  { code: "ur", label: "Urdu", nativeLabel: "اردو" },
  { code: "pa", label: "Punjabi", nativeLabel: "ਪੰਜਾਬੀ" },
  { code: "or", label: "Odia", nativeLabel: "ଓଡ଼ିଆ" },
  { code: "as", label: "Assamese", nativeLabel: "অসমীয়া" },
  { code: "mai", label: "Maithili", nativeLabel: "मैथिली" },
  { code: "sa", label: "Sanskrit", nativeLabel: "संस्कृतम्" },
  { code: "kok", label: "Konkani", nativeLabel: "कोंकणी" },
  { code: "ne", label: "Nepali", nativeLabel: "नेपाली" },
  { code: "sd", label: "Sindhi", nativeLabel: "سنڌي" },
  { code: "doi", label: "Dogri", nativeLabel: "डोगरी" },
  { code: "mni", label: "Manipuri", nativeLabel: "মৈতৈলোন্" },
  { code: "brx", label: "Bodo", nativeLabel: "बड़ो" },
  { code: "sat", label: "Santali", nativeLabel: "ᱥᱟᱱᱛᱟᱲᱤ" },
  { code: "ks", label: "Kashmiri", nativeLabel: "کٲشُر" },
  { code: "es", label: "Spanish", nativeLabel: "Español" },
  { code: "fr", label: "French", nativeLabel: "Français" },
  { code: "ar", label: "Arabic", nativeLabel: "العربية" },
];

export type Language = string;

export function isWebsiteLanguage(code: string | null | undefined): code is WebsiteLanguage {
  return WEBSITE_LANGUAGE_CODES.some((c) => c === code);
}

export function getLanguageStatus(code: string): LanguageStatus {
  if (code === "en") return "source";
  if (!isWebsiteLanguage(code)) return "listed";
  return REVIEWED_LANGUAGES.includes(code) ? "reviewed" : "draft";
}

/** "Hindi — हिन्दी"; English has no second name to show. */
export function getLanguageOptionLabel(lang: SupportedLanguage): string {
  return lang.label === lang.nativeLabel ? lang.label : `${lang.label} — ${lang.nativeLabel}`;
}

export function isSupportedLanguage(code: string | null | undefined): code is string {
  if (!code) return false;
  return SUPPORTED_LANGUAGES.some((l) => l.code === code);
}

export function getLanguageLabel(code: string | null | undefined): string {
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found ? `${found.label} (${found.nativeLabel})` : "English (English)";
}

export function normalizeLanguage(code: string | null | undefined): string {
  if (!code) return "en";
  const lower = code.trim().toLowerCase();
  const exact = SUPPORTED_LANGUAGES.find((l) => l.code === lower);
  if (exact) return exact.code;
  const byLabel = SUPPORTED_LANGUAGES.find(
    (l) => l.label.toLowerCase() === lower || l.nativeLabel.toLowerCase() === lower
  );
  return byLabel ? byLabel.code : "en";
}

/** The English name for a stored language, which may be a code ("hi") or already a name. */
export function getLanguageName(value: string): string {
  const wanted = value.trim().toLowerCase();
  return SUPPORTED_LANGUAGES.find((l) => l.code === wanted)?.label ?? value;
}
