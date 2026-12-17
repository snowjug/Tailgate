import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Regenerates docs/screenshots from the running app (make demo, or make dev + npm run dev).
// Live parts use the scripted provider with Memory OFF, so the persistent Hindsight bank
// is never written to. The story screenshots replay the committed recorded runs.
// CAPTURE_OUT and CAPTURE_EVIDENCE_DIR (absolute paths) redirect the output for dry runs.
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
const phone = { width: 390, height: 844 };
const taken = [];
const errors = [];

const nav = (page, name) =>
  page.getByRole("button", { name, exact: true }).first().click();
const fits = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function open(browser, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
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

// The Lab shows numbers only from server-validated real-model evidence; otherwise every
// cell must read TBD. Either way it must have settled before it is photographed.
async function settledLab(page) {
  await page.locator('.lab:not([data-evidence="loading"])').waitFor();
  const state = await page.locator(".lab").getAttribute("data-evidence");
  if (state === "available") {
    await page.locator(".lab .race-scroll").waitFor();
  } else if (state === "unavailable") {
    if ((await page.getByText("TBD", { exact: true }).count()) !== 14)
      throw new Error("Unmeasured benchmark cells must remain TBD");
  } else throw new Error(`The Lab could not load evidence (${state})`);
  return state;
}

// The paced reveal holds each step for under a second; waiting for the status text and
// shooting at once catches the viewer-visible moment without freezing the app.
const waitForStatus = (page, pattern) =>
  page.waitForFunction(
    (source) =>
      new RegExp(source).test(
        document.querySelector(".status [role=status]")?.textContent ?? "",
      ),
    pattern.source,
  );

// Puts the first failing verifier result at the top of the viewport, under the sticky bar.
const scrollToFailure = (page) =>
  page
    .locator(".test-card.fail")
    .first()
    .evaluate((el) => {
      el.scrollIntoView({ block: "start" });
    });

const browser = await chromium.launch();
let record;
let labEvidence;
let mobileFits = true;
try {
  // Desktop, live run against the real API (scripted agents, Memory OFF).
  const { context, page } = await open(browser, desktop);
  const shoot = shooter(page);
  await shoot("decision-studio");

  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/runs") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Enter the arena" }).click();
  const response = await submitted;
  if (response.status() !== 202) throw new Error("Run submission failed");
  const queued = await response.json();
  await waitForStatus(
    page,
    /Strategist is revising the plan after a verified failure/,
  );
  await shoot("arena-live-status", { settle: 120 });

  await page.getByRole("button", { name: "Skip to result" }).click();
  await waitForStatus(page, /Run complete/);
  await page.getByRole("button", { name: /^Test EC-LOAD-TIMEOUT\./ }).click();
  await page
    .getByRole("complementary", { name: "Inspector" })
    .getByText("Why it failed")
    .waitFor();
  await shoot("simulation-arena");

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
  await page.locator(".test-card.fail").first().waitFor();
  await scrollToFailure(page);
  await shoot("battle-room", { keepScroll: true });

  // Desktop, the recorded story: e-commerce stores lessons, ticket booking reuses them.
  await page
    .getByRole("button", { name: "Recorded demo", exact: true })
    .click();
  await page.getByRole("button", { name: "Skip to result" }).click();
  await waitForStatus(page, /Run complete/);
  await page.getByRole("button", { name: "Replay the story" }).waitFor();
  await nav(page, "Simulation Arena");
  await page.getByText("Where this run verified them again").waitFor();
  await shoot("story-reuse");
  await nav(page, "Memory Vault");
  await page.locator("article.memory-card").first().waitFor();
  await page.locator(".transfer-link").first().waitFor();
  await shoot("memory-vault");
  await nav(page, "Intelligence Lab");
  labEvidence = await settledLab(page);
  await shoot("intelligence-lab");
  await context.close();

  // Phone: same story, no horizontal scrolling anywhere.
  const mobile = await open(browser, phone);
  const shootPhone = shooter(mobile.page);
  await shootPhone("mobile-studio");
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
  await mobile.page.getByRole("button", { name: "Replay the story" }).waitFor();
  await nav(mobile.page, "Battle Room");
  await mobile.page.locator(".test-card.fail").first().waitFor();
  await scrollToFailure(mobile.page);
  await shootPhone("mobile-battle-room", { keepScroll: true });
  mobileFits &&= await fits(mobile.page);
  await nav(mobile.page, "Memory Vault");
  await mobile.page.locator("article.memory-card").first().waitFor();
  await shootPhone("mobile-memory-vault");
  mobileFits &&= await fits(mobile.page);
  await nav(mobile.page, "Intelligence Lab");
  await settledLab(mobile.page);
  await shootPhone("mobile-intelligence-lab");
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
        viewports: { desktop, phone },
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
