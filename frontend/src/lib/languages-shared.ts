export interface SupportedLanguage {
  code: string;
  label: string;
  nativeLabel: string;
}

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

export function isSupportedLanguage(code: string | null | undefined): boolean {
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
