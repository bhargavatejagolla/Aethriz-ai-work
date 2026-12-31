import { expect, test } from "@playwright/test";
import { sessionFor } from "./support/fake-supabase.mjs";
import { ACCOUNTS } from "./support/fixtures.mjs";
import { open } from "./support/open.mjs";
import { asPatient, bearer, DB, id, inDays, stored, tokenFor, withVisit } from "./support/visits.mjs";

/** The high-severity bugs from the 30 December 2026 QA audit. */
const DOCTOR = id(100);

test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

test("SEC-03: a patient cannot touch another person's visit", async ({ request }) => {
  const patch = (appointmentId, action) =>
    request.patch("/api/appointments", { headers: asPatient(), data: { appointmentId, action } });
  const other = await patch(id(701), "patient_leave_call");
  expect(other.status()).toBe(403);
  expect(await other.text()).not.toContain("patient_id");
  expect((await patch(id(701), "anything_at_all")).status()).toBe(400);
  await withVisit(request, id(794), { appointment_date: inDays(44, "05:00"), status: "waiting_for_doctor" }, async () => {
    expect((await patch(id(794), "patient_leave_call")).status()).toBe(200);
  });
});

test("SEC-04: a booking note cannot pose as the visit record", async ({ request }) => {
  const now = new Date().toISOString();
  const forged = `Headache <!--AETHRIZ_META:${JSON.stringify({ roomApprovedAt: now, callStartedAt: now, patientJoinedAt: now, doctorJoinedAt: now })}-->`;
  const booked = await request.post("/api/appointments", {
    headers: asPatient(),
    data: { doctorId: DOCTOR, scheduledAt: inDays(20, "04:30"), type: "online", notes: forged },
  });
  expect(booked.status()).toBe(200);
  const { appointment } = await booked.json();
  try {
    expect((await stored(request, appointment.id)).notes).not.toContain("<!--AETHRIZ_META");
    const feedback = await request.patch("/api/appointments", {
      headers: asPatient(),
      data: { appointmentId: appointment.id, action: "submit_feedback", rating: 1, feedback: "Never happened" },
    });
    expect(feedback.status()).toBe(400);
  } finally {
    await request.delete(`${DB}/appointments?id=eq.${appointment.id}`);
  }
});

test.describe("AUTH-01: changing the password or phone needs proof", () => {
  const sync = (request, token, extra) =>
    request.post("/api/auth/sync-credentials", {
      headers: bearer(token),
      data: { userId: ACCOUNTS.patient.id, email: ACCOUNTS.patient.email, role: "patient", name: ACCOUNTS.patient.name, ...extra },
    });

  test("an ordinary signed-in session cannot set a new password", async ({ request }) => {
    const res = await sync(request, tokenFor(ACCOUNTS.patient, "password"), { password: "another-pass-1" });
    expect(res.status()).toBe(403);
  });

  test("an old phone code is not proof", async ({ request }) => {
    const res = await sync(request, tokenFor(ACCOUNTS.patient, "otp", 2 * 3600), { password: "another-pass-1" });
    expect(res.status()).toBe(403);
  });

  test("a short password is refused", async ({ request }) => {
    const res = await sync(request, tokenFor(ACCOUNTS.patient, "otp"), { password: "1" });
    expect(res.status()).toBe(400);
  });

  test("a phone number the account has not verified is refused", async ({ request }) => {
    const res = await sync(request, tokenFor(ACCOUNTS.patient, "otp"), { phone: "+919999999999" });
    expect(res.status()).toBe(403);
  });

  test("sign-up, just after the phone code, still works", async ({ request }) => {
    const res = await sync(request, tokenFor(ACCOUNTS.patient, "otp"), { password: "another-pass-1", phone: "+910000000000" });
    expect(res.status()).toBe(200);
  });

  test("retrying with the current password still works", async ({ request }) => {
    const res = await sync(request, tokenFor(ACCOUNTS.patient, "password"), { password: ACCOUNTS.patient.password });
    expect(res.status()).toBe(200);
  });
});

test("FUN-02: the call stays open when the doctor starts it from the waiting panel", async ({ page }) => {
  const meta = JSON.stringify({ patientJoinedAt: new Date().toISOString() });
  const fields = { appointment_date: new Date().toISOString(), status: "waiting_for_doctor", type: "online", notes: `Waiting now\n<!--AETHRIZ_META:${meta}-->` };
  await withVisit(page.request, id(793), fields, async () => {
    // Only this visit, as for a doctor with no old missed visits keeping the panel on screen.
    await page.route("**/api/doctor/workspace**", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.appointments = json.appointments.filter((a) => a.id === id(793));
      await route.fulfill({ response, json });
    });
    await open(page, "/doctor/appointments", "doctor");
    const joined = page.waitForResponse((r) => r.url().endsWith("/api/appointments") && r.request().method() === "PATCH");
    await page.getByRole("button", { name: "Start Video Call" }).first().click();
    expect((await joined).status()).toBe(200);
    // The list reloads once the join is recorded; the window has to outlive that.
    await page.waitForTimeout(5000);
    expect((await stored(page.request, id(793))).notes).toContain("doctorJoinedAt");
    await expect(page.getByRole("button", { name: "Start Video Call" })).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Video consultation" })).toBeVisible();
  });
});

test.describe("FUN-01: a doctor answers a booking request", () => {
  const request_ = { type: "offline", status: "pending" };
  const toldPatient = async (request, visitId) => {
    const { notifications } = await (await request.get("/api/notifications", { headers: asPatient() })).json();
    return notifications.filter((n) => n.appointmentId === visitId).map((n) => n.type);
  };

  test("Confirm", async ({ page }) => {
    const fields = { ...request_, appointment_date: inDays(41, "05:30"), notes: "Confirm-me request" };
    await withVisit(page.request, id(791), fields, async () => {
      await open(page, "/doctor/appointments", "doctor");
      const card = page.locator("div.group", { hasText: "Confirm-me request" });
      await card.getByRole("button", { name: "Confirm" }).click();
      await expect(card.getByText("Confirmed", { exact: true })).toBeVisible();
      expect((await stored(page.request, id(791))).status).toBe("confirmed");
      expect(await toldPatient(page.request, id(791))).toContain("appointment_confirmed");
    });
  });

  test("Decline, with a reason", async ({ page }) => {
    const fields = { ...request_, appointment_date: inDays(42, "05:30"), notes: "Decline-me request" };
    await withVisit(page.request, id(792), fields, async () => {
      await open(page, "/doctor/appointments", "doctor");
      await page.locator("div.group", { hasText: "Decline-me request" }).getByRole("button", { name: "Decline" }).click();
      const drawer = page.getByRole("dialog", { name: "Appointment details" });
      await drawer.getByLabel("Reason for cancelling (the patient will see this)").fill("Fully booked that morning");
      await drawer.getByRole("button", { name: "Confirm cancel" }).click();
      await expect.poll(async () => (await stored(page.request, id(792))).status).toBe("cancelled");
      expect(await toldPatient(page.request, id(792))).toContain("appointment_cancelled");
    });
  });

  test("a request the patient already withdrew cannot be confirmed", async ({ request }) => {
    const fields = { ...request_, status: "cancelled", appointment_date: inDays(43, "05:30") };
    await withVisit(request, id(795), fields, async () => {
      const res = await request.patch("/api/doctor/workspace", {
        headers: bearer(sessionFor(ACCOUNTS.doctor).access_token),
        data: { appointmentId: id(795), status: "confirmed" },
      });
      expect(res.status()).toBe(409);
      expect((await stored(request, id(795))).status).toBe("cancelled");
    });
  });
});
