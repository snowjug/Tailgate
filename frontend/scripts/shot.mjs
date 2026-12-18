import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// One screenshot for review: the app at a viewport, after some clicks, as a JPEG about 1100 px wide.
//   SHOT_OUT=/tmp/home.jpg node scripts/shot.mjs
//   SHOT_W=390 SHOT_H=844 SHOT_CLICK="Memory Vault,Recording,Launch" SHOT_WAIT=1500 ...
// Clicks are button, radio or link names, in order; "key:Control+k" presses a key, "seek:8"
// moves the Arena's scrubber to the eighth event, "wait:.killcam-reading" waits for a CSS
// selector to appear and "click:#node-test-1-TK-PAY-AFTER-EXPIRY" clicks one. Needs the app on
// TAILGATE_URL (default http://127.0.0.1:5173). Console errors and warnings are printed.
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const out = resolve(process.env.SHOT_OUT ?? "/tmp/shot.jpg");
const width = Number(process.env.SHOT_W ?? 1280);
const height = Number(process.env.SHOT_H ?? 720);
const steps = (process.env.SHOT_CLICK ?? "").split(",").filter(Boolean);
const wait = Number(process.env.SHOT_WAIT ?? 800);
const reduced = process.env.SHOT_REDUCED === "1";
const full = process.env.SHOT_FULL === "1";

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  reducedMotion: reduced ? "reduce" : "no-preference",
});
const page = await context.newPage();
page.on("console", (message) => {
  if (["error", "warning"].includes(message.type()))
    console.log(`console ${message.type()}: ${message.text()}`);
});
page.on("pageerror", (error) => console.log(`page error: ${error.message}`));
await page.goto(base);
await page.waitForTimeout(wait);
for (const step of steps) {
  if (step.startsWith("key:")) await page.keyboard.press(step.slice(4));
  else if (step.startsWith("click:"))
    await page.locator(step.slice(6)).first().click();
  else if (step.startsWith("wait:"))
    await page.locator(step.slice(5)).first().waitFor({ timeout: 60_000 });
  else if (step.startsWith("seek:"))
    await page
      .getByRole("slider", { name: "Scrub through the run" })
      .fill(step.slice(5));
  else
    await page
      .getByRole("button", { name: step })
      .or(page.getByRole("radio", { name: step }))
      .or(page.getByRole("link", { name: step }))
      .first()
      .click();
  await page.waitForTimeout(wait);
}
const png = await page.screenshot({ fullPage: full });
const shrinker = await (await browser.newContext()).newPage();
const data = `data:image/png;base64,${png.toString("base64")}`;
const jpeg = await shrinker.evaluate(
  async ([source, target]) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const scale = Math.min(1, target / image.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d");
    context.fillStyle = "#0A1019";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.72).split(",")[1];
  },
  [data, 1100],
);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, Buffer.from(jpeg, "base64"));
await browser.close();
console.log(`wrote ${out}`);
