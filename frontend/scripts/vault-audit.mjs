import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Memory Vault review: photographs the constellation and its drawer, the operations strip and every
// designed state at four viewports. Needs the app on TAILGATE_URL with a backend that has Hindsight
// configured (a throwaway HINDSIGHT_BANK). States that cannot be produced on demand (not configured,
// unreachable, no bank, empty bank, slow) are answered by route mocks and say so in their file name.
// AUDIT_STORY=1 first runs the live story (scripted agents, Memory ON) so the strip has real calls.
// AUDIT_ONLY=vault-live,vault-drawer limits the states; AUDIT_VIEWPORTS=1440x900 the viewports.
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const out = resolve(process.env.AUDIT_OUT ?? "test-results/vault-audit");
const only = process.env.AUDIT_ONLY?.split(",").filter(Boolean);
const story = process.env.AUDIT_STORY === "1";
const viewports = {
  "1440x900": { width: 1440, height: 900 },
  "1280x720": { width: 1280, height: 720 },
  "768x1024": { width: 768, height: 1024 },
  "390x844": { width: 390, height: 844 },
  "360x740": { width: 360, height: 740 },
};
const chosen = process.env.AUDIT_VIEWPORTS?.split(",").filter(Boolean) ?? [
  "1440x900",
  "1280x720",
  "768x1024",
  "390x844",
];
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
      return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
    },
    [data, width],
  );
  return Buffer.from(base64, "base64");
}

// A place in the dock; the backdrop pans for 900 ms once the place is swapped.
async function nav(page, name) {
  await page.getByRole("button", { name, exact: true }).first().click();
  await page.waitForTimeout(1300);
}

// The lamps in the rail say whether the backend answered.
const lamps = (page, state) =>
  page
    .getByRole("button", { name: new RegExp(`^System status: ${state}`) })
    .waitFor();

async function open(size, { mocks, offline = false, tag } = {}) {
  const context = await browser.newContext({ viewport: viewports[size] });
  const page = await context.newPage();
  const label = tag ?? "page";
  page.on("pageerror", (error) =>
    problems.push(`${size} ${label}: page error: ${error.message}`),
  );
  page.on("console", (message) => {
    if (message.type() === "error" && !offline && !mocks)
      problems.push(`${size} ${label}: console error: ${message.text()}`);
  });
  if (offline) await page.route("**/api/**", (route) => route.abort());
  if (mocks) await mocks(page);
  await page.goto(base);
  return { context, page };
}

function shooter(page, size) {
  return async (
    name,
    { full = true, settle = 700, clip, pointer = false } = {},
  ) => {
    if (only && !only.some((item) => name.startsWith(item))) return;
    if (!pointer) await page.mouse.move(2, 2);
    await page.waitForTimeout(settle);
    const png = await page.screenshot({ fullPage: full && !clip, clip });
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

const bankBody = (over = {}) => ({
  available: true,
  source: "hindsight",
  bank: "tailgate",
  bank_exists: true,
  missions: { reflect: null, retain: null, observations: null },
  settings: {
    observations_enabled: true,
    skepticism: null,
    literalism: null,
    empathy: null,
  },
  directives: [],
  lessons: [],
  observations: [],
  counts: {
    documents: 0,
    verified_lessons: 0,
    unverified_in_bank: 0,
    facts: 0,
    observations: 0,
    verified_observations: 0,
    unverified_observations: 0,
  },
  truncated: false,
  operations: [],
  reuse: { runs_examined: 0, by_document: {} },
  fetched_ms: 412,
  ...over,
});

const answer =
  (status, json, delay = 0) =>
  (page) =>
    page.route("**/api/memory/bank", async (route) => {
      if (delay) await new Promise((done) => setTimeout(done, delay));
      await route.fulfill({ status, json });
    });

const states = {
  "vault-unconfigured (mocked)": answer(200, {
    available: false,
    reason: "HINDSIGHT_API_KEY is absent.",
  }),
  "vault-unreachable (mocked)": answer(503, {
    detail: "Hindsight bank unavailable; nothing was invented.",
  }),
  "vault-nobank (mocked)": answer(200, bankBody({ bank_exists: false })),
  "vault-empty (mocked)": answer(
    200,
    bankBody({
      directives: [
        {
          id: "d1",
          name: "verified-only",
          content:
            "Never present a countermeasure as effective unless verified.",
          priority: 10,
          is_active: true,
          tags: [],
        },
      ],
    }),
  ),
  "vault-loading (mocked)": answer(200, bankBody(), 8000),
};

async function toVault(page) {
  await lamps(page, "Backend connected");
  await nav(page, "Memory Vault");
}

for (const size of chosen) {
  console.log(size);

  await guarded(`${size} live bank`, async () => {
    const { context, page } = await open(size, { tag: "live bank" });
    const shoot = shooter(page, size);
    await toVault(page);
    await page.getByTestId("vault-constellation").waitFor({ timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    await shoot("vault-live", { settle: 3500 });
    const lesson = page.getByTestId("lesson-node").first();
    await lesson.hover();
    await shoot("vault-hover", { full: false, settle: 700, pointer: true });
    await lesson.click();
    await page.getByTestId("vault-drawer").waitFor();
    await shoot("vault-drawer-lesson", { full: false, settle: 900 });
    await page.keyboard.press("Escape");
    const back = await page.evaluate(() =>
      document.activeElement?.getAttribute("data-testid"),
    );
    if (back !== "lesson-node")
      problems.push(`${size}: focus did not return to the lesson (${back})`);
    await page.getByRole("button", { name: "Directive and missions" }).click();
    await shoot("vault-drawer-config", { full: false, settle: 900 });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "List view" }).click();
    await shoot("vault-list", { settle: 500 });
    await context.close();
  });

  for (const [name, mocks] of Object.entries(states)) {
    await guarded(`${size} ${name}`, async () => {
      const { context, page } = await open(size, { mocks, tag: name });
      const shoot = shooter(page, size);
      await toVault(page);
      await page.waitForTimeout(name.includes("loading") ? 600 : 1200);
      await shoot(name.replace(" (mocked)", ""), { settle: 300 });
      await context.close();
    });
  }

  await guarded(`${size} recorded`, async () => {
    const { context, page } = await open(size, {
      offline: true,
      tag: "recorded",
    });
    const shoot = shooter(page, size);
    await lamps(page, "Backend offline");
    await nav(page, "Memory Vault");
    await shoot("vault-offline", { settle: 500 });
    await page.getByRole("button", { name: "Open recorded demo" }).click();
    await page.getByRole("button", { name: "Skip to result" }).click();
    await nav(page, "Memory Vault");
    await page.getByTestId("vault-constellation").waitFor();
    await shoot("vault-recorded", { settle: 3000 });
    await context.close();
  });
}

if (story) {
  const first = chosen[0];
  await guarded("story", async () => {
    const { context, page } = await open(first, { tag: "story" });
    await lamps(page, "Backend connected");
    // The story is a mode of the Home's launch bar, played here by the scripted agents.
    await page.getByRole("radio", { name: "Story", exact: true }).check();
    await page.getByRole("radio", { name: "Scripted", exact: true }).check();
    await page.getByRole("button", { name: /^Launch/ }).click();
    // Done when the second chapter is the active one and its run is complete; skip the pacing.
    const finished = () =>
      page.evaluate(() => {
        const active = document.querySelector(
          '[aria-label="Story chapters"] [aria-pressed="true"]',
        );
        const status = document.querySelector(
          "[data-testid=arena-hero] [role=status]",
        );
        return (
          /Ticket booking/.test(active?.getAttribute("aria-label") ?? "") &&
          /Run complete/.test(status?.textContent ?? "")
        );
      });
    const deadline = Date.now() + 300000;
    while (!(await finished())) {
      if (Date.now() > deadline)
        throw new Error("the live story did not finish");
      const skip = page.getByRole("button", { name: "Skip to result" });
      if (await skip.isVisible()) await skip.click();
      await page.waitForTimeout(500);
    }
    await nav(page, "Memory Vault");
    await page.getByTestId("vault-constellation").waitFor({ timeout: 60000 });
    for (const size of chosen) {
      await page.setViewportSize(viewports[size]);
      const shoot = shooter(page, size);
      await shoot("vault-story", { settle: 3500 });
      await page.getByTestId("op-glyph").first().click();
      await shoot("vault-drawer-op", { full: false, settle: 900 });
      await page.keyboard.press("Escape");
    }
    await context.close();
  });
}

await browser.close();
if (problems.length) {
  console.log("\nProblems found:");
  for (const problem of problems) console.log(`  - ${problem}`);
}
console.log(`\nImages are in ${out}`);
