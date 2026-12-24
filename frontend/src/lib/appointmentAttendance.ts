export type MissedByRole = "patient" | "doctor" | null;

export interface VideoSignalingState {
  nonce?: string;
  offer?: { type: string; sdp?: string } | null;
  answer?: { type: string; sdp?: string } | null;
  doctorIce?: Array<Record<string, unknown>>;
  patientIce?: Array<Record<string, unknown>>;
}

export interface AppointmentAttendanceMeta {
  patientJoinedAt?: string;
  doctorJoinedAt?: string;
  roomChannel?: string;
  roomApprovedAt?: string;
  videoSignaling?: VideoSignalingState;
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
  patientReason?: string;
  patientNotifiedAt?: string;
  rescheduledFrom?: string;
  fineDueInr?: number;
  finePaidInr?: number;
  finePaidAt?: string;
}

export const JOIN_EARLY_MINUTES = 5;
export const MISSED_GRACE_MINUTES = 5;
export const PATIENT_MISSED_FINE_INR = 200;

export function getJoinWindowState(
  scheduledAtIso: string,
  nowMs: number = Date.now()
): { canJoin: boolean; minutesUntilJoin: number } {
  const scheduledMs = new Date(scheduledAtIso).getTime();
  if (Number.isNaN(scheduledMs)) {
    return { canJoin: false, minutesUntilJoin: 0 };
  }
  const openAtMs = scheduledMs - JOIN_EARLY_MINUTES * 60 * 1000;
  const diffMs = openAtMs - nowMs;
  if (diffMs <= 0) {
    return { canJoin: true, minutesUntilJoin: 0 };
  }
  return {
    canJoin: false,
    minutesUntilJoin: Math.ceil(diffMs / 60000),
  };
}

export const DOCTOR_MISSED_REASON_PRESETS = [
  "Doctor is busy in clinic",
  "Emergency surgery / ward round",
  "Network / technical issue",
] as const;

export const PATIENT_MISSED_REASON_PRESETS = [
  "Caught in traffic / travel delay",
  "Medical or family emergency",
  "Internet / device connectivity issue",
  "Work schedule conflict",
] as const;

export const DEFAULT_DOCTOR_SLOTS = [
  "9:00 AM",
  "9:30 AM",
  "10:00 AM",
  "11:30 AM",
  "1:00 PM",
  "2:30 PM",
  "3:00 PM",
  "4:30 PM",
  "5:30 PM",
  "6:30 PM",
  "7:00 PM",
  "8:00 PM",
] as const;

export function parseSlotLabel(label: string): {
  label: string;
  hour: number;
  min: number;
  period: "morning" | "afternoon" | "evening";
} | null {
  const match = label.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hour = parseInt(match[1], 10);
  const min = parseInt(match[2], 10);
  const ampm = match[3].toUpperCase();
  if (hour < 1 || hour > 12 || min < 0 || min > 59) return null;
  if (ampm === "PM" && hour !== 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;
  const period = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  const normalizedHour12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  const normalizedLabel = `${normalizedHour12}:${String(min).padStart(2, "0")} ${ampm}`;
  return { label: normalizedLabel, hour, min, period };
}

export function format24hToSlotLabel(time24: string): string | null {
  const match = time24.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour24 = parseInt(match[1], 10);
  const min = parseInt(match[2], 10);
  if (hour24 < 0 || hour24 > 23 || min < 0 || min > 59) return null;
  const ampm = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 === 0 ? 12 : hour24 > 12 ? hour24 - 12 : hour24;
  return `${hour12}:${String(min).padStart(2, "0")} ${ampm}`;
}

export function sortSlotLabels(labels: string[]): string[] {
  const seen = new Set<string>();
  const parsedList: Array<{ label: string; minutes: number }> = [];
  for (const raw of labels) {
    const p = parseSlotLabel(raw);
    if (!p || seen.has(p.label)) continue;
    seen.add(p.label);
    parsedList.push({ label: p.label, minutes: p.hour * 60 + p.min });
  }
  parsedList.sort((a, b) => a.minutes - b.minutes);
  return parsedList.map((x) => x.label);
}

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
  patientReason: string | null;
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
      patientReason: meta.patientReason || null,
      patientJoined,
      doctorJoined,
      minutesPastScheduled: minutesPast,
    };
  }

  // Manual override or grace-period elapsed (5 mins after scheduled time)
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
    patientReason: meta.patientReason || null,
    patientJoined,
    doctorJoined,
    minutesPastScheduled: minutesPast,
  };
}
