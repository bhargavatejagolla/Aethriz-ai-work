import { blockThirdParties, signIn } from "./auth.mjs";

/** Opens a route as `role` and waits until its session check and first data load are done. */
export async function open(page, path, role) {
  const baseURL = "http://127.0.0.1:3100";
  await blockThirdParties(page.context());
  await signIn(page.context(), role, baseURL);
  await page.goto(baseURL + path, { waitUntil: "load" });
  await page.getByText(/Verifying (your session|clinician status)/).waitFor({ state: "detached", timeout: 20_000 });
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
}
