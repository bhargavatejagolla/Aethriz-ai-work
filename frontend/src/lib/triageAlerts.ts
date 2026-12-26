/** Emergency vitals shown on the doctor dashboard. A reading comes back after it changes. */

export function triageAckKey(patient: { id: string; bp: string }): string {
  return `${patient.id}|${patient.bp}`;
}

/** The first emergency patient the doctor has not acknowledged, or null. Only "Attention" counts. */
export function emergencyTriagePatient<T extends { id: string; bp: string; severity: string }>(
  patients: T[],
  acknowledged: Set<string>
): T | null {
  return patients.find((p) => p.severity === "Attention" && !acknowledged.has(triageAckKey(p))) ?? null;
}
