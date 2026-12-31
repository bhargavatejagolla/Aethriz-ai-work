import { expect, test } from "@playwright/test";
import { ACCOUNTS, ADMIN } from "./support/fixtures.mjs";
import { open } from "./support/open.mjs";
import { as, asPatient, bearer, DB, id, inDays, stored, tokenFor, withVisit } from "./support/visits.mjs";

/** The medium-severity bugs from the 30 December 2026 QA audit. */
const DOCTOR = id(100);
const rows = async (request, query) => (await request.get(`${DB}/${query}`)).json();
const book = (request, data) => request.post("/api/appointments", { headers: asPatient(), data: { type: "offline", ...data } });
const dropBooking = async (request, res) => {
  const { appointment } = await res.json().catch(() => ({}));
  if (appointment?.id) await request.delete(`${DB}/appointments?id=eq.${appointment.id}`);
};

test("SEC-06: a patient account cannot make itself a doctor", async ({ request }) => {
  try {
    const res = await request.patch("/api/doctor/profile", { headers: asPatient(), data: { name: "Not A Doctor", registrationNo: "X-1" } });
    expect(res.status()).toBe(403);
    expect(await rows(request, `doctor_profiles?user_id=eq.${ACCOUNTS.patient.id}`)).toHaveLength(0);
  } finally {
    await request.delete(`${DB}/doctor_profiles?user_id=eq.${ACCOUNTS.patient.id}`);
  }
});

test.describe("SEC-07: the account check gives little away", () => {
  const check = (request, data) =>
    request.post("/api/auth/check-email", { headers: { "x-forwarded-for": "203.0.113.7" }, data });

  test("the administrator's address looks like any other", async ({ request }) => {
    const admin = await (await check(request, { email: ADMIN.email })).json();
    const patient = await (await check(request, { email: ACCOUNTS.patient.email })).json();
    expect(admin).toEqual(patient);
  });

  test("a stranger's check deletes nothing; sign-up clears the leftover", async ({ request }) => {
    const leftover = { id: id(690), email: ACCOUNTS.patient.email, role: "user", status: "active" };
    const orphan = { id: id(691), email: "left.behind@example.test", role: "user", status: "active" };
    await request.post(`${DB}/users`, { data: [leftover, orphan] });
    try {
      expect(await (await check(request, { email: orphan.email })).json()).toEqual({ exists: false });
      expect(await rows(request, `users?id=eq.${orphan.id}`)).toHaveLength(1);
      const res = await request.post("/api/auth/sync-credentials", {
        headers: asPatient(),
        data: { userId: ACCOUNTS.patient.id, email: ACCOUNTS.patient.email, role: "patient" },
      });
      expect(res.status()).toBe(200);
      expect(await rows(request, `users?id=eq.${leftover.id}`)).toHaveLength(0);
    } finally {
      await request.delete(`${DB}/users?id=in.(${leftover.id},${orphan.id})`);
    }
  });

  test("a wrong sign-in does not say whether the address is registered", async ({ page }) => {
    await open(page, "/login");
    await page.getByLabel("Email address").fill("nobody.here@example.test");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password-1");
    await page.getByRole("button", { name: /^Sign in/ }).click();
    await expect(page.getByText("Incorrect email or password. Please try again.")).toBeVisible();
  });
});

test("SEC-08: a story photo must be uploaded, not linked from elsewhere", async ({ request }) => {
  const send = (coverImage) =>
    request.post("/api/articles", {
      headers: { "x-forwarded-for": "203.0.113.8" },
      data: { title: "Walking every morning", content: "Twenty minutes a day made a real difference to me.", coverImage },
    });
  expect((await send("https://tracker.example/pixel.png")).status()).toBe(400);
  const uploaded = await send("data:image/png;base64,iVBORw0KGgo=");
  try {
    expect(uploaded.status()).toBe(200);
  } finally {
    const { article } = await uploaded.json().catch(() => ({}));
    if (article?.id) await request.delete(`${DB}/articles?id=eq.${article.id}`);
  }
});

test.describe("SEC-09: saved details are checked", () => {
  const save = (request, data) => request.patch("/api/patient/data", { headers: asPatient(), data });

  for (const [what, data] of [
    ["a 10,000-character name", { name: "a".repeat(10_000) }],
    ["a phone number made of letters", { phone: "abcdefg" }],
    ["a script link as the photo", { profileImage: "javascript:alert(1)" }],
    ["a huge medical history", { medicalHistory: "a".repeat(20_000) }],
  ]) {
    test(`refuses ${what}`, async ({ request }) => {
      expect((await save(request, data)).status()).toBe(400);
    });
  }

  test("accepts ordinary details", async ({ request }) => {
    expect((await save(request, { phone: "+91 90000 00000", address: "12 Test Road" })).status()).toBe(200);
  });

  test("refuses a 20,000-character visit note", async ({ request }) => {
    await withVisit(request, id(780), { appointment_date: inDays(46, "05:30") }, async () => {
      const res = await request.patch("/api/doctor/workspace", {
        headers: as(ACCOUNTS.doctor),
        data: { appointmentId: id(780), notes: "a".repeat(20_000) },
      });
      expect(res.status()).toBe(400);
    });
  });
});

test.describe("AUTH-02: one password rule", () => {
  test("the server refuses eight plain letters", async ({ request }) => {
    const res = await request.post("/api/auth/sync-credentials", {
      headers: bearer(tokenFor(ACCOUNTS.patient, "otp")),
      data: { userId: ACCOUNTS.patient.id, email: ACCOUNTS.patient.email, role: "patient", password: "aaaaaaaa" },
    });
    expect(res.status()).toBe(400);
  });

  test("so does the sign-up screen", async ({ page }) => {
    let checked = 0;
    await page.route("**/api/auth/check-email", (route) => {
      checked++;
      return route.fulfill({ json: { exists: false } });
    });
    await open(page, "/register");
    await page.locator("#register-full-name").fill("Test Person");
    await page.locator("#register-email-address").fill("new.person@example.test");
    await page.getByPlaceholder("98765 43210").fill("9000000000");
    await page.locator("#register-password").fill("aaaaaaaa");
    await page.locator("#register-password").press("Enter");
    await page.waitForTimeout(1500);
    expect(checked).toBe(0);
    await expect(page.locator("#register-password")).toBeVisible();
  });
});

test("FUN-04: cancelling asks first", async ({ page }) => {
  const fields = { appointment_date: new Date().toISOString(), status: "confirmed", type: "offline", notes: "Ask-first visit" };
  await withVisit(page.request, id(781), fields, async () => {
    await page.route("**/api/appointments**", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      json.appointments = json.appointments.filter((a) => a.id === id(781));
      await route.fulfill({ response, json });
    });
    await open(page, "/dashboard", "patient");
    const asked = [];
    let answer = false;
    page.on("dialog", (dialog) => {
      asked.push(dialog.message());
      return answer ? dialog.accept() : dialog.dismiss();
    });
    const cancel = page.getByRole("button", { name: "Cancel", exact: true }).first();
    await cancel.click();
    await page.waitForTimeout(1000);
    expect(asked[0]).toContain("Cancel your consultation with");
    expect((await stored(page.request, id(781))).status).toBe("confirmed");
    answer = true;
    await cancel.click();
    await expect.poll(async () => (await stored(page.request, id(781))).status).toBe("cancelled");
    // The banner reloads after a cancel; let that request go when the page closes.
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
});

test.describe("FUN-05: the server checks the time and the doctor", () => {
  test("a time the doctor does not offer is refused", async ({ request }) => {
    const res = await book(request, { doctorId: DOCTOR, scheduledAt: inDays(47, "17:05") });
    await dropBooking(request, res);
    expect(res.status()).toBe(409);
  });

  test("a name pattern does not pick a doctor", async ({ request }) => {
    const res = await book(request, { doctorName: "%", scheduledAt: inDays(48, "04:30") });
    await dropBooking(request, res);
    expect(res.status()).toBe(404);
  });
});

test("FUN-06: a pending booking moved by the patient stays pending", async ({ request }) => {
  await withVisit(request, id(782), { appointment_date: inDays(49, "04:30"), status: "pending" }, async () => {
    const res = await request.patch("/api/appointments", {
      headers: asPatient(),
      data: { appointmentId: id(782), action: "reschedule", newScheduledAt: inDays(50, "04:30") },
    });
    expect(res.status()).toBe(200);
    expect((await stored(request, id(782))).status).toBe("pending");
  });
});

test.describe("FUN-07: impossible status changes are refused", () => {
  const change = (request, visitId, status) =>
    request.patch("/api/doctor/workspace", { headers: as(ACCOUNTS.doctor), data: { appointmentId: visitId, status } });

  for (const [what, from, days, to] of [
    ["completing a visit days ahead", "confirmed", 3, "completed"],
    ["reopening a cancelled visit", "cancelled", -3, "completed"],
    ["cancelling a completed visit", "completed", -3, "cancelled"],
  ]) {
    test(`refuses ${what}`, async ({ request }) => {
      const visitId = id(783 + ["confirmed", "cancelled", "completed"].indexOf(from));
      await withVisit(request, visitId, { appointment_date: inDays(days, "05:30"), status: from }, async () => {
        expect((await change(request, visitId, to)).status()).toBe(409);
        expect((await stored(request, visitId)).status).toBe(from);
      });
    });
  }

  test("still allows completing a visit that has happened", async ({ request }) => {
    await withVisit(request, id(786), { appointment_date: inDays(-2, "05:30"), status: "confirmed" }, async () => {
      expect((await change(request, id(786), "completed")).status()).toBe(200);
    });
  });

  test("does not offer to complete a future visit", async ({ page }) => {
    const fields = { appointment_date: inDays(3, "06:30"), status: "confirmed", type: "offline", notes: "Too-early visit" };
    await withVisit(page.request, id(787), fields, async () => {
      await open(page, "/doctor/appointments", "doctor");
      await page.locator("div.group", { hasText: "Too-early visit" }).getByRole("button", { name: "Details" }).click();
      const drawer = page.getByRole("dialog", { name: "Appointment details" });
      await expect(drawer.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
      await expect(drawer.getByRole("button", { name: "Mark Completed" })).toHaveCount(0);
    });
  });
});

test.describe("FUN-08: a doctor can pause new bookings", () => {
  const SPARE = id(104);
  const listed = async (request) =>
    (await (await request.get("/api/doctors")).json()).doctors.find((d) => d.id === SPARE).isAvailable;

  test("pausing stops bookings and resuming restores them", async ({ request }) => {
    const set = (acceptingBookings) =>
      request.patch("/api/doctor/profile", { headers: as(ACCOUNTS.spareDoctor), data: { acceptingBookings } });
    try {
      expect((await set(false)).status()).toBe(200);
      expect(await listed(request)).toBe(false);
      const res = await book(request, { doctorId: SPARE, scheduledAt: inDays(51, "04:30") });
      await dropBooking(request, res);
      expect(res.status()).toBe(409);
    } finally {
      await set(true);
    }
    expect(await listed(request)).toBe(true);
  });

  test("the top bar has the switch", async ({ page }) => {
    let sent;
    // Answered here so the shared doctor is never really paused.
    await page.route("**/api/doctor/profile", (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      sent = route.request().postDataJSON();
      return route.fulfill({ json: { success: true, doctor: {} } });
    });
    await open(page, "/doctor-portal", "doctor");
    const toggle = page.getByRole("switch", { name: "Accepting new bookings" });
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    expect(sent.acceptingBookings).toBe(false);
  });
});

test("FUN-09: bookmarks and likes survive a refresh", async ({ page }) => {
  const story = {
    id: id(695),
    doctor_id: null,
    title: "A member story about daily walks",
    content: "Twenty minutes a day made a real difference to me over three months.",
    category: "Fitness",
    status: "published",
    cover_image: null,
    created_at: new Date().toISOString(),
  };
  await page.request.post(`${DB}/articles`, { data: story });
  try {
    await open(page, "/stories", "patient");
    const bookmark = page.getByTitle("Bookmark article").first();
    const like = page.locator("button", { has: page.locator('svg path[d^="M19 14c1.49"]') }).first();
    await bookmark.click();
    await like.click();
    await expect(like).toHaveText("1");
    await page.reload({ waitUntil: "networkidle" });
    await expect(bookmark).toHaveClass(/bg-red-50/);
    await expect(like).toHaveText("1");
  } finally {
    await page.request.delete(`${DB}/articles?id=eq.${story.id}`);
  }
});

test("FUN-10: a failed credit check does not ask a signed-in patient to sign in", async ({ page }) => {
  await open(page, "/subscription", "patient");
  await expect(page.getByText("Could not load your credits.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to Subscribe" })).toHaveCount(0);
});
