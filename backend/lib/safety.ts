/**
 * Fixed medical safety rules shared by the server and the browser. No AI is involved, so they work when AI is down.
 * The thresholds need review by a qualified clinician before launch.
 */
export type Severity = "Attention" | "Watch" | "Optimal" | "Unknown";

const EMERGENCY = [
  // Chest or heart pain, in either word order: "chest is paining", "pain in my heart".
  /\b(chest|heart)( is| was| feels?)? ?(pain|hurt|ache|aching|pressure|tight|discomfort|heaviness)/i,
  /\b(pain|paining|pressure|tightness|discomfort|heaviness|ache)s?\s+(in|on|around|near)\s+(my |the )?(chest|heart)\b/i,
  /crushing.{0,20}chest|heart attack/i,
  /(can ?not|can'?t|unable to|struggling to|difficulty|trouble) breath|short(ness)? of breath|not breathing|choking/i,
  /(face|mouth).{0,15}droop|slurred speech|speech is slurred|\bstroke\b|sudden (weakness|numbness)/i,
  /suicid|kill (myself|my self)|end my life|want to die|self[- ]?harm/i,
  /(heavy|severe|uncontrolled) bleeding|bleeding (heavily|badly)|bleeding.{0,30}(not|won'?t) stop/i,
  /unconscious|not responding|passed out|seizure|overdose|poisoned|anaphyla/i,
  /सीने में दर्द|सांस नहीं|आत्महत्या|बेहोश/,
  // Chest and heart pain in the website's other languages. Needs review by native speakers.
  /(छाती|दिल) में दर्द|বুকে ব্যথা|হার্টে ব্যথা|छातीत (दुख|वेदना)/,
  /(ఛాతీ|గుండె)(లో)? ?నొప్పి|(நெஞ்சு|நெஞ்சில்|மார்பு|இதய) வலி|છાતીમાં (દુઃ?ખ|દર્દ)/,
  /(ଛାତ[ିୀ]|ହୃଦୟ)(ରେ)? ?(ଯନ୍ତ୍ରଣା|ବ୍ୟଥା|କଷ୍ଟ|ବିନ୍ଧା|ଦରଜ)|(ಎದೆ(ಯಲ್ಲಿ)?|ಹೃದಯ(ದಲ್ಲಿ)?) ?(ನೋವ|ನೋಯ)/,
  /(നെഞ്ച[്ു]?|നെഞ്ചി(ൽ|ല്‍)|ഹൃദയ(ത്തിൽ|ത്തില്‍)?) ?വേദന/,
  /(ਛਾਤੀ|ਦਿਲ) ?(ਵਿੱਚ|ਵਿਚ|'ਚ|’ਚ|ਚ)? ?(ਦਰਦ|ਪੀੜ)|(বুকু|হৃদযন্ত্ৰ)(ত|ৰ)? ?(বিষ|যন্ত্ৰণা)/,
];

export const EMERGENCY_REPLY =
  "This may be a medical emergency. Call 112 now, or go to the nearest hospital emergency department. Do not wait for an online reply or drive yourself. If you are thinking of harming yourself, call 112 or the Tele-MANAS helpline on 14416, and stay with someone you trust.";

export function isEmergencyMessage(text: string): boolean {
  return EMERGENCY.some((pattern) => pattern.test(text));
}

const inRange = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;

export function parseBp(value: unknown): { sys: number; dia: number } | null {
  const match = String(value ?? "").match(/^\s*(\d{2,3})\s*\/\s*(\d{2,3})\s*(mm ?hg)?\s*$/i);
  if (!match) return null;
  const sys = Number(match[1]);
  const dia = Number(match[2]);
  return inRange(sys, 50, 300) && inRange(dia, 30, 200) && sys > dia ? { sys, dia } : null;
}

export function urgentWarnings({ sys, dia, sugar, symptoms }: { sys?: number; dia?: number; sugar?: number; symptoms?: string }): string[] {
  const warnings: string[] = [];
  if (symptoms && isEmergencyMessage(symptoms)) warnings.push(EMERGENCY_REPLY);
  if ((sys && sys >= 180) || (dia && dia >= 120)) {
    warnings.push("Your blood pressure is dangerously high. Rest and measure again in 5 minutes. If it is still this high, or you have chest pain, breathlessness, weakness or vision changes, call 112.");
  } else if ((sys && sys < 90) || (dia && dia < 60)) {
    warnings.push("Your blood pressure is low. If you feel faint, confused or very weak, call 112. Otherwise speak to a doctor soon.");
  }
  if (sugar && sugar < 70) {
    warnings.push("Your blood sugar is low. Take fast-acting sugar now, such as glucose or fruit juice, and check again in 15 minutes. If you are confused or cannot swallow, someone should call 112.");
  } else if (sugar && sugar >= 300) {
    warnings.push("Your blood sugar is very high. Contact a doctor today. If you are vomiting, drowsy or breathing fast, call 112.");
  }
  return warnings;
}

export function vitalsSeverity(v: { bp?: unknown; bloodSugar?: unknown; hba1c?: unknown; medicalHistory?: unknown }): Severity {
  const bp = parseBp(v.bp);
  const sugar = Number(v.bloodSugar) > 0 ? Number(v.bloodSugar) : null;
  const hba1c = Number(v.hba1c) > 0 ? Number(v.hba1c) : null;
  if (!bp && sugar === null && hba1c === null) return "Unknown";
  if (
    (bp && (bp.sys >= 140 || bp.dia >= 90 || bp.sys < 90 || bp.dia < 60)) ||
    (sugar !== null && (sugar < 70 || sugar >= 250)) ||
    (hba1c !== null && hba1c >= 6.5)
  ) {
    return "Attention";
  }
  if (
    (bp && (bp.sys >= 130 || bp.dia >= 85)) ||
    (sugar !== null && sugar >= 140) ||
    (hba1c !== null && hba1c >= 5.7) ||
    String(v.medicalHistory ?? "").trim()
  ) {
    return "Watch";
  }
  return "Optimal";
}

const LIMITS: Array<[key: string, label: string, min: number, max: number]> = [
  ["age", "age", 1, 120],
  ["height", "height (cm)", 40, 260],
  ["weight", "weight (kg)", 2, 400],
  ["systolicBp", "systolic blood pressure", 50, 300],
  ["diastolicBp", "diastolic blood pressure", 30, 200],
  ["bloodSugar", "blood sugar (mg/dL)", 20, 900],
  ["heartRate", "heart rate", 25, 250],
  ["sleepHours", "sleep hours", 0, 24],
  ["dailyWaterLiters", "daily water (litres)", 0, 15],
  ["exerciseFrequencyPerWeek", "exercise days per week", 0, 7],
];

/** Returns a message for the first impossible value, or null. Blank values are allowed. */
export function validateReadings(values: Record<string, unknown>): string | null {
  const blank = (value: unknown) => value === undefined || value === null || value === "";
  for (const [key, label, min, max] of LIMITS) {
    const value = values[key];
    if (!blank(value) && !inRange(Number(value), min, max)) return `Please enter a valid ${label} between ${min} and ${max}.`;
  }
  if (!blank(values.bp) && !parseBp(values.bp)) return "Please enter a valid blood pressure, such as 120/80.";
  return null;
}

export function ageGroupFor(range: string): "child" | "young" | "adult" | "senior" {
  const from = parseInt(range, 10);
  if (from >= 55) return "senior";
  if (from >= 35) return "adult";
  if (from >= 18) return "young";
  return "child";
}

export const VERIFIED_IDENTITY_ERROR =
  "Your name, specialty and registration number are verified. Contact AETHRIZ support to change them.";

/** True when a verified doctor tries to change the details that were checked. Blank means "keep". */
export function changesVerifiedIdentity(
  existing: { verification_status?: string | null; name?: string | null; specialization?: string | null; registration_no?: string | null } | null | undefined,
  next: { name?: unknown; specialization?: unknown; registration_no?: unknown }
): boolean {
  if (existing?.verification_status !== "verified") return false;
  return (["name", "specialization", "registration_no"] as const).some((key) => {
    const value = typeof next[key] === "string" ? (next[key] as string).trim() : "";
    return value !== "" && value !== String(existing[key] ?? "").trim();
  });
}
