/** Full screenshot + layout sweep: node e2e/audit.mjs <outDir> [screenFilter] [viewportFilter] */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { SCREENS, VIEWPORTS } from "./support/screens.mjs";
import { blockThirdParties, signIn } from "./support/auth.mjs";
import { auditLayout } from "./support/layout-audit.mjs";

const [out = "e2e/audit-output", screenFilter = "", viewportFilter = ""] = process.argv.slice(2);
const baseURL = process.env.E2E_BASE_URL || "http://127.0.0.1:3100";
mkdirSync(out, { recursive: true });
const pick = (filter, name) => !filter || filter.split(",").includes(name);
const jobs = SCREENS.filter((s) => pick(screenFilter, s.name)).flatMap((screen) => VIEWPORTS.filter((v) => pick(viewportFilter, v.name)).map((viewport) => ({ screen, viewport })));
const browser = await chromium.launch();
const results = [];
const worker = async () => {
  for (let job; (job = jobs.shift()); ) {
    const { screen, viewport } = job;
    const touch = viewport.width < 1024;
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: touch, hasTouch: touch, reducedMotion: "reduce" });
    await blockThirdParties(context);
    const row = { screen: screen.name, viewport: viewport.name };
    try {
      await signIn(context, screen.role, baseURL);
      const page = await context.newPage();
      page.on("pageerror", (e) => (row.errors ??= []).push(e.message.slice(0, 200)));
      await page.goto(baseURL + screen.path, { waitUntil: "load" });
      await page.getByText(/Verifying (your session|clinician status)/).waitFor({ state: "detached", timeout: 15000 });
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      await page.getByText(/^(Loading|Verifying)\b/).first().waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
      row.url = new URL(page.url()).pathname;
      Object.assign(row, await page.evaluate(auditLayout));
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${out}/${screen.name}-${viewport.name}.jpg`, type: "jpeg", quality: 60, fullPage: true });
    } catch (e) { row.failed = e.message.split("\n")[0]; }
    results.push(row);
    await context.close();
  }
};
await Promise.all(Array.from({ length: 6 }, worker));
await browser.close();
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 1));
const keys = ["shifted", "overflow", "clipped", "covered", "tiny", "small", "zoom"];
for (const s of SCREENS) {
  const rows = results.filter((r) => r.screen === s.name);
  if (rows.length) console.log(s.name.padEnd(23), VIEWPORTS.map((v) => { const r = rows.find((x) => x.viewport === v.name); return r ? `${v.name}:${r.failed ? "FAIL" : (r.pageScrollsX ? "X" : "") + keys.map((k) => r[k].length).join("/")}` : ""; }).join("  "));
}
for (const r of results) if (r.failed || r.errors || (r.url && r.url !== SCREENS.find((s) => s.name === r.screen).path.split("?")[0])) console.log("!!", r.screen, r.viewport, r.url, r.failed || "", r.errors?.[0] || "");
console.log("columns:", keys.join("/"));
