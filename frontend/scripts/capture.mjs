import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Regenerates docs/screenshots from the running app (make demo, or make dev + npm run dev).
// Live parts use the scripted provider with Memory OFF, so the persistent Hindsight bank
// is never written to. The story screenshots replay the committed real-memory story (results/story).
// CAPTURE_OUT and CAPTURE_EVIDENCE_DIR (absolute paths) redirect the output for dry runs;
// TAILGATE_URL points at another dev server.
const root = new URL("../../", import.meta.url);
const directory = (variable, fallback) =>
  process.env[variable]
    ? new URL(`${pathToFileURL(resolve(process.env[variable])).href}/`)
    : new URL(fallback, root);
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const screenshots = directory("CAPTURE_OUT", "docs/screenshots/");
const evidence = directory("CAPTURE_EVIDENCE_DIR", "results/demo/");
await mkdir(screenshots, { recursive: true });
await mkdir(evidence, { recursive: true });

const desktop = { width: 1280, height: 720 };
// The Vault is taller than a desktop viewport: this height shows the whole constellation.
const tall = { width: 1280, height: 1000 };
const phone = { width: 390, height: 844 };
const taken = [];
const errors = [];

const nav = (page, name) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true })
    .click();
const fits = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function open(browser, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  await page.goto(base);
  await page.getByText("Backend connected", { exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

function shooter(page) {
  return async (name, { keepScroll = false, settle = 350 } = {}) => {
    if (!keepScroll) await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(settle);
    await page.screenshot({
      path: fileURLToPath(new URL(`${name}.png`, screenshots)),
    });
    taken.push(name);
  };
}

// The paced reveal holds each step for under a second; waiting for the status text and
// shooting at once catches the viewer-visible moment without freezing the app.
const waitForStatus = (page, pattern) =>
  page.waitForFunction(
    (source) =>
      [...document.querySelectorAll("[role=status]")].some((node) =>
        new RegExp(source).test(node.textContent ?? ""),
      ),
    pattern.source,
  );

// The Lab shows numbers only from server-validated real-model evidence; otherwise it says
// so. Either way it must have settled before it is photographed.
async function settledLab(page) {
  await page.locator('.lab:not([data-evidence="loading"])').waitFor();
  const state = await page.locator(".lab").getAttribute("data-evidence");
  if (state === "available") await page.locator(".race-scroll").waitFor();
  else if (state !== "unavailable")
    throw new Error(`The Lab could not load evidence (${state})`);
  return state;
}

// The race plays itself and starts over; hold it on its last round so the picture is complete.
async function holdRace(page) {
  const race = page.locator(".race-scroll");
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.waitForFunction(
      () =>
        document.querySelector(".race-scroll")?.getAttribute("data-shown") ===
        "3",
      null,
      { timeout: 20_000 },
    );
    await page.getByRole("button", { name: "Pause" }).click();
    await page.mouse.move(640, 24);
    await page.waitForTimeout(400);
    if ((await race.getAttribute("data-shown")) === "3") return;
    await page.getByRole("button", { name: "Play", exact: true }).click();
  }
  throw new Error("Could not hold the Lab race on its last round");
}

const browser = await chromium.launch();
let record;
let labEvidence;
let mobileFits = true;
try {
  // Desktop, live run against the real API (scripted agents, Memory OFF).
  const { context, page } = await open(browser, desktop);
  const shoot = shooter(page);
  await shoot("decision-studio", { settle: 1200 });

  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/runs") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /^Launch/ }).click();
  const response = await submitted;
  if (response.status() !== 202) throw new Error("Run submission failed");
  const queued = await response.json();
  await waitForStatus(
    page,
    /Strategist is revising the plan after a verified failure/,
  );
  await shoot("arena-attack", { settle: 120 });

  await page.getByRole("button", { name: "Skip to result" }).click();
  await waitForStatus(page, /Run complete/);
  await shoot("simulation-arena", { settle: 1500 });

  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Inspector" })
    .getByText("Why it failed")
    .waitFor();
  await shoot("arena-inspect", { settle: 800 });

  const recordResponse = await page.request.get(
    `${base}/api/runs/${queued.id}`,
  );
  record = await recordResponse.json();
  if (
    record.status !== "completed" ||
    record.source !== "scripted" ||
    record.errors.length ||
    !record.final_regression.every((result) => result.executed && result.passed)
  )
    throw new Error("Live scripted run did not satisfy executable checks");
  await writeFile(
    new URL("live-run.json", evidence),
    JSON.stringify(record, null, 2) + "\n",
  );

  await nav(page, "Battle Room");
  await page.getByRole("heading", { name: "Round 1" }).waitFor();
  await shoot("battle-room", { settle: 1000 });

  // Desktop, the recorded story: e-commerce stores lessons, ticket booking reuses them.
  await nav(page, "Decision Studio");
  await page
    .getByRole("button", { name: /^Recorded demo/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Skip to result" }).click();
  await page.getByRole("button", { name: "Replay" }).waitFor();
  await nav(page, "Simulation Arena");
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await page.getByRole("button", { name: "Graph", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Inspector" })
    .getByText("Where this run verified them again")
    .waitFor();
  await shoot("story-reuse", { settle: 1500 });

  await page.getByRole("button", { name: "Scene", exact: true }).click();
  await page.keyboard.press("p");
  await page.getByText("to exit").waitFor();
  await shoot("presenter-mode", { settle: 1500 });
  await page.keyboard.press("Escape");

  await page.setViewportSize(tall);
  await nav(page, "Memory Vault");
  await page.getByTestId("vault-constellation").waitFor();
  await page.getByTestId("lesson-node").first().waitFor();
  await shoot("memory-vault", { settle: 2500 });
  await page.setViewportSize(desktop);

  await nav(page, "Intelligence Lab");
  labEvidence = await settledLab(page);
  if (labEvidence === "available") await holdRace(page);
  await shoot("intelligence-lab");

  // The recorded run of a real model, when one is committed: both of its labels, and the check
  // the model never got to pass.
  await nav(page, "Decision Studio");
  const realRun = page.getByRole("button", { name: "Real run" });
  if (await realRun.count()) {
    await realRun.click();
    await page.getByRole("button", { name: "Skip to result" }).click();
    await page.getByRole("button", { name: "Replay" }).waitFor();
    await page
      .getByRole("group", { name: "Story chapters" })
      .getByRole("button", { name: /E-commerce/ })
      .click();
    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    await shoot("real-run", { settle: 1500 });
  }
  await context.close();

  // Phone: same story, no horizontal scrolling anywhere.
  const mobile = await open(browser, phone);
  const shootPhone = shooter(mobile.page);
  await shootPhone("mobile-studio", { settle: 1200 });
  mobileFits &&= await fits(mobile.page);
  await mobile.page
    .getByRole("button", { name: /^Recorded demo/ })
    .first()
    .click();
  await waitForStatus(
    mobile.page,
    /Strategist is revising the plan after a verified failure/,
  );
  await shootPhone("mobile-arena", { settle: 120 });
  mobileFits &&= await fits(mobile.page);
  await mobile.page.getByRole("button", { name: "Skip to result" }).click();
  await mobile.page.getByRole("button", { name: "Replay" }).waitFor();
  await nav(mobile.page, "Battle Room");
  await mobile.page.getByRole("heading", { name: "Round 1" }).waitFor();
  await shootPhone("mobile-battle-room", { settle: 1000 });
  mobileFits &&= await fits(mobile.page);
  await nav(mobile.page, "Memory Vault");
  await mobile.page.getByTestId(/^vault-(constellation|list)$/).waitFor();
  await shootPhone("mobile-memory-vault", { settle: 2000 });
  mobileFits &&= await fits(mobile.page);
  await nav(mobile.page, "Intelligence Lab");
  await settledLab(mobile.page);
  await shootPhone("mobile-intelligence-lab", { settle: 2000 });
  mobileFits &&= await fits(mobile.page);
  await mobile.context.close();

  if (!mobileFits) throw new Error("Mobile layout overflows");
  if (errors.length) throw new Error(errors.join("\n"));
  await writeFile(
    new URL("browser-check.json", evidence),
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        source: "live-browser-against-local-api",
        provider: "scripted",
        run_id: record.id,
        run_status: record.status,
        executed_final_checks: record.final_regression.length,
        final_checks_passed: record.final_regression.filter((r) => r.passed)
          .length,
        intelligence_lab_evidence: labEvidence,
        mobile_no_horizontal_overflow: mobileFits,
        page_errors: errors,
        viewports: { desktop, tall, phone },
        screenshots: taken,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Live UI/API flow and recorded story verified; ${taken.length} screenshots captured.`,
  );
} finally {
  await browser.close();
}
