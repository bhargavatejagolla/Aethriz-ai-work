import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./support/fixtures.mjs";
import { open } from "./support/open.mjs";

/** A dialog must fit the width, keep focus inside, lock the page, close on Escape and restore focus. */
async function expectModal(page, dialog, { closes = true } = {}) {
  await expect(dialog).toBeVisible();
  const { width } = page.viewportSize();
  await expect.poll(async () => { const b = await dialog.boundingBox(); return b.x >= -1 && b.x + b.width <= width + 1; }).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe("hidden");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  // The last control must be reachable by scrolling, however tall the dialog is.
  const last = dialog.locator("button:visible, a:visible").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 0.9 });
  if (!closes) return;
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).not.toBe("hidden");
}
const noSideScroll = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test("old routes still redirect", async ({ page }) => {
  for (const [from, to] of [["/signup", "/register"], ["/signup/doctor", "/register/doctor"]]) {
    await open(page, from);
    await expect(page).toHaveURL(new RegExp(to));
  }
  await open(page, "/doctors/00000000-0000-4000-8000-000000000101", "patient");
  await expect(page).toHaveURL(/\/doctor\/profile/);
});

test("signed-out visitors are sent to sign-in", async ({ page }) => {
  await open(page, "/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("home menu opens, closes on Escape and jumps to a section", async ({ page }) => {
  await open(page, "/");
  const toggle = page.getByRole("button", { name: "Toggle navigation menu" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.getByRole("navigation", { name: "Menu" }).getByText("FAQ").click();
  await expect(page.locator("#faq")).toBeInViewport();
  await noSideScroll(page);
});

test("links to a home section work from another page", async ({ page }) => {
  await open(page, "/contact");
  await page.locator('a[href="/#faq"]').last().click();
  await expect(page).toHaveURL(/\/#faq$/);
  await expect(page.locator("#faq")).toBeInViewport();
});

test("home before/after card switches sides", async ({ page }) => {
  await open(page, "/");
  const after = page.getByRole("button", { name: "After", exact: true });
  await after.click();
  await expect(after).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Vitamin D is low")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveValue("0");
});

test("early-access form submits", async ({ page }) => {
  await open(page, "/");
  await page.getByLabel("Full name").fill("Test Person");
  await page.getByLabel("Email address").fill("person@example.test");
  await page.getByLabel("Phone number").fill("9000000000");
  await page.locator("#register").getByRole("button", { name: /Register/ }).click();
  await expect(page.locator("#register").getByRole("button", { name: /Register/ })).toHaveCount(0);
  await noSideScroll(page);
});

test("patient signs in with email, moves around the menu and signs out", async ({ page }) => {
  await open(page, "/login");
  await page.getByLabel("Email address").fill(ACCOUNTS.patient.email);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Password", { exact: true }).fill(ACCOUNTS.patient.password);
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
  const toggle = page.getByRole("button", { name: "Toggle navigation menu" });
  await toggle.click();
  await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Doctors" }).click();
  await expect(page).toHaveURL(/\/doctors/);
  await expect(page.getByRole("heading", { name: "Find the Right Doctor" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(toggle).toBeInViewport();
  await toggle.click();
  await page.getByRole("button", { name: "Sign out" }).last().click();
  await expect(page).toHaveURL(/\/login/);
});

test("patient searches doctors and reaches the empty state", async ({ page }) => {
  await open(page, "/doctors", "patient");
  await page.getByPlaceholder(/Search by name/).fill("zzzz-no-match");
  await expect(page.getByRole("link", { name: /^Book/ })).toHaveCount(0);
  await noSideScroll(page);
});

test("patient books a consultation", async ({ page }) => {
  await open(page, "/booking", "patient");
  const slot = page.locator("button:enabled", { hasText: /^\d{1,2}:\d\d [AP]M$/ }).first();
  for (const day of await page.getByRole("button", { name: /^[A-Z][a-z]{2} \d+ [A-Za-z]{3}$/ }).all()) {
    await day.click();
    if (await slot.isVisible()) break;
  }
  await slot.click();
  await page.getByRole("button", { name: /Request booking/ }).click();
  const saved = page.getByRole("dialog", { name: "Booking request received" });
  await expectModal(page, saved, { closes: false });
  // The clinic has not accepted it yet, and nothing is paid or sent, so the dialog must not say otherwise.
  await expect(saved).toContainText("It is not confirmed yet");
  await expect(saved).not.toContainText(/all set|meet\.aethriz|Synced/);
  await noSideScroll(page);
});

test("patient reschedules from the missed-consultation banner", async ({ page }) => {
  await open(page, "/dashboard", "patient");
  const opener = page.getByRole("button", { name: "Reschedule", exact: true }).first();
  await opener.click();
  await expectModal(page, page.getByRole("dialog", { name: "Reschedule consultation" }));
  await expect(opener).toBeFocused();
});

test("patient reads an article in a dialog", async ({ page }) => {
  await open(page, "/stories", "patient");
  await page.getByRole("button", { name: /Read full article/ }).click();
  await expectModal(page, page.getByRole("dialog"));
});

test("doctor navigation fits and every control works", async ({ page }) => {
  await open(page, "/doctor-portal", "doctor");
  const bell = page.getByRole("button", { name: /Notifications/ });
  const toggle = page.getByRole("button", { name: "Toggle navigation menu" });
  for (const control of [bell, toggle, page.getByRole("link", { name: "Profile" }).first()]) await expect(control).toBeInViewport({ ratio: 1 });
  await bell.click();
  const panel = page.getByText("Clinical Alerts");
  await expect(panel).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await toggle.click();
  const menu = page.getByRole("navigation", { name: "Menu" });
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeInViewport();
  await menu.getByRole("link", { name: "Articles" }).click();
  await expect(page).toHaveURL(/\/doctor\/articles/);
});

test("doctor opens details, records and reschedule; Escape closes one layer at a time", async ({ page }) => {
  await open(page, "/doctor/appointments", "doctor");
  // Only visits that can still be moved: other tests add finished ones to this doctor's list.
  await page.getByRole("button", { name: /^Upcoming/ }).click();
  await page.getByRole("button", { name: "Details" }).first().click();
  const drawer = page.getByRole("dialog", { name: "Appointment details" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Records" }).click();
  const records = page.getByRole("dialog", { name: "Medical records" });
  await expect(records).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(records).toBeHidden();
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Reschedule" }).click();
  const reschedule = page.getByRole("dialog", { name: "Reschedule appointment" });
  await expect(reschedule).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reschedule).toBeHidden();
  await expectModal(page, drawer);
});

test("doctor explains a missed consultation", async ({ page }) => {
  await open(page, "/doctor-portal", "doctor");
  await page.getByRole("button", { name: "Send Reason to Patient" }).first().click();
  await expectModal(page, page.getByRole("dialog", { name: "Notify patient" }));
});

test("admin tables read as labelled cards and the edit form is reachable", async ({ page }) => {
  await open(page, "/admin", "admin");
  await page.getByRole("button", { name: /^Patients \(/ }).click();
  const cell = page.locator("td[data-label=Contact]").first();
  await expect(cell).toBeVisible();
  const box = await cell.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  await page.getByRole("button", { name: /^Bookings/ }).click();
  await expect(page.locator("td[data-label=Doctor]").first()).toBeVisible();
  await noSideScroll(page);
  await page.getByRole("button", { name: /^Doctors & Team/ }).click();
  await page.getByRole("button", { name: "Edit Details" }).first().click();
  await expectModal(page, page.getByRole("dialog", { name: "Edit doctor profile" }));
});

for (const [path, label, otherLabel] of [
  ["/", "Full name", "Phone number"],
  ["/login", "Email address", "Password"],
  ["/register", "Full name", "Email address"],
  ["/contact", "Full name", "Phone number"],
]) {
  test(`text typed on ${path} before scripts load is kept`, async ({ page }) => {
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route("**/_next/static/chunks/**/*.js*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(path, { waitUntil: "commit" });
    const field = page.getByLabel(label).first();
    await field.fill("early@example.test");
    release();
    // React has started once it has attached its handlers to the field.
    await expect.poll(() => field.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    // Changing another field re-renders the form, which is what used to wipe the first one.
    await page.getByLabel(otherLabel).first().pressSequentially("12");
    await expect(field).toHaveValue("early@example.test");
  });
}
