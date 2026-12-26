/** The short names used by the doctor filters. A doctor saved as "Cardiology & Cardiovascular Medicine" is filed under "Cardiology". */
const AREAS = ["Endocrinology", "Cardiology", "Neurology", "Pulmonology", "Nutrition", "Thyroid", "General Physician"];

export function specialtyArea(specialty: string): string {
  return AREAS.find((area) => specialty.startsWith(area)) ?? specialty;
}

/** Everyday words patients filter by, and the kinds of doctor who treat them. */
const CONCERNS: Record<string, string[]> = {
  Diabetes: ["Endocrinology", "Nutrition"],
  Thyroid: ["Endocrinology", "Thyroid"],
  Weight: ["Endocrinology", "Nutrition"],
  Heart: ["Cardiology"],
  "Blood pressure": ["Cardiology", "General Physician"],
  Breathing: ["Pulmonology"],
  Cough: ["Pulmonology", "General Physician"],
  Headache: ["Neurology", "General Physician"],
  Memory: ["Neurology"],
  Sleep: ["Neurology", "Pulmonology"],
};

/** `filter` is "All", a short specialty name or a concern. */
export function matchesFilter(specialty: string, filter: string): boolean {
  const area = specialtyArea(specialty);
  return filter === "All" || area === filter || (CONCERNS[filter]?.includes(area) ?? false);
}

/** The concerns that at least one of these doctors treats, so no filter leads to an empty list. */
export function concernsFor(specialties: string[]): string[] {
  return Object.keys(CONCERNS).filter((concern) => specialties.some((s) => matchesFilter(s, concern)));
}
