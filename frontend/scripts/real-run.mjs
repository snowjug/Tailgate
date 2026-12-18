import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Drives the real product in a real browser with a real model, one run per world, and shoots each
// state at 1280 x 720 as JPEG. It spends real model requests and writes to a real Hindsight bank, so
// it is never part of `make verify`: start a throwaway stack first and point this at it.
//
//   python -m tailgate.realtest serve                          # prints the throwaway backend's URL
//   TAILGATE_API=<that url> TAILGATE_PORT=5174 npm run dev     # a second frontend on that backend
//   TAILGATE_URL=http://127.0.0.1:5174 node scripts/real-run.mjs
//   python -m tailgate.realtest ui --records <OUT> --pid <backend pid> --bank <bank> --out <dir>
//
// Options (environment): OUT (folder, default /tmp/real-ui), WORLDS (default
// ecommerce,ticketing,devops), PROVIDER (gemini, groq or scripted; default gemini), MEMORY_OFF
// (a world to run once more with Memory OFF, for example ecommerce), RUN_TIMEOUT_S (default 540).
// STORY=1 plays the Studio's Story mode instead (the two runs of the guided story), on whatever
// bank the backend uses: point TAILGATE_URL at the running demo to play it where the owner watches.
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5174";
const out = resolve(process.env.OUT ?? "/tmp/real-ui");
const provider = process.env.PROVIDER ?? "gemini";
const worlds = (process.env.WORLDS ?? "ecommerce,ticketing,devops").split(",");
const memoryOff = process.env.MEMORY_OFF;
const timeout = Number(process.env.RUN_TIMEOUT_S ?? 540) * 1000;
const LABELS = {
  ecommerce: /^E-commerce/,
  ticketing: /^Ticket booking/,
  devops: /^DevOps/,
};
const STORY = [
  { world: "ecommerce", label: "story-1-ecommerce" },
  { world: "ticketing", label: "story-2-ticketing" },
];
const TERMINAL = ["completed", "failed", "interrupted"];
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const summary = [];
const problems = [];

// A fresh page on the Studio with the agents chosen (the real model by default).
async function open() {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  const shots = [];
  const shoot = async (label, name) => {
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${out}/${label}-${name}.jpg`,
      type: "jpeg",
      quality: 55,
    });
    shots.push(`${label}-${name}.jpg`);
  };
  await page.goto(base);
  await page
    .getByRole("button", { name: /^System status: Backend connected/ })
    .waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page
    .getByRole("radio", {
      name: provider === "scripted" ? "Scripted" : /Real model/,
      exact: provider === "scripted",
    })
    .check();
  return { context, page, errors, shots, shoot };
}

// The sheet behind Customize holds the choice of provider and the Memory switch.
async function customize(page, { memory } = {}) {
  await page.getByRole("button", { name: /Customize/ }).click();
  const sheet = page.getByRole("dialog", { name: "Customize the run" });
  await sheet.waitFor();
  if (provider !== "scripted") {
    const choice = sheet.getByRole("radiogroup", {
      name: "Real model provider",
    });
    if (await choice.count())
      await choice
        .getByRole("radio", { name: provider === "gemini" ? "Gemini" : "Groq" })
        .check();
  }
  if (memory !== undefined) {
    const toggle = sheet.getByRole("switch", { name: "Memory" });
    if ((await toggle.getAttribute("aria-checked")) !== String(memory))
      await toggle.click();
  }
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
}

const nav = (page, name) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true });

const statusLine = (page) =>
  page
    .locator("[data-testid=arena-hero] [role=status]")
    .first()
    .innerText()
    .then((text) => text.replace(/\s+/g, " ").trim())
    .catch(() => "");

// Poll a run through the API until it ends or the timeout passes.
async function settle(page, id, since) {
  let record = null;
  while (Date.now() - since < timeout) {
    record = await (await page.request.get(`${base}/api/runs/${id}`)).json();
    if (TERMINAL.includes(record.status)) break;
    await page.waitForTimeout(3000);
  }
  return record;
}

// A scripted run is paced on screen; a real one arrives as it happens. Either way, wait for the end.
async function untilShownDone(page) {
  await page
    .waitForFunction(
      () =>
        /Run complete|The run failed|Paused|interrupted/i.test(
          document.querySelector("[data-testid=arena-hero] [role=status]")
            ?.textContent ?? "",
        ),
      null,
      { timeout: 90_000 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(1500);
}

// The Battle Room, then the Memory Vault once it has read the real bank (which takes seconds).
async function afterwards(page, shoot, label, memory, number) {
  await nav(page, "Battle Room").click();
  await shoot(label, `${number}-battle`);
  if (!memory) return;
  await nav(page, "Memory Vault").click();
  await page.locator(".vault").waitFor();
  await page
    .locator(".v-skeleton")
    .waitFor({ state: "detached", timeout: 90_000 })
    .catch(() => undefined);
  await page.waitForTimeout(1500);
  await shoot(label, `${number + 1}-vault`);
}

async function keep(entry) {
  const { label, record, errors } = entry;
  await writeFile(
    `${out}/${label}-run.json`,
    `${JSON.stringify(record, null, 2)}\n`,
  );
  if (!record || !TERMINAL.includes(record.status))
    problems.push(`${label}: did not finish within ${timeout / 1000} s`);
  if (record?.status !== "completed" || record.errors.length)
    problems.push(
      `${label}: ${record?.status}, errors: ${JSON.stringify(record?.errors)}`,
    );
  if (errors.length) problems.push(`${label}: ${errors.join(" | ")}`);
  summary.push({
    label,
    world: entry.world,
    memory: entry.memory,
    provider,
    id: record?.id,
    status: record?.status,
    seconds: entry.seconds,
    errors: record?.errors,
    models: [
      ...new Set(
        (record?.events ?? [])
          .filter((event) => event.kind !== "started" && event.data.model)
          .map((event) => event.data.model),
      ),
    ],
    uiStatus: entry.uiStatus,
    consoleErrors: errors,
    shots: entry.shots,
  });
  console.log(JSON.stringify(summary.at(-1)));
}

async function run({ world, memory, label }) {
  const { context, page, errors, shots, shoot } = await open();
  await page.getByRole("radio", { name: LABELS[world] }).check();
  await customize(page, { memory });
  await shoot(label, "1-studio");

  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/runs") &&
      response.request().method() === "POST",
  );
  const started = Date.now();
  await page.getByRole("button", { name: /^Launch/ }).click();
  const id = (await (await created).json()).id;
  await page
    .getByRole("heading", { name: "Simulation Arena", level: 1 })
    .waitFor();
  await page.waitForTimeout(8000);
  await shoot(label, "2-arena-working");

  const record = await settle(page, id, started);
  const seconds = Math.round((Date.now() - started) / 1000);
  await untilShownDone(page);
  await shoot(label, "3-arena-done");
  const uiStatus = await statusLine(page);
  await afterwards(page, shoot, label, memory, 4);
  await context.close();
  await keep({
    label,
    world,
    memory,
    record,
    seconds,
    uiStatus,
    errors,
    shots,
  });
}

// The Studio's Story mode: two runs, the second reusing what the first stored.
async function liveStory() {
  const { context, page, errors, shots, shoot } = await open();
  const posted = [];
  page.on("response", (response) => {
    if (
      response.url().endsWith("/api/runs") &&
      response.request().method() === "POST"
    )
      void response
        .json()
        .then((body) => posted.push({ id: body.id, at: Date.now() }));
  });
  await shoot("story", "1-studio");
  await customize(page);
  await page.getByRole("radio", { name: "Story", exact: true }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
  await page
    .getByRole("heading", { name: "Simulation Arena", level: 1 })
    .waitFor();
  await page.waitForTimeout(8000);
  await shoot("story", "2-arena-first-run-working");

  const finished = [];
  for (const [index, step] of STORY.entries()) {
    const deadline = Date.now() + timeout;
    while (!posted[index] && Date.now() < deadline)
      await page.waitForTimeout(1000);
    if (!posted[index]) {
      problems.push(`${step.label}: the Story never started it`);
      break;
    }
    const { id, at } = posted[index];
    const record = await settle(page, id, at);
    const seconds = Math.round((Date.now() - at) / 1000);
    if (index === 0) {
      await page.waitForTimeout(1500);
      await shoot("story", "3-arena-first-run-done");
    } else {
      await untilShownDone(page);
      await shoot("story", "4-arena-done");
    }
    finished.push({
      step,
      record,
      seconds,
      uiStatus: await statusLine(page),
      ends: { shots: shots.length, errors: errors.length },
    });
  }
  await afterwards(page, shoot, "story", true, 5);
  await context.close();
  // What was shot or logged before a run's end is that run's; the rest belongs to the last one.
  let from = { shots: 0, errors: 0 };
  for (const [index, entry] of finished.entries()) {
    const last = index === finished.length - 1;
    await keep({
      label: entry.step.label,
      world: entry.step.world,
      memory: true,
      record: entry.record,
      seconds: entry.seconds,
      uiStatus: entry.uiStatus,
      errors: errors.slice(from.errors, last ? undefined : entry.ends.errors),
      shots: shots.slice(from.shots, last ? undefined : entry.ends.shots),
    });
    from = entry.ends;
  }
}

if (process.env.STORY === "1") await liveStory();
else {
  for (const world of worlds)
    await run({ world, memory: true, label: `${world}-on` });
  if (memoryOff)
    await run({ world: memoryOff, memory: false, label: `${memoryOff}-off` });
}
await browser.close();
await writeFile(`${out}/summary.json`, `${JSON.stringify(summary, null, 2)}\n`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
