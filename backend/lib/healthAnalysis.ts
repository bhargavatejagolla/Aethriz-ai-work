/** The part of a health analysis that the model writes. Scores and wording are never filled in when missing. */
export interface AnalysisText {
  wellnessScore: number;
  lifestyleAnalysis: string;
  wellnessInsights: string[];
  foodRecommendations: string[];
  hydrationRecommendation: { targetLiters: number; guidance: string };
  sleepRecommendation: { targetHours: number; guidance: string };
  physicalActivitySuggestions: string[];
  dailySuggestions: string[];
  weeklySuggestions: string[];
  pillarScores: { nutrition: number; hydration: number; sleep: number; activity: number };
  recommendedSpecialty: string;
  recommendedSpecialtyReason: string;
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const list = (value: unknown) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
/** A number the model really gave, or NaN. `Number(null)` would turn a missing score into 0. */
const number = (value: unknown) => (typeof value === "number" || text(value) ? Number(value) : NaN);
const score = (value: unknown) => {
  const n = number(value);
  return n >= 0 && n <= 100 ? Math.round(n) : NaN;
};

export function parseAnalysis(json: Record<string, unknown>): AnalysisText | null {
  const hydration = record(json.hydrationRecommendation);
  const sleep = record(json.sleepRecommendation);
  const pillars = record(json.pillarScores);
  const result: AnalysisText = {
    wellnessScore: score(json.wellnessScore),
    lifestyleAnalysis: text(json.lifestyleAnalysis),
    wellnessInsights: list(json.wellnessInsights),
    foodRecommendations: list(json.foodRecommendations),
    hydrationRecommendation: { targetLiters: number(hydration.targetLiters), guidance: text(hydration.guidance) },
    sleepRecommendation: { targetHours: number(sleep.targetHours), guidance: text(sleep.guidance) },
    physicalActivitySuggestions: list(json.physicalActivitySuggestions),
    dailySuggestions: list(json.dailySuggestions),
    weeklySuggestions: list(json.weeklySuggestions),
    pillarScores: {
      nutrition: score(pillars.nutrition),
      hydration: score(pillars.hydration),
      sleep: score(pillars.sleep),
      activity: score(pillars.activity),
    },
    recommendedSpecialty: text(json.recommendedSpecialty),
    recommendedSpecialtyReason: text(json.recommendedSpecialtyReason),
  };
  const numbers = [
    result.wellnessScore,
    result.hydrationRecommendation.targetLiters,
    result.sleepRecommendation.targetHours,
    ...Object.values(result.pillarScores),
  ];
  const complete =
    numbers.every(Number.isFinite) &&
    result.lifestyleAnalysis &&
    result.wellnessInsights.length > 0 &&
    result.hydrationRecommendation.guidance &&
    result.sleepRecommendation.guidance;
  return complete ? result : null;
}

/** Everything the patient reads. The specialty stays English: it is matched against doctor records. */
export function readableAnalysis(a: AnalysisText): string[] {
  return [
    a.lifestyleAnalysis,
    ...a.wellnessInsights,
    ...a.foodRecommendations,
    a.hydrationRecommendation.guidance,
    a.sleepRecommendation.guidance,
    ...a.physicalActivitySuggestions,
    ...a.dailySuggestions,
    ...a.weeklySuggestions,
    a.recommendedSpecialtyReason,
  ].filter(Boolean);
}
