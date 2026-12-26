import { expect, test } from "@playwright/test";
import { open } from "./support/open.mjs";

/** What the doctor's appointment panel must not get wrong about a patient, or leave unnamed. */

/** Opens the appointments page with every patient changed to match `patient`. */
async function openWithPatient(page, patient) {
  await page.route("**/api/doctor/workspace**", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    for (const appointment of json.appointments) Object.assign(appointment.patient, patient);
    await route.fulfill({ response, json });
  });
  await open(page, "/doctor/appointments", "doctor");
}

/** How far the text colour is from grey: green, amber and red score high, slate scores low. */
const colourfulness = (locator) =>
  locator.evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.fillStyle = getComputedStyle(el).color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return Math.max(r, g, b) - Math.min(r, g, b);
  });

const details = (page) => page.getByRole("button", { name: "Details" }).first();
const drawer = (page) => page.getByRole("dialog", { name: "Appointment details" });

test("unknown priority is grey in the hover preview, not a safe colour", async ({ page }) => {
  await openWithPatient(page, { severity: "Unknown" });
  await details(page).hover();
  expect(await colourfulness(page.getByText("Unknown", { exact: true }))).toBeLessThan(60);
});

test("unknown priority is grey in the side panel, not a safe colour", async ({ page }) => {
  await openWithPatient(page, { severity: "Unknown" });
  await details(page).click();
  expect(await colourfulness(drawer(page).getByText("Unknown", { exact: true }))).toBeLessThan(60);
});

test("missing allergies read as not recorded, not as none reported", async ({ page }) => {
  await openWithPatient(page, { allergies: "" });
  await details(page).click();
  await drawer(page).getByRole("button", { name: "Records" }).click();
  const records = page.getByRole("dialog", { name: "Medical records" });
  await expect(records.getByText(/^Allergies:/)).toHaveText("Allergies: Not recorded");
});

test("the search box and the notes box have names for screen readers", async ({ page }) => {
  await open(page, "/doctor/appointments", "doctor");
  await expect(page.getByRole("textbox", { name: "Search appointments" })).toBeVisible();
  await details(page).click();
  await expect(drawer(page).getByRole("textbox", { name: "Visit notes" })).toBeVisible();
});
