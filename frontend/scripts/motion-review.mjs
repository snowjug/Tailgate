import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir, rename, rm } from "node:fs/promises";
import { resolve } from "node:path";

// Motion review: records a video of one screen while it plays, then cuts evenly spaced frames into
// a contact sheet (a JPEG about 1100 px wide) so the motion can be judged by looking at it.
//   node scripts/motion-review.mjs arena|studio|battle|vault|lab|shell [seconds] [frames]
// Needs the app on TAILGATE_URL (default http://127.0.0.1:5173) and ffmpeg (FFMPEG or on the PATH).
// Every screen is recorded into its own folder (MOTION_OUT/<screen>/), emptied first, and the video
// is the file Playwright wrote for this very page, never "the first .webm found".
// "shell" walks the dock through all five places, so the pan between them is what is filmed.
const screen = process.argv[2] ?? "arena";
const seconds = Number(process.argv[3] ?? 24);
const frames = Number(process.argv[4] ?? 8);
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";
const out = resolve(process.env.MOTION_OUT ?? "test-results/motion", screen);
const viewport = {
  width: Number(process.env.MOTION_WIDTH ?? 1280),
  height: Number(process.env.MOTION_HEIGHT ?? 720),
};
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const nav = (page, name) =>
  page.getByRole("button", { name, exact: true }).first().click();

// The Home's launch bar: the saved run, played by the scripted agents, so nothing is computed.
const playRecorded = async (page) => {
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
};

// A finished recorded story, so the screens that read a run have something to show.
const finishedStory = async (page) => {
  await playRecorded(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
};

const scenes = {
  async arena(page) {
    await playRecorded(page);
    await page.waitForTimeout(seconds * 1000);
  },
  async studio(page) {
    await page.waitForTimeout(1500);
    const tiles = page.locator(".portal");
    const count = await tiles.count();
    for (let index = 0; index < count; index++) {
      await tiles.nth(index).hover();
      await page.waitForTimeout(900);
    }
    await page.waitForTimeout(Math.max(0, seconds * 1000 - count * 900 - 1500));
  },
  async shell(page) {
    const places = [
      "Simulation Arena",
      "Battle Room",
      "Memory Vault",
      "Intelligence Lab",
      "Decision Studio",
    ];
    const pause = (seconds * 1000) / (places.length + 1);
    await page.waitForTimeout(pause);
    for (const name of places) {
      await nav(page, name);
      await page.waitForTimeout(pause);
    }
  },
  async battle(page) {
    await finishedStory(page);
    await nav(page, "Battle Room");
    await page.waitForTimeout(seconds * 1000);
  },
  async lab(page) {
    await nav(page, "Intelligence Lab");
    // The race starts by itself; once it has finished, Replay shows the same motion again.
    await page.locator('.race-scroll[data-shown="3"]').waitFor();
    await page.getByRole("button", { name: "Replay" }).click();
    await page.waitForTimeout(seconds * 1000);
  },
  async vault(page) {
    await finishedStory(page);
    await nav(page, "Memory Vault");
    await page.waitForTimeout(seconds * 1000);
  },
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport,
  recordVideo: { dir: out, size: viewport },
});
const page = await context.newPage();
page.on("pageerror", (error) => console.log("page error:", error.message));
await page.goto(base);
await page
  .getByRole("button", { name: /^System status:/ })
  .first()
  .waitFor();
await page.evaluate(() => document.fonts.ready);
await (scenes[screen] ?? scenes.arena)(page);
const recording = page.video();
await context.close();
await browser.close();

const target = `${out}/${screen}.webm`;
await rename(await recording.path(), target);
const sheet = `${out}/${screen}-sheet.jpg`;
const rate = frames / seconds;
execFileSync(
  ffmpeg,
  [
    "-y",
    "-loglevel",
    "error",
    "-i",
    target,
    "-vf",
    `fps=${rate},scale=550:-1,tile=2x${Math.ceil(frames / 2)}`,
    "-frames:v",
    "1",
    "-q:v",
    "4",
    sheet,
  ],
  { stdio: "inherit" },
);
console.log(`video: ${target}\ncontact sheet: ${sheet}`);
