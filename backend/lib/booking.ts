import { parseAppointmentNotes, serializeAppointmentNotes } from "../../frontend/src/lib/appointmentAttendance";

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

/** Admin pause and the clinician's days off, read from the stored availability. */
export function availabilityError(scheduledAt: string, availability: unknown, now = Date.now()): string | null {
  const stored = (availability && typeof availability === "object" ? availability : {}) as {
    isAvailable?: unknown;
    daysOff?: unknown;
  };
  if (stored.isAvailable === false) return "This clinician is not taking new bookings at the moment.";
  return slotError(scheduledAt, now, stored.daysOff);
}

export function overlaps(scheduledAt: string, booked: Array<string | null>): boolean {
  const at = Date.parse(scheduledAt);
  return booked.some((other) => other !== null && Math.abs(Date.parse(other) - at) < SLOT_MINUTES * MINUTE);
}

/** New note text from a doctor, with the stored call record and rating carried over. */
export function keepVisitRecord(stored: string | null, incoming: string): string {
  return serializeAppointmentNotes(parseAppointmentNotes(incoming).cleanNotes, parseAppointmentNotes(stored).meta);
}
