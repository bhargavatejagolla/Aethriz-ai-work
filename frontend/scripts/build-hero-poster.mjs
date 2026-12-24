/**
 * Captures the still images shown until the landing-page 3D scene starts. They come from the live scene,
 * so re-run this after changing Hero3DAtlas or the hero model. Needs the app running and Playwright's Chromium.
 *
 *   node frontend/scripts/build-hero-poster.mjs http://127.0.0.1:3100
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const base = process.argv[2] || "http://127.0.0.1:3000";
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/brand");
const browser = await chromium.launch();
for (const [name, viewport] of [["phone", { width: 390, height: 844 }], ["wide", { width: 1280, height: 900 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return original.call(this, type, { ...options, preserveDrawingBuffer: true });
    };
  });
  const model = page.waitForResponse(/hero\.bin\.gz/);
  await page.goto(base, { waitUntil: "load" });
  await page.mouse.move(5, 5);
  await model;
  await page.waitForTimeout(5000);
  const data = await page.locator("canvas").first().evaluate((canvas) => {
    // Crop to a square around the body: the empty sides differ with screen width.
    const size = Math.min(canvas.width, canvas.height);
    const crop = Object.assign(document.createElement("canvas"), { width: size, height: canvas.height });
    crop.getContext("2d").drawImage(canvas, (canvas.width - size) / 2, 0, size, canvas.height, 0, 0, size, canvas.height);
    return { url: crop.toDataURL("image/webp", 0.82), size: [crop.width, crop.height] };
  });
  const file = Buffer.from(data.url.split(",")[1], "base64");
  writeFileSync(path.join(out, `hero-body-${name}.webp`), file);
  console.log(name, data.size.join("x"), `${(file.length / 1024).toFixed(0)} KB`);
}
await browser.close();
