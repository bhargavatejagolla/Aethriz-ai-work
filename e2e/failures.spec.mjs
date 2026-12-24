import { expect, test } from "@playwright/test";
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
