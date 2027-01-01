export type MissedByRole = "patient" | "doctor" | null;

export type CanonicalAppointmentStatus =
  | "pending"
  | "confirmed"
  | "waiting_for_doctor"
  | "in_progress"
  | "temporarily_disconnected"
  | "reschedule_requested"
  | "rescheduled"
  | "completed"
  | "cancelled";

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
  waitingStartedAt?: string;
  waitingAlertSentAt?: string;
  doctorTemporarilyLeftAt?: string;
  patientLeftAt?: string;
  meetingSessionId?: string;
  meetingInvalidatedAt?: string;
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
  cancelReason?: string;
  visitNotes?: string;
  cancelledAt?: string;
  doctorNotifiedAt?: string;
  patientReason?: string;
  patientNotifiedAt?: string;
  rescheduledFrom?: string;
  rescheduleReasonCategory?: string;
  rescheduleReason?: string;
  rescheduleRequestedAt?: string;
  rescheduleRequestedBy?: string;
  originalAppointmentId?: string;
  replacementAppointmentId?: string;
  paymentReference?: string;
  autoRescheduledAt?: string;
  rescheduledMessage?: string;
  fineDueInr?: number;
  finePaidInr?: number;
  finePaidAt?: string;
}

export const JOIN_EARLY_MINUTES = 5;
export const WAITING_ALERT_MINUTES = 10;
export const MISSED_GRACE_MINUTES = 60;
export const PATIENT_MISSED_FINE_INR = 0;
export const RESCHEDULED_NOTIFICATION_MESSAGE = "The meeting has been rescheduled.";

export const DOCTOR_RESCHEDULE_REASON_CATEGORIES = [
  "Medical Emergency",
  "Emergency Surgery",
  "Hospital Emergency",
  "Unexpected Delay",
  "Personal Emergency",
  "Other",
] as const;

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

export const ACTIVE_WAITING_STATUSES = new Set<string>([
  "waiting_for_doctor",
  "in_progress",
  "temporarily_disconnected",
]);

export const NON_JOINABLE_STATUSES = new Set<string>([
  "completed",
  "cancelled",
  "reschedule_requested",
  "rescheduled",
]);

const ALLOWED_TRANSITIONS: Record<string, Set<string>> = {
  pending: new Set([
    "confirmed",
    "waiting_for_doctor",
    "in_progress",
    "reschedule_requested",
    "rescheduled",
    "cancelled",
  ]),
  confirmed: new Set([
    "waiting_for_doctor",
    "in_progress",
    "reschedule_requested",
    "rescheduled",
    "cancelled",
  ]),
  waiting_for_doctor: new Set([
    "waiting_for_doctor",
    "in_progress",
    "reschedule_requested",
    "rescheduled",
    "cancelled",
    "confirmed",
  ]),
  in_progress: new Set([
    "in_progress",
    "temporarily_disconnected",
    "completed",
    "reschedule_requested",
  ]),
  temporarily_disconnected: new Set([
    "in_progress",
    "temporarily_disconnected",
    "completed",
    "reschedule_requested",
  ]),
  reschedule_requested: new Set(["rescheduled", "confirmed", "cancelled"]),
  rescheduled: new Set(["confirmed", "cancelled"]),
  completed: new Set(["completed"]),
  cancelled: new Set(["cancelled"]),
};

export function isValidStatusTransition(fromStatus: string, toStatus: string): boolean {
  const from = (fromStatus || "pending").toLowerCase();
  const to = (toStatus || "").toLowerCase();
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from]?.has(to) ?? false;
}

export function getJoinWindowState(
  scheduledAtIso: string,
  nowMs: number = Date.now(),
  status?: string
): { canJoin: boolean; minutesUntilJoin: number; openAtMs: number; reason?: string } {
  const normalizedStatus = (status || "").toLowerCase();
  const scheduledMs = new Date(scheduledAtIso).getTime();
  if (Number.isNaN(scheduledMs)) {
    return { canJoin: false, minutesUntilJoin: 0, openAtMs: 0, reason: "Invalid schedule time." };
  }
  const openAtMs = scheduledMs - JOIN_EARLY_MINUTES * 60 * 1000;

  if (normalizedStatus && NON_JOINABLE_STATUSES.has(normalizedStatus)) {
    return {
      canJoin: false,
      minutesUntilJoin: 0,
      openAtMs,
      reason:
        normalizedStatus === "completed"
          ? "This consultation has been completed."
          : normalizedStatus === "cancelled"
          ? "This consultation was cancelled."
          : "This consultation needs to be rescheduled before joining.",
    };
  }

  // Always allow rejoining active/waiting sessions
  if (ACTIVE_WAITING_STATUSES.has(normalizedStatus)) {
    return { canJoin: true, minutesUntilJoin: 0, openAtMs };
  }

  const diffMs = openAtMs - nowMs;
  if (diffMs <= 0) {
    return { canJoin: true, minutesUntilJoin: 0, openAtMs };
  }
  return {
    canJoin: false,
    minutesUntilJoin: Math.ceil(diffMs / 60000),
    openAtMs,
  };
}

export function formatJoinOpenTime(scheduledAtIso: string): string {
  const scheduledMs = new Date(scheduledAtIso).getTime();
  if (Number.isNaN(scheduledMs)) return "";
  const openAt = new Date(scheduledMs - JOIN_EARLY_MINUTES * 60 * 1000);
  return openAt.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function getStatusDisplayLabel(status: string): string {
  switch ((status || "").toLowerCase()) {
    case "waiting_for_doctor":
      return "Waiting for Doctor";
    case "in_progress":
      return "In Progress";
    case "temporarily_disconnected":
      return "Doctor Reconnecting";
    case "reschedule_requested":
      return "Reschedule Requested";
    case "rescheduled":
      return "Rescheduled";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    case "confirmed":
      return "Confirmed";
    default:
      return "Confirmed";
  }
}

export function shouldAutoMarkRescheduled(input: {
  scheduledAt: string;
  status: string;
  notes?: string | null;
  nowMs?: number;
}): boolean {
  const s = (input.status || "").toLowerCase();
  if (
    s === "completed" ||
    s === "cancelled" ||
    s === "rescheduled" ||
    s === "reschedule_requested" ||
    s === "in_progress" ||
    s === "temporarily_disconnected"
  ) {
    return false;
  }
  const scheduledMs = new Date(input.scheduledAt).getTime();
  if (Number.isNaN(scheduledMs)) return false;
  const now = input.nowMs ?? Date.now();
  const minutesPast = Math.floor((now - scheduledMs) / 60000);
  if (minutesPast < MISSED_GRACE_MINUTES) return false;
  const { meta } = parseAppointmentNotes(input.notes);
  return !(Boolean(meta.patientJoinedAt) && Boolean(meta.doctorJoinedAt));
}

export function shouldTriggerWaitingAlert(input: {
  status: string;
  notes?: string | null;
  nowMs?: number;
}): boolean {
  if ((input.status || "").toLowerCase() !== "waiting_for_doctor") return false;
  const { meta } = parseAppointmentNotes(input.notes);
  if (meta.doctorJoinedAt || meta.waitingAlertSentAt || !meta.waitingStartedAt) return false;
  const startedMs = new Date(meta.waitingStartedAt).getTime();
  if (Number.isNaN(startedMs)) return false;
  const now = input.nowMs ?? Date.now();
  return now - startedMs >= WAITING_ALERT_MINUTES * 60 * 1000;
}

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

/**
 * Text a person typed, made unable to pose as the hidden visit record, which begins with "<!--".
 * Use it on anything from a browser before it goes into the notes.
 */
export function withoutHiddenMarkers(text: string): string {
  return text.replace(/<!--/g, "<! --");
}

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

export function formatCleanAppointmentNote(rawNotes: string | null | undefined): string {
  return parseAppointmentNotes(rawNotes)
    .cleanNotes.replace(/\[AETHRIZ Copilot Note[^\]]*\]:?[\s\S]*/i, "")
    .replace(/\|\s*AI Report[\s\S]*/i, "")
    .replace(
      /^(Consultation\s*\|\s*)?(Video consult|In-clinic consult|In-clinic visit)\s*\|?\s*/i,
      ""
    )
    .trim();
}

export function serializeAppointmentNotes(
  cleanNotes: string,
  meta: AppointmentAttendanceMeta
): string {
  const clean = (cleanNotes || "").replace(META_REGEX, "").trim();
  const hasKeys = Object.values(meta).some((v) => v !== undefined && v !== null && v !== "");
  if (!hasKeys) return clean;
  // ">" is escaped so that "-->" typed in a note cannot end the hidden record early.
  const tag = `<!--AETHRIZ_META:${JSON.stringify(meta).replace(/>/g, "\\u003e")}-->`;
  return clean ? `${clean}\n${tag}` : tag;
}

export interface EvaluatedAttendance {
  isMissed: boolean;
  missedBy: MissedByRole;
  fineRequiredInr: number;
  doctorReason: string | null;
  patientReason: string | null;
  rescheduleReason: string | null;
  rescheduleReasonCategory: string | null;
  patientJoined: boolean;
  doctorJoined: boolean;
  waitingStartedAt: string | null;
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
  const s = (input.status || "").toLowerCase();

  if (s === "completed" || s === "cancelled" || s === "in_progress" || s === "temporarily_disconnected") {
    return {
      isMissed: false,
      missedBy: null,
      fineRequiredInr: 0,
      doctorReason: meta.doctorReason || meta.rescheduleReason || null,
      patientReason: meta.patientReason || null,
      rescheduleReason: meta.rescheduleReason || null,
      rescheduleReasonCategory: meta.rescheduleReasonCategory || null,
      patientJoined,
      doctorJoined,
      waitingStartedAt: meta.waitingStartedAt || null,
      minutesPastScheduled: minutesPast,
    };
  }

  const pastGrace = minutesPast >= MISSED_GRACE_MINUTES;
  let missedBy: MissedByRole = meta.missedBy || null;

  if (s === "reschedule_requested") {
    missedBy = "doctor";
  } else if (s === "rescheduled") {
    if (!missedBy) {
      missedBy = doctorJoined && !patientJoined ? "patient" : "doctor";
    }
  } else if (!missedBy && pastGrace && !(patientJoined && doctorJoined)) {
    missedBy = doctorJoined && !patientJoined ? "patient" : "doctor";
  }

  const isMissed =
    s === "reschedule_requested" || s === "rescheduled" || Boolean(missedBy);

  return {
    isMissed,
    missedBy,
    fineRequiredInr: 0,
    doctorReason: meta.rescheduleReason || meta.doctorReason || null,
    patientReason: meta.patientReason || null,
    rescheduleReason: meta.rescheduleReason || null,
    rescheduleReasonCategory: meta.rescheduleReasonCategory || null,
    patientJoined,
    doctorJoined,
    waitingStartedAt: meta.waitingStartedAt || null,
    minutesPastScheduled: minutesPast,
  };
}

/** Saves the doctor's reason for cancelling, keeping the rest of the booking note. */
export function withCancelReason(
  rawNotes: string | null | undefined,
  reason: string,
  cancelledAt: string
): string {
  const { cleanNotes, meta } = parseAppointmentNotes(rawNotes);
  return serializeAppointmentNotes(cleanNotes, { ...meta, cancelReason: reason.trim(), cancelledAt });
}

/** The doctor's cancel reason from the dedicated column or legacy notes metadata, or "" when none was given. */
export function cancelReasonFrom(
  rawNotesOrRow:
    | string
    | null
    | undefined
    | {
        notes?: string | null;
        cancelReason?: string | null;
        cancel_reason?: string | null;
      },
  directCancelReason?: string | null
): string {
  if (typeof directCancelReason === "string" && directCancelReason.trim()) {
    return directCancelReason.trim();
  }
  if (rawNotesOrRow && typeof rawNotesOrRow === "object") {
    const col = rawNotesOrRow.cancelReason ?? rawNotesOrRow.cancel_reason;
    if (typeof col === "string" && col.trim()) return col.trim();
    return (parseAppointmentNotes(rawNotesOrRow.notes).meta.cancelReason || "").trim();
  }
  return (parseAppointmentNotes(rawNotesOrRow).meta.cancelReason || "").trim();
}

/** Saves the doctor's visit notes beside the booking note, which the patient sees. */
export function withVisitNotes(rawNotes: string | null | undefined, visitNotes: string): string {
  const { cleanNotes, meta } = parseAppointmentNotes(rawNotes);
  return serializeAppointmentNotes(cleanNotes, { ...meta, visitNotes: visitNotes.trim() });
}

/** Booking notes as a patient may receive them: everything except the visit notes. */
export function notesForPatient(rawNotes: string | null | undefined): string {
  const { cleanNotes, meta } = parseAppointmentNotes(rawNotes);
  return serializeAppointmentNotes(cleanNotes, { ...meta, visitNotes: undefined });
}

/** The doctor's visit notes for this booking, or "" when none were written. */
export function visitNotesFrom(rawNotes: string | null | undefined): string {
  return (parseAppointmentNotes(rawNotes).meta.visitNotes || "").trim();
}
