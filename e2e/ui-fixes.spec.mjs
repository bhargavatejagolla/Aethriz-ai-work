import { expect, test } from "@playwright/test";
import { open } from "./support/open.mjs";

/** The UI bugs from the 30 December 2026 QA audit. */
const DOCTOR_PROFILE = "/doctor/profile?id=00000000-0000-4000-8000-000000000101";

/** Lets the real response through, with `change` applied to its JSON. */
const rewrite = (page, url, change) =>
  page.route(url, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    change(json);
    await route.fulfill({ response, json });
  });

test("UI-01: the public doctor profile has no stray placeholder text", async ({ page }) => {
  await open(page, DOCTOR_PROFILE, "patient");
  await expect(page.getByText("Qualification", { exact: true })).toBeVisible();
  expect(await page.locator("body").innerText()).not.toContain("$1");
});

test("UI-02: the experience badge shows the range the doctor chose", async ({ page }) => {
  await rewrite(page, "**/api/doctor/profile**", (json) => {
    if (!json.doctor) return;
    json.doctor.experience = 10;
    json.doctor.experienceLabel = "8-12 years";
  });
  await open(page, DOCTOR_PROFILE, "patient");
  await expect(page.getByText("8-12 years experience")).toBeVisible();
  await expect(page.getByText("10+ years experience")).toHaveCount(0);
});

test("UI-03: the Triage Flags card describes the flags", async ({ page }) => {
  await open(page, "/doctor-portal", "doctor");
  await expect(page.getByText("Patients with urgent vitals")).toBeVisible();
  await expect(page.getByText(/\d+ published articles/)).toHaveCount(0);
});

test("UI-04: the patient directory names the language instead of its code", async ({ page }) => {
  await rewrite(page, "**/api/doctor/workspace**", (json) => {
    for (const patient of [...(json.consultPatients || []), ...(json.allPatients || [])]) patient.preferredLanguage = "en";
  });
  await open(page, "/doctor/patients", "doctor");
  await expect(page.getByText(/· English/).first()).toBeVisible();
  await expect(page.getByText(/· en\b/)).toHaveCount(0);
});

test("UI-05: each upcoming booking banner shows its date and time", async ({ page }) => {
  await open(page, "/dashboard", "patient");
  const banner = page.getByText(/^Upcoming Bookings — /).first().locator("..");
  await expect(banner).toContainText(/\d{1,2} \w{3,4}.*\d{1,2}:\d{2}/);
});

for (const path of ["/contact", "/join-team"]) {
  for (const width of [768, 1024, 1366, 1920]) {
    test(`UI-06: ${path} menu buttons stay on one line at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 768 });
      await open(page, path);
      const nav = page.locator("nav").first();
      for (const name of ["Free AI Scan", "Log In"]) {
        const box = await nav.getByRole("link", { name }).boundingBox();
        expect.soft(box.height, `${name} height`).toBeLessThan(36);
      }
      expect.soft(await nav.evaluate((el) => el.scrollWidth - el.clientWidth), "menu overflow").toBeLessThanOrEqual(0);
      if (width >= 1024) {
        const space = await nav.evaluate((el) => {
          const [logo, links] = [...el.children].map((child) => child.getBoundingClientRect());
          const logoEnd = Math.max(...[...el.children[0].querySelectorAll("*")].map((part) => part.getBoundingClientRect().right));
          return links.left - Math.max(logo.left, logoEnd);
        });
        expect.soft(space, "space after the logo").toBeGreaterThanOrEqual(8);
      }
    });
  }
}

for (const path of ["/register", "/register/doctor", "/contact"]) {
  test(`UI-07: ${path} has one main heading`, async ({ page }) => {
    await open(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });
}

test("UI-08: a story card holds its buttons without being one, and opens from the keyboard", async ({ page }) => {
  await open(page, "/stories", "patient");
  const title = page.locator("article h4 button").first();
  await expect(title).toBeVisible();
  await expect(page.locator('article[role="button"]')).toHaveCount(0);
  await title.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
});
