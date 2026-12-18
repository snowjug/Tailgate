import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// UI review: photographs every place and state at four viewports so each image can be opened and
// critiqued. Output goes to AUDIT_OUT (default test-results/ui-audit, git-ignored), one JPEG per state,
// about 1100 px wide at quality 70 so that it displays everywhere. Needs the app on TAILGATE_URL
// (default http://127.0.0.1:5173; make demo). Live states use the scripted agents with Memory OFF,
// so the audit never spends the real model's quota.
// AUDIT_ONLY=studio-empty,lab limits the states; AUDIT_VIEWPORTS=1440x900 limits the viewports.
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const out = resolve(process.env.AUDIT_OUT ?? "test-results/ui-audit");
const only = process.env.AUDIT_ONLY?.split(",").filter(Boolean);
const viewports = {
  "1440x900": { width: 1440, height: 900 },
  "1280x720": { width: 1280, height: 720 },
  "768x1024": { width: 768, height: 1024 },
  "390x844": { width: 390, height: 844 },
};
const chosen = process.env.AUDIT_VIEWPORTS?.split(",").filter(Boolean) ?? [
  ...Object.keys(viewports),
];
const HERO_STATUS = "[data-testid=arena-hero] [role=status]";
const problems = [];
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const shrinker = await (await browser.newContext()).newPage();

async function jpeg(png, width) {
  const data = `data:image/png;base64,${png.toString("base64")}`;
  const base64 = await shrinker.evaluate(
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
      return canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
    },
    [data, width],
  );
  return Buffer.from(base64, "base64");
}

// A sheet slides in: wait until it has stopped, so the photograph is of the resting state.
const settled = (page) =>
  page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (animation) => animation.effect?.getTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished),
    ),
  );

// A place in the dock: its long name is the button's accessible name. The backdrop pans for
// 900 ms once the view transition has swapped the place, so the photograph waits it out.
async function place(page, name) {
  await page.getByRole("button", { name, exact: true }).first().click();
  await page.waitForTimeout(1300);
}

// The lamps in the rail say whether the backend answered.
const lamps = (page, state) =>
  page
    .getByRole("button", { name: new RegExp(`^System status: ${state}`) })
    .waitFor();

// The Home's launch bar: who plays, and how, then go.
async function launch(page, mode, agents) {
  await page.getByRole("radio", { name: mode, exact: true }).check();
  await page.getByRole("radio", { name: agents, exact: true }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
}

async function open(viewport, { offline = false, slow = 0, tag } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const label = tag ?? "page";
  page.on("pageerror", (error) =>
    problems.push(`${label}: page error: ${error.message}`),
  );
  page.on("console", (message) => {
    if (message.type() === "error" && !offline)
      problems.push(`${label}: console error: ${message.text()}`);
  });
  if (offline) await page.route("**/api/**", (route) => route.abort());
  else if (slow)
    await page.route("**/api/**", async (route) => {
      await new Promise((done) => setTimeout(done, slow));
      await route.continue();
    });
  await page.goto(base);
  return { context, page };
}

function shooter(page, size) {
  // keepScroll: a sheet is photographed where the page scrolled to keep its subject in view.
  return async (
    name,
    { full = true, settle = 400, keepScroll = false } = {},
  ) => {
    if (only && !only.some((item) => name.startsWith(item))) return;
    if (!keepScroll) await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(settle);
    const png = await page.screenshot({ fullPage: full });
    const horizontal = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    if (horizontal > 0)
      problems.push(`${size} ${name}: sideways scroll of ${horizontal}px`);
    await writeFile(`${out}/${size}-${name}.jpg`, await jpeg(png, 1100));
    console.log(`  ${size} ${name}`);
  };
}

async function guarded(label, work) {
  try {
    await work();
  } catch (error) {
    problems.push(`${label}: ${String(error.message).split("\n")[0]}`);
  }
}

const settledLab = (page) =>
  page
    .locator('.lab:not([data-evidence="loading"])')
    .waitFor({ timeout: 15000 });

for (const size of chosen) {
  const viewport = viewports[size];
  console.log(size);

  await guarded(`${size} online`, async () => {
    const { context, page } = await open(viewport, { tag: size });
    const shoot = shooter(page, size);
    await lamps(page, "Backend connected");
    await page.evaluate(() => document.fonts.ready);
    await shoot("studio-empty");
    await guarded(`${size} customize`, async () => {
      await page.getByRole("button", { name: /Customize/ }).click();
      await page.getByRole("dialog").waitFor();
      await settled(page);
      await shoot("studio-customize", {
        full: false,
        settle: 200,
        keepScroll: true,
      });
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    });
    await place(page, "Intelligence Lab");
    await guarded(`${size} lab`, async () => {
      await settledLab(page);
      await shoot("lab");
    });
    await place(page, "Memory Vault");
    await shoot("vault-empty");
    await place(page, "Simulation Arena");
    await shoot("arena-empty");
    await place(page, "Battle Room");
    await shoot("battle-empty");

    await place(page, "Decision Studio");
    await launch(page, "Recording", "Scripted");
    await page.waitForTimeout(3500);
    await shoot("arena-replaying", { full: false, settle: 100 });
    await guarded(`${size} kill cam`, async () => {
      await page
        .locator('.killcam[data-on="true"] .killcam-reading')
        .waitFor({ timeout: 30000 });
      await shoot("arena-killcam", { full: false, settle: 700 });
    });
    await page.getByRole("button", { name: "Skip to result" }).click();
    // The camera eases back to the overview for about a second after the skip.
    await shoot("arena-complete", { full: false, settle: 1600 });
    await guarded(`${size} inspect`, async () => {
      await page.getByRole("button", { name: "Inspect", exact: true }).click();
      await shoot("arena-inspect");
      await page.locator("#node-test-1-TK-PAY-AFTER-EXPIRY").click();
      await shoot("arena-node-open");
    });
    await place(page, "Battle Room");
    await shoot("battle-complete");
    await guarded(`${size} round sheet`, async () => {
      await page.getByRole("button", { name: "Details of round 1" }).click();
      await settled(page);
      await shoot("battle-sheet", {
        full: false,
        settle: 200,
        keepScroll: true,
      });
      await page.keyboard.press("Escape");
    });
    await place(page, "Memory Vault");
    await shoot("vault-replay", { full: false });
    await guarded(`${size} vault details`, async () => {
      await page.getByTestId("lesson-node").first().click();
      await page.getByTestId("vault-drawer").waitFor();
      await settled(page);
      await shoot("vault-details", {
        full: false,
        settle: 200,
        keepScroll: true,
      });
      await page.keyboard.press("Escape");
      await page.getByTestId("vault-drawer").waitFor({ state: "hidden" });
    });
    await place(page, "Decision Studio");
    await shoot("studio-after-run");
    await context.close();
  });

  await guarded(`${size} live`, async () => {
    const { context, page } = await open(viewport, { tag: `${size} live` });
    const shoot = shooter(page, size);
    await lamps(page, "Backend connected");
    await launch(page, "Run", "Scripted");
    await page.waitForTimeout(900);
    await shoot("live-running", { full: false, settle: 100 });
    await page
      .locator(HERO_STATUS)
      .filter({ hasText: /Run complete/ })
      .waitFor({ timeout: 60000 });
    await shoot("live-complete", { full: false });
    await place(page, "Battle Room");
    await shoot("live-battle");
    await place(page, "Memory Vault");
    await shoot("live-vault", { full: false });
    await context.close();
  });

  await guarded(`${size} offline`, async () => {
    const { context, page } = await open(viewport, {
      offline: true,
      tag: `${size} offline`,
    });
    const shoot = shooter(page, size);
    await lamps(page, "Backend offline");
    await shoot("studio-offline");
    await place(page, "Intelligence Lab");
    await settledLab(page);
    await shoot("lab-offline");
    await place(page, "Memory Vault");
    await shoot("vault-offline", { full: false });
    await context.close();
  });

  await guarded(`${size} loading`, async () => {
    const { context, page } = await open(viewport, {
      slow: 6000,
      tag: `${size} loading`,
    });
    const shoot = shooter(page, size);
    await page.waitForTimeout(500);
    await shoot("studio-loading", { settle: 0 });
    await place(page, "Intelligence Lab");
    await shoot("lab-loading", { settle: 300 });
    await place(page, "Memory Vault");
    await shoot("vault-loading", { full: false, settle: 300 });
    await context.close();
  });
}

await browser.close();
if (problems.length) {
  console.log("\nProblems found:");
  for (const problem of problems) console.log(`  - ${problem}`);
}
console.log(`\nImages are in ${out}`);
