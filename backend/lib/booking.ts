import { parseAppointmentNotes, parseSlotLabel, serializeAppointmentNotes } from "../../frontend/src/lib/appointmentAttendance";

const MINUTE = 60_000;
export const SLOT_MINUTES = 30;
const IST_OFFSET_MINUTES = 330;

/** Returns why a consultation cannot be booked at this time, or null when it can. Clinic hours are India time. */
export function slotError(scheduledAt: string, now = Date.now(), daysOff: unknown = []): string | null {
  const at = Date.parse(scheduledAt);
  if (Number.isNaN(at)) return "Please select a valid consultation date and time.";
  if (at < now - 5 * MINUTE) return "Cannot book a consultation in the past. Please choose an upcoming slot.";
  if (at > now + 90 * 24 * 60 * MINUTE) return "Consultations can be booked up to 90 days ahead.";
  const minuteOfDay = (Math.floor(at / MINUTE) + IST_OFFSET_MINUTES) % (24 * 60);
  if (minuteOfDay < 6 * 60 || minuteOfDay > 23 * 60 || minuteOfDay % 5 !== 0) {
    return "Please choose a time within clinic hours.";
  }
  const weekday = new Date(at + IST_OFFSET_MINUTES * MINUTE).getUTCDay();
  if (Array.isArray(daysOff) && daysOff.includes(weekday)) {
    return "This clinician does not consult on that day. Please choose another date.";
  }
  return null;
}

/** What the screens offer for a clinician who has not set their own times. */
const STANDARD_SLOTS = [
  "9:00 AM", "9:30 AM", "10:00 AM", "11:30 AM",
  "1:00 PM", "2:30 PM", "3:00 PM", "4:30 PM",
  "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "8:00 PM",
];

/** Returns why a patient cannot pick this time with this clinician, or null when it is one they offer. */
export function offeredSlotError(scheduledAt: string, availability: unknown): string | null {
  const own = (availability as { scheduleSlots?: unknown } | null)?.scheduleSlots;
  const parse = (labels: unknown[]) => labels.map((l) => parseSlotLabel(String(l))).filter((s) => s !== null);
  const custom = Array.isArray(own) ? parse(own) : [];
  const offered = custom.length ? custom : parse(STANDARD_SLOTS);
  const minuteOfDay = (Math.floor(Date.parse(scheduledAt) / MINUTE) + IST_OFFSET_MINUTES) % (24 * 60);
  return offered.some((s) => s.hour * 60 + s.min === minuteOfDay)
    ? null
    : "This clinician does not offer that time. Please choose one of the listed times.";
}

/** A pause by the admin or the clinician, and the clinician's days off, read from the stored availability. */
export function availabilityError(scheduledAt: string, availability: unknown, now = Date.now()): string | null {
  const stored = (availability && typeof availability === "object" ? availability : {}) as {
    isAvailable?: unknown;
    doctorPaused?: unknown;
    daysOff?: unknown;
  };
  if (stored.isAvailable === false || stored.doctorPaused === true) return "This clinician is not taking new bookings at the moment.";
  return slotError(scheduledAt, now, stored.daysOff);
}

const EARLY_FINISH = 5 * MINUTE;

/** Returns why a doctor cannot move a visit to this status, or null when they can. */
export function statusChangeError(
  visit: { status: string; appointment_date: string },
  next: string,
  now = Date.now()
): string | null {
  if (next === visit.status) return null;
  if (visit.status === "cancelled") return "This visit was cancelled. Please ask the patient to book again.";
  if (visit.status === "completed") return "This visit is already completed.";
  if (next === "completed" && Date.parse(visit.appointment_date) > now + EARLY_FINISH) {
    return "This visit has not happened yet, so it cannot be marked completed.";
  }
  return null;
}

export function overlaps(scheduledAt: string, booked: Array<string | null>): boolean {
  const at = Date.parse(scheduledAt);
  return booked.some((other) => other !== null && Math.abs(Date.parse(other) - at) < SLOT_MINUTES * MINUTE);
}

/** New note text from a doctor, with the stored call record and rating carried over. */
export function keepVisitRecord(stored: string | null, incoming: string): string {
  return serializeAppointmentNotes(parseAppointmentNotes(incoming).cleanNotes, parseAppointmentNotes(stored).meta);
}
