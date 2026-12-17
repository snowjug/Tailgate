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
//
// Options (environment): OUT (folder, default /tmp/real-ui), WORLDS (default
// ecommerce,ticketing,devops), PROVIDER (gemini, groq or scripted; default gemini), MEMORY_OFF
// (a world to run once more with Memory OFF, for example ecommerce), RUN_TIMEOUT_S (default 540).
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
const TERMINAL = ["completed", "failed", "interrupted"];
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const summary = [];
const problems = [];

async function run({ world, memory, label }) {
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
  const shoot = async (name) => {
    await page.waitForTimeout(500);
    const path = `${out}/${label}-${name}.jpg`;
    await page.screenshot({ path, type: "jpeg", quality: 55 });
    shots.push(`${label}-${name}.jpg`);
  };

  await page.goto(base);
  await page.getByText("Backend connected", { exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("radio", { name: LABELS[world] }).check();
  if (provider !== "scripted") {
    await page.getByRole("radio", { name: /Real model/ }).check();
    const choice = page.getByRole("radiogroup", {
      name: "Real model provider",
    });
    if (await choice.count())
      await choice
        .getByRole("radio", { name: provider === "gemini" ? "Gemini" : "Groq" })
        .check();
  }
  const switchMemory = page.getByRole("switch", { name: "Memory" });
  if ((await switchMemory.getAttribute("aria-checked")) !== String(memory))
    await switchMemory.click();
  await shoot("1-studio");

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
  await shoot("2-arena-working");

  let record = null;
  while (Date.now() - started < timeout) {
    const answer = await page.request.get(`${base}/api/runs/${id}`);
    record = await answer.json();
    if (TERMINAL.includes(record.status)) break;
    await page.waitForTimeout(3000);
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  // A scripted run is paced on screen; a real one arrives as it happens. Either way, wait for the end.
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
  await shoot("3-arena-done");
  const uiStatus = await page
    .locator("[data-testid=arena-hero] [role=status]")
    .first()
    .innerText()
    .catch(() => "");

  const nav = (name) =>
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name, exact: true });
  await nav("Battle Room").click();
  await shoot("4-battle");
  if (memory) {
    await nav("Memory Vault").click();
    await page.locator(".vault").waitFor();
    // Reading the real bank takes seconds; shoot the constellation, not its loading outline.
    await page
      .locator(".v-skeleton")
      .waitFor({ state: "detached", timeout: 90_000 })
      .catch(() => undefined);
    await page.waitForTimeout(1500);
    await shoot("5-vault");
  }
  await writeFile(
    `${out}/${label}-run.json`,
    `${JSON.stringify(record, null, 2)}\n`,
  );
  await context.close();

  const finished = record && TERMINAL.includes(record.status);
  if (!finished)
    problems.push(`${label}: did not finish within ${timeout / 1000} s`);
  if (record?.status !== "completed" || record.errors.length)
    problems.push(
      `${label}: ${record?.status}, errors: ${JSON.stringify(record?.errors)}`,
    );
  if (errors.length) problems.push(`${label}: ${errors.join(" | ")}`);
  summary.push({
    label,
    world,
    memory,
    provider,
    id,
    status: record?.status,
    seconds,
    errors: record?.errors,
    models: [
      ...new Set(
        (record?.events ?? [])
          .filter((event) => event.kind !== "started" && event.data.model)
          .map((event) => event.data.model),
      ),
    ],
    uiStatus: uiStatus.replace(/\s+/g, " ").trim(),
    consoleErrors: errors,
    shots,
  });
  console.log(JSON.stringify(summary.at(-1)));
}

for (const world of worlds)
  await run({ world, memory: true, label: `${world}-on` });
if (memoryOff)
  await run({ world: memoryOff, memory: false, label: `${memoryOff}-off` });
await browser.close();
await writeFile(`${out}/summary.json`, `${JSON.stringify(summary, null, 2)}\n`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
