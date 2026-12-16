export type MissedByRole = "patient" | "doctor" | null;

export interface AppointmentAttendanceMeta {
  patientJoinedAt?: string;
  doctorJoinedAt?: string;
  callStartedAt?: string;
  callEndedAt?: string;
  callDurationSec?: number;
  patientRating?: number;
  patientFeedback?: string;
  patientFeedbackAt?: string;
  patientFeedbackPublic?: boolean;
  missedBy?: MissedByRole;
  doctorReason?: string;
  doctorNotifiedAt?: string;
  rescheduledFrom?: string;
  finePaidInr?: number;
  finePaidAt?: string;
}

export const MISSED_GRACE_MINUTES = 15;
export const PATIENT_MISSED_FINE_INR = 200;

export const DOCTOR_MISSED_REASON_PRESETS = [
  "Doctor is busy in clinic",
  "Emergency surgery / ward round",
  "Network / technical issue",
] as const;

const META_REGEX = /<!--AETHRIZ_META:(.*?)-->/;

export function parseAppointmentNotes(rawNotes: string | null | undefined): {
  cleanNotes: string;
  meta: AppointmentAttendanceMeta;
} {
  const text = rawNotes || "";
  const match = text.match(META_REGEX);
  if (!match) {
    return { cleanNotes: text.trim(), meta: {} };
  }
  let parsed: AppointmentAttendanceMeta = {};
  try {
    parsed = JSON.parse(match[1]) as AppointmentAttendanceMeta;
  } catch {
    parsed = {};
  }
  const cleanNotes = text.replace(META_REGEX, "").trim();
  return { cleanNotes, meta: parsed };
}

export function serializeAppointmentNotes(
  cleanNotes: string,
  meta: AppointmentAttendanceMeta
): string {
  const clean = (cleanNotes || "").replace(META_REGEX, "").trim();
  const hasKeys = Object.values(meta).some((v) => v !== undefined && v !== null && v !== "");
  if (!hasKeys) return clean;
  const tag = `<!--AETHRIZ_META:${JSON.stringify(meta)}-->`;
  return clean ? `${clean}\n${tag}` : tag;
}

export interface EvaluatedAttendance {
  isMissed: boolean;
  missedBy: MissedByRole;
  fineRequiredInr: number;
  doctorReason: string | null;
  patientJoined: boolean;
  doctorJoined: boolean;
  minutesPastScheduled: number;
}

export function evaluateAppointmentAttendance(input: {
  scheduledAt: string;
  status: string;
  notes?: string | null;
  nowMs?: number;
}): EvaluatedAttendance {
  const { meta } = parseAppointmentNotes(input.notes);
  const now = input.nowMs ?? Date.now();
  const scheduledMs = new Date(input.scheduledAt).getTime();
  const minutesPast = Number.isFinite(scheduledMs)
    ? Math.floor((now - scheduledMs) / 60000)
    : -1;

  const patientJoined = Boolean(meta.patientJoinedAt);
  const doctorJoined = Boolean(meta.doctorJoinedAt);

  if (input.status === "completed" || input.status === "cancelled") {
    return {
      isMissed: false,
      missedBy: null,
      fineRequiredInr: 0,
      doctorReason: meta.doctorReason || null,
      patientJoined,
      doctorJoined,
      minutesPastScheduled: minutesPast,
    };
  }

  // Manual override or grace-period elapsed (15 mins after scheduled time)
  const pastGrace = minutesPast >= MISSED_GRACE_MINUTES;
  let missedBy: MissedByRole = meta.missedBy || null;

  if (!missedBy && pastGrace) {
    if (doctorJoined && !patientJoined) {
      missedBy = "patient";
    } else if (!doctorJoined) {
      missedBy = "doctor";
    }
  }

  const isMissed = Boolean(missedBy);
  const fineRequiredInr = missedBy === "patient" ? PATIENT_MISSED_FINE_INR : 0;

  return {
    isMissed,
    missedBy,
    fineRequiredInr,
    doctorReason: meta.doctorReason || null,
    patientJoined,
    doctorJoined,
    minutesPastScheduled: minutesPast,
  };
}
