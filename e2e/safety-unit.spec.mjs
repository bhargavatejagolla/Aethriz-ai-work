import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { updateWithRetry } from "../backend/lib/updateWithRetry.ts";
import { findConcept } from "../frontend/src/components/anatomy/findConcept.ts";
import { expect, test } from "@playwright/test";
import { keepVisitRecord, overlaps, slotError } from "../backend/lib/booking.ts";
import { cancelReasonFrom, getJoinWindowState, parseAppointmentNotes, serializeAppointmentNotes, notesForPatient, visitNotesFrom, withCancelReason, withVisitNotes } from "../frontend/src/lib/appointmentAttendance.ts";
import { emergencyTriagePatient, triageAckKey } from "../frontend/src/lib/triageAlerts.ts";
import { clientIp, guestLimited, rateLimited } from "../backend/lib/rateLimit.ts";
import { isGenuineHook } from "../backend/lib/hookSignature.ts";
import { concernsFor, matchesFilter, specialtyArea } from "../frontend/src/lib/specialtyArea.ts";
import {
  ageGroupFor,
  isEmergencyMessage,
  parseBp,
  urgentWarnings,
  validateReadings,
  vitalsSeverity,
} from "../backend/lib/safety.ts";

/** Patient safety rules. Run: npx playwright test -c playwright.unit.config.mjs */

test("emergency messages are recognised", () => {
  for (const text of [
    "crushing chest pain, cannot breathe",
    "I can't breathe",
    "my father's face is drooping and his speech is slurred",
    "I want to kill myself",
    "bleeding heavily and it will not stop",
    "she is unconscious",
    "सीने में दर्द हो रहा है",
  ]) {
    expect(isEmergencyMessage(text), text).toBe(true);
  }
  for (const text of ["How can I sleep better?", "what should I eat for breakfast", "explain my blood pressure"]) {
    expect(isEmergencyMessage(text), text).toBe(false);
  }
});

test("chest and heart pain is recognised in every website language", () => {
  for (const text of [
    "ଛାତିରେ ଯନ୍ତ୍ରଣା ହେଉଛି",
    "ମୋ ଛାତି ବ୍ୟଥା କରୁଛି",
    "ହୃଦୟରେ କଷ୍ଟ",
    "ನನಗೆ ಎದೆ ನೋವು",
    "ಎದೆಯಲ್ಲಿ ನೋವು ಇದೆ",
    "ಹೃದಯ ನೋಯುತ್ತಿದೆ",
    "എനിക്ക് നെഞ്ചുവേദന",
    "നെഞ്ചിൽ വേദന ഉണ്ട്",
    "ഹൃദയത്തിൽ വേദന",
    "ਮੇਰੀ ਛਾਤੀ ਵਿੱਚ ਦਰਦ ਹੈ",
    "ਦਿਲ 'ਚ ਪੀੜ",
    "বুকুত বিষ হৈছে",
    "বুকুৰ বিষ",
  ]) {
    expect(isEmergencyMessage(text), text).toBe(true);
  }
  for (const text of ["ମୁଣ୍ଡ ବ୍ୟଥା", "ತಲೆ ನೋವು", "തലവേദന", "ਸਿਰ ਦਰਦ", "মূৰৰ বিষ"]) {
    expect(isEmergencyMessage(text), text).toBe(false);
  }
});

test("blood pressure text is read only when it is possible", () => {
  expect(parseBp("120/80")).toEqual({ sys: 120, dia: 80 });
  expect(parseBp(" 210 / 130 mmHg")).toEqual({ sys: 210, dia: 130 });
  for (const bad of ["banana", "", null, "80/120", "900/80", "120"]) expect(parseBp(bad), String(bad)).toBeNull();
});

test("doctor severity never calls dangerous or missing readings optimal", () => {
  expect(vitalsSeverity({ bp: "70/40" })).toBe("Attention");
  expect(vitalsSeverity({ bp: "120/80", bloodSugar: 480 })).toBe("Attention");
  expect(vitalsSeverity({ bloodSugar: 45 })).toBe("Attention");
  expect(vitalsSeverity({})).toBe("Unknown");
  expect(vitalsSeverity({ bp: "banana" })).toBe("Unknown");
  expect(vitalsSeverity({ bp: "132/84" })).toBe("Watch");
  expect(vitalsSeverity({ bp: "118/76" })).toBe("Optimal");
});

test("dangerous readings get an urgent warning", () => {
  expect(urgentWarnings({ sys: 210, dia: 130 }).join(" ")).toContain("112");
  expect(urgentWarnings({ sugar: 45 }).join(" ")).toContain("fast-acting sugar");
  expect(urgentWarnings({ sugar: 480 }).join(" ")).toContain("doctor today");
  expect(urgentWarnings({ sys: 70, dia: 40 }).length).toBe(1);
  expect(urgentWarnings({ sys: 118, dia: 76, sugar: 95 })).toEqual([]);
});

test("impossible values are rejected and blanks are left alone", () => {
  expect(validateReadings({ height: -5 })).toContain("height");
  expect(validateReadings({ bp: "banana" })).toContain("blood pressure");
  expect(validateReadings({ weight: "abc" })).toContain("weight");
  expect(validateReadings({ age: 200 })).toContain("age");
  expect(validateReadings({ height: 170, weight: 70, bp: "120/80", age: 34, sleepHours: 7 })).toBeNull();
  expect(validateReadings({ height: null, weight: "", bp: "", age: undefined })).toBeNull();
});

test("sign-up age ranges map to the right group", () => {
  expect(ageGroupFor("18-27 years")).toBe("young");
  expect(ageGroupFor("28-40 years")).toBe("young");
  expect(ageGroupFor("41-55 years")).toBe("adult");
  expect(ageGroupFor("56+ years")).toBe("senior");
});

test("rate limit blocks after the limit and frees up after the window", () => {
  for (let i = 0; i < 3; i++) expect(rateLimited("k", 3, 1000, 0)).toBe(false);
  expect(rateLimited("k", 3, 1000, 10)).toBe(true);
  expect(rateLimited("other", 3, 1000, 10)).toBe(false);
  expect(rateLimited("k", 3, 1000, 2000)).toBe(false);
});

test("SMS hook accepts only a genuine, recent signature", () => {
  const key = Buffer.from("test-hook-key");
  const secret = `v1,whsec_${key.toString("base64")}`;
  const body = '{"sms":{"otp":"111111"}}';
  const now = 1_700_000_000;
  const sign = (text) => `v1,${createHmac("sha256", key).update(`msg_1.${now}.${text}`).digest("base64")}`;
  const headers = (signature) => new Headers({ "webhook-id": "msg_1", "webhook-timestamp": String(now), "webhook-signature": signature });
  expect(isGenuineHook(headers(sign(body)), body, secret, now)).toBe(true);
  expect(isGenuineHook(headers("v1,anything"), body, secret, now)).toBe(false);
  expect(isGenuineHook(headers(sign("changed")), body, secret, now)).toBe(false);
  expect(isGenuineHook(headers(sign(body)), body, secret, now + 3600)).toBe(false);
  expect(isGenuineHook(new Headers(), body, secret, now)).toBe(false);
});

test("only future clinic-hour slots can be booked", () => {
  const now = Date.parse("2026-12-24T06:00:00Z");
  expect(slotError("2026-12-25T04:30:00.000Z", now)).toBeNull(); // 10:00 AM India
  expect(slotError("2026-12-24T21:47:00.000Z", now)).toContain("clinic hours"); // 3:17 AM India
  expect(slotError("2001-01-01T04:30:00.000Z", now)).toContain("past");
  expect(slotError("2027-12-25T04:30:00.000Z", now)).toContain("90 days");
  expect(slotError("banana", now)).toContain("valid");
});

test("visits closer than 30 minutes overlap", () => {
  const booked = ["2026-12-25T04:30:00.000Z"];
  expect(overlaps("2026-12-25T04:40:00.000Z", booked)).toBe(true);
  expect(overlaps("2026-12-25T04:30:00+00:00", booked)).toBe(true);
  expect(overlaps("2026-12-25T05:00:00.000Z", booked)).toBe(false);
});

test("saving visit notes keeps the rating and call record", () => {
  const stored = serializeAppointmentNotes("old note", { patientRating: 5, callStartedAt: "2026-12-01T00:00:00Z" });
  const saved = parseAppointmentNotes(keepVisitRecord(stored, "new note"));
  expect(saved.cleanNotes).toBe("new note");
  expect(saved.meta.patientRating).toBe(5);
  expect(saved.meta.callStartedAt).toBe("2026-12-01T00:00:00Z");
});

test("a doctor's day off cannot be booked, judged by the India calendar day", () => {
  const now = Date.parse("2026-12-24T00:00:00Z");
  // 2026-12-27 is a Sunday in India (day 0); 00:45 UTC that day is 06:15 IST.
  expect(slotError("2026-12-27T00:45:00Z", now, [0])).toMatch(/does not consult/);
  expect(slotError("2026-12-28T04:30:00Z", now, [0])).toBeNull();
});

const atlas = (file) => JSON.parse(readFileSync(new URL(`../frontend/public/models/${file}`, import.meta.url), "utf8"));
const names = (atlasData, found) => {
  const ids = new Set(found.elements);
  return atlasData.parts.filter((part) => ids.has(part.id)).map((part) => part.name.toLowerCase());
};

test("body explorer picks the right structures on both models", () => {
  for (const file of ["atlas.json", "female-atlas.json"]) {
    const model = atlas(file);
    const shoulder = findConcept(model.concepts, ["intrinsic muscle of shoulder", "right deltoid", "right supraspinatus"]);
    expect(shoulder?.elements.length, `${file} shoulder`).toBeGreaterThan(0);
    const vessels = findConcept(model.concepts, ["systemic artery", "aorta"]);
    expect(vessels?.elements.length, `${file} vessels`).toBeGreaterThanOrEqual(5);
    expect(names(model, vessels).join(" "), `${file} vessels`).not.toContain("umbilical");
    const heart = findConcept(model.concepts, ["heart"]);
    expect(heart?.name.toLowerCase(), `${file} heart`).toBe("heart");
  }
});

test("two sides writing the video signal at once both survive", async () => {
  let row = { value: [], version: "v0" };
  let writes = 0;
  const read = async () => structuredClone(row);
  const write = async (value, expected) => {
    // Someone else saves between our first read and write.
    if (writes++ === 0) row = { value: ["doctor"], version: "v1" };
    if (row.version !== expected) return false;
    row = { value, version: `v${writes + 1}` };
    return true;
  };
  await updateWithRetry(read, (value) => [...value, "patient"], write);
  expect(row.value).toEqual(["doctor", "patient"]);
});

test("heart and chest pain is an emergency however it is worded", () => {
  for (const text of [
    "i am getting some pain in heart",
    "pain in my chest",
    "my chest hurts",
    "chest is paining since morning",
    "heart pain",
    "pressure on the chest",
    "छाती में दर्द",
    "दिल में दर्द है",
    "বুকে ব্যথা করছে",
    "छातीत दुखत आहे",
    "ఛాతీలో నొప్పి",
    "గుండె నొప్పి",
    "நெஞ்சு வலி",
    "છાતીમાં દુખાવો",
  ]) {
    expect(isEmergencyMessage(text), text).toBe(true);
  }
  for (const text of ["heartburn after spicy food", "how do I keep my heart healthy", "my heart rate is 72", "a chest workout plan"]) {
    expect(isEmergencyMessage(text), text).toBe(false);
  }
});

test("a reported emergency symptom gets an urgent warning even with normal readings", () => {
  expect(urgentWarnings({ sys: 118, dia: 76, symptoms: "pain in heart" }).join(" ")).toContain("112");
  expect(urgentWarnings({ symptoms: "mild headache after work" })).toEqual([]);
});

test("a doctor's long specialty is filed under its short filter name", () => {
  expect(specialtyArea("Cardiology & Cardiovascular Medicine")).toBe("Cardiology");
  expect(specialtyArea("Endocrinology & Metabolic Health")).toBe("Endocrinology");
  expect(specialtyArea("Neurology & Cognitive Health")).toBe("Neurology");
  expect(specialtyArea("Cardiology")).toBe("Cardiology");
  expect(specialtyArea("Ear, Nose & Throat")).toBe("Ear, Nose & Throat");
});

test("a health concern shows the doctors who treat it", () => {
  expect(matchesFilter("Cardiology & Cardiovascular Medicine", "Blood pressure")).toBe(true);
  expect(matchesFilter("Endocrinology & Metabolic Health", "Diabetes")).toBe(true);
  expect(matchesFilter("Pulmonology & Respiratory Care", "Cough")).toBe(true);
  expect(matchesFilter("Neurology & Cognitive Health", "Headache")).toBe(true);
  expect(matchesFilter("Neurology & Cognitive Health", "Diabetes")).toBe(false);
  // Specialty names and "All" still work as filters.
  expect(matchesFilter("Cardiology & Cardiovascular Medicine", "Cardiology")).toBe(true);
  expect(matchesFilter("Neurology & Cognitive Health", "All")).toBe(true);
});

test("only concerns with a matching doctor are offered", () => {
  expect(concernsFor(["Cardiology & Cardiovascular Medicine"])).toEqual(["Heart", "Blood pressure"]);
  expect(concernsFor([])).toEqual([]);
});

test("the join check refuses completed and cancelled bookings even inside the join window", () => {
  const now = Date.parse("2026-12-27T10:00:00+05:30");
  const scheduled = new Date(now + 2 * 60 * 1000).toISOString();
  expect(getJoinWindowState(scheduled, now, "completed").canJoin).toBe(false);
  expect(getJoinWindowState(scheduled, now, "cancelled").canJoin).toBe(false);
  expect(getJoinWindowState(scheduled, now, "confirmed").canJoin).toBe(true);
});

test("the doctor's cancel note is saved with the booking and read back for the patient", () => {
  const stored = serializeAppointmentNotes("Consultation | Video consult", { patientJoinedAt: "2026-12-27T04:00:00Z" });
  const saved = withCancelReason(stored, "Equipment fault, please rebook", "2026-12-27T03:00:00Z");
  expect(cancelReasonFrom(saved)).toBe("Equipment fault, please rebook");
  expect(cancelReasonFrom(saved, "Column reason takes priority")).toBe("Column reason takes priority");
  expect(cancelReasonFrom({ notes: saved, cancel_reason: "Dedicated DB column" })).toBe("Dedicated DB column");
  expect(cancelReasonFrom({ notes: saved, cancel_reason: "   " })).toBe("Equipment fault, please rebook");
  expect(parseAppointmentNotes(saved).cleanNotes).toBe("Consultation | Video consult");
  expect(parseAppointmentNotes(saved).meta.patientJoinedAt).toBe("2026-12-27T04:00:00Z");
  expect(cancelReasonFrom(null)).toBe("");
});

test("the triage card shows only emergency patients and stays hidden once acknowledged", () => {
  const patient = (id, severity, bp) => ({ id, name: id, code: id, severity, bp });
  const patients = [patient("ok1", "Optimal", "120/80"), patient("watch1", "Watch", "150/95"), patient("er1", "Attention", "190/120")];
  expect(emergencyTriagePatient(patients, new Set())?.id).toBe("er1");
  expect(emergencyTriagePatient([patient("ok1", "Optimal", "120/80")], new Set())).toBeNull();
  expect(emergencyTriagePatient(patients, new Set([triageAckKey(patients[2])]))).toBeNull();
  // A new emergency reading brings the card back even after an earlier acknowledgement.
  expect(emergencyTriagePatient([patient("er1", "Attention", "200/130")], new Set([triageAckKey(patients[2])]))?.id).toBe("er1");
});

test("doctor visit notes are stored apart from the booking note the patient sees", () => {
  const booking = serializeAppointmentNotes("Consultation | Video consult", { patientJoinedAt: "2026-12-27T04:00:00Z" });
  const saved = withVisitNotes(booking, "Advise rest and fluids");
  expect(parseAppointmentNotes(saved).cleanNotes).toBe("Consultation | Video consult");
  expect(visitNotesFrom(saved)).toBe("Advise rest and fluids");
  expect(parseAppointmentNotes(saved).meta.patientJoinedAt).toBe("2026-12-27T04:00:00Z");
  expect(visitNotesFrom(null)).toBe("");
});

test("notes sent to a patient leave out the doctor's visit notes and keep the rest", () => {
  const stored = withCancelReason(withVisitNotes("Follow-up", "Suspected angina"), "Please rebook", "2026-12-27T03:00:00Z");
  const sent = notesForPatient(stored);
  expect(sent).not.toContain("angina");
  expect(parseAppointmentNotes(sent).cleanNotes).toBe("Follow-up");
  expect(cancelReasonFrom(sent)).toBe("Please rebook");
  expect(notesForPatient(null)).toBe("");
});

test("an arrow typed in a note does not break the saved visit record", () => {
  const saved = withVisitNotes(serializeAppointmentNotes("Follow-up", { patientJoinedAt: "2026-12-27T04:00:00Z" }), "BP 140 --> 120");
  expect(visitNotesFrom(saved)).toBe("BP 140 --> 120");
  expect(parseAppointmentNotes(saved).cleanNotes).toBe("Follow-up");
  expect(parseAppointmentNotes(saved).meta.patientJoinedAt).toBe("2026-12-27T04:00:00Z");
});

test("the caller's address comes from the proxy, not from what the caller typed", () => {
  const ip = (headers) => clientIp({ headers: new Headers(headers) });
  expect(ip({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" })).toBe("203.0.113.9");
  expect(ip({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "203.0.113.9" })).toBe("203.0.113.9");
  expect(ip({ "x-real-ip": "1.1.1.1", "x-vercel-forwarded-for": "203.0.113.9" })).toBe("203.0.113.9");
  expect(ip({})).toBe("unknown");
});

test("guests share an overall limit that new addresses cannot get round", () => {
  const caller = (n) => ({ headers: new Headers({ "x-real-ip": `192.0.2.${n}` }) });
  const results = [1, 2, 3, 4].map((n) => guestLimited("unit-overall", caller(n), 2, 3, 60_000));
  expect(results).toEqual([false, false, false, true]);
  const one = [1, 2, 3].map(() => guestLimited("unit-each", caller(9), 2, 100, 60_000));
  expect(one).toEqual([false, false, true]);
});
