import { expect, test } from "@playwright/test";
import { catalog } from "./support/i18n.mjs";
import { open } from "./support/open.mjs";

/** What people see when a load or a save fails, or when they are about to lose work. */
const fail = (page, url) =>
  page.route(url, (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));

for (const path of ["/doctor-portal", "/doctor/patients", "/doctor/appointments"]) {
  test(`a failed workspace load is reported on ${path}`, async ({ page }) => {
    await fail(page, "**/api/doctor/workspace**");
    await open(page, path, "doctor");
    await expect(page.getByRole("alert").filter({ hasText: "could not load" })).toBeVisible();
  });
}

test("doctor settings cannot be saved over a profile that did not load", async ({ page }) => {
  await fail(page, "**/api/doctor/profile**");
  await open(page, "/doctor/profile", "doctor");
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
});

test("patient profile cannot be saved over details that did not load", async ({ page }) => {
  await fail(page, "**/api/patient/data**");
  await open(page, "/profile", "patient");
  await expect(page.locator('form button[type="submit"]')).toBeDisabled();
});

test("unsaved visit notes are not dropped silently, and a failed save is an error", async ({ page }) => {
  await open(page, "/doctor/appointments", "doctor");
  await page.getByRole("button", { name: "Details" }).first().click();
  const drawer = page.getByRole("dialog", { name: "Appointment details" });
  const notes = drawer.locator("textarea");
  await notes.fill("Unsaved observation");

  page.once("dialog", (dialog) => dialog.dismiss());
  await drawer.getByRole("button", { name: "Close details" }).click();
  await expect(notes).toHaveValue("Unsaved observation");

  await page.route("**/api/doctor/workspace**", (route) =>
    route.request().method() === "GET" ? route.fallback() : route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/api/appointments**", (route) =>
    route.request().method() === "GET" ? route.fallback() : route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
  );
  await drawer.getByRole("button", { name: /Save/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Unable|Failed|not/ })).toBeVisible();
});

test("an AI rewrite of an article can be undone", async ({ page }) => {
  await page.route("**/api/ai-chat", (route) => route.fulfill({ json: { reply: "Rewritten by the assistant" } }));
  await open(page, "/doctor/articles", "doctor");
  const body = page.getByPlaceholder(/evidence-backed/);
  await body.fill("My own words about blood pressure.");
  await page.getByRole("button", { name: "Simplify" }).click();
  await expect(body).toHaveValue("Rewritten by the assistant");
  await page.getByRole("button", { name: "Undo AI change" }).click();
  await expect(body).toHaveValue("My own words about blood pressure.");
});

test("only an admin can cancel bookings or suspend accounts", async ({ request }) => {
  const res = await request.patch("/api/admin/manage", { data: { type: "user", id: "x", action: "suspend" } });
  expect(res.status()).toBe(401);
});

test("admin can cancel a booking after confirming", async ({ page }) => {
  const sent = [];
  await page.route("**/api/admin/manage", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true } });
  });
  await open(page, "/admin", "admin");
  await page.getByRole("button", { name: /Bookings & Oversight/ }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancel booking" }).first().click();
  await expect.poll(() => sent[0]?.type).toBe("appointment");
  expect(sent[0].action).toBe("cancel");
});

/** [what went wrong, how the server answers, the message the visitor should read] */
const CONTACT_FAILURES = [
  ["too many messages", { status: 429, code: "RATE_LIMITED" }, "contact.e_limit"],
  ["a rejected email address", { status: 400, code: "EMAIL_INVALID" }, "common.v_email"],
  ["a missing field", { status: 400, code: "FIELDS_MISSING" }, "contact.e_missing"],
  ["a server error", { status: 500 }, "contact.e_send"],
  ["no connection", null, "common.e_network"],
];
for (const code of ["en", "hi"]) {
  for (const [name, answer, key] of CONTACT_FAILURES) {
    test(`contact form explains ${name} in ${code}`, async ({ page }) => {
      await page.context().addInitScript((lang) => localStorage.setItem("aethriz_preferred_language", lang), code);
      await page.route("**/api/contact", (route) =>
        answer
          ? route.fulfill({
              status: answer.status,
              contentType: "application/json",
              body: JSON.stringify({ success: false, code: answer.code, error: "server wording" }),
            })
          : route.abort("internetdisconnected"),
      );
      await open(page, "/contact");
      await expect(page.locator("html")).toHaveAttribute("lang", code);
      await page.locator("#landing-contactsection-full-name").fill("Test Person");
      await page.locator("#landing-contactsection-email-address").fill("test@example.com");
      await page.locator("textarea").fill("Hello");
      await page.locator('form button[type="submit"]').click();
      await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText(catalog(code)[key], { timeout: 5_000 });
      await expect(page.locator("textarea")).toHaveValue("Hello");
    });
  }
}

test("a sent contact message is confirmed to screen readers", async ({ page }) => {
  await page.route("**/api/contact", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true }) }),
  );
  await open(page, "/contact");
  await page.locator("#landing-contactsection-full-name").fill("Test Person");
  await page.locator("#landing-contactsection-email-address").fill("test@example.com");
  await page.locator("textarea").fill("Hello");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole("status").filter({ hasText: catalog("en")["common.message_sent"] })).toBeVisible();
});

test("admin booking notes never show the hidden attendance record", async ({ page }) => {
  await page.route("**/api/admin/data", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.appointments[0].notes = 'Consultation | Video consult <!--AETHRIZ_META:{"rescheduledFrom":"2026-12-06T11:00:00+00:00"}-->';
    await route.fulfill({ response, json });
  });
  await open(page, "/admin", "admin");
  await page.getByRole("button", { name: /Bookings & Oversight/ }).click();
  await expect(page.getByRole("cell", { name: "Consultation | Video consult" }).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText("AETHRIZ_META");
});

test("the dashboard join button stays disabled until 5 minutes before the call", async ({ page }) => {
  await page.request.patch("http://127.0.0.1:54321/rest/v1/appointments?id=eq.00000000-0000-4000-8000-000000000706", {
    data: { appointment_date: new Date(Date.now() + 30 * 60 * 1000).toISOString(), status: "confirmed", type: "online", notes: "Follow-up" },
  });
  await open(page, "/dashboard", "patient");
  const join = page.getByRole("button", { name: /^Opens / }).first();
  await expect(join).toBeDisabled();
});

test("a doctor's cancel reason is saved on the booking", async ({ page }) => {
  await open(page, "/doctor/appointments", "doctor");
  await page.getByText("Test Patient 2").first().click();
  await page.getByRole("button", { name: "Cancel", exact: true }).last().click();
  await page.getByLabel("Reason for cancelling (the patient will see this)").fill("Emergency case, please rebook");
  await page.getByRole("button", { name: "Confirm cancel" }).click();
  await expect(page.getByText(/Marked .* as cancelled/)).toBeVisible();
  const rows = await (await page.request.get("http://127.0.0.1:54321/rest/v1/appointments?select=status,notes")).json();
  expect(rows.some((r) => r.status === "cancelled" && String(r.notes).includes("Emergency case, please rebook"))).toBe(true);
});

test("acknowledging an emergency reading removes it from the doctor dashboard", async ({ page }) => {
  await open(page, "/doctor-portal", "doctor");
  await expect(page.getByRole("button", { name: "Acknowledge" })).toBeVisible();
  await page.getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByText("No alerts right now")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No alerts right now")).toBeVisible();
});
