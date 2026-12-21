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
const phone = { width: 390, height: 844 };
const taken = [];
const errors = [];

// A case of the visitor's own, as the pictures of "Your own case" use it. The scripted analyst (a
// keyword table: no model, nothing spent) reads it as ticket-booking-like, with a double
// allocation and a cancellation race.
const CASE_TEXT =
  "A hospital bed reservation system where two nurses can assign the last free bed at the same moment, and a transfer can be cancelled while an admission is being confirmed.";

// The dock is a navigation landmark whose buttons carry the places' long names.
const nav = (page, name) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true })
    .click();
const fits = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

// The Home's launch bar: choose how the run is played, then launch it. The recording is the
// saved story played by the scripted agents: nothing is computed and nothing is spent.
async function playRecording(page) {
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
}

// The view the pictures are taken in: the builders' names (the screenshots of the README's Technical
// sections) unless CAPTURE_VIEW says plain. The first-visit tour is out of the way in both.
const view = process.env.CAPTURE_VIEW === "plain" ? "plain" : "technical";

async function open(browser, viewport) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((chosen) => {
    try {
      localStorage.setItem("tailgate.view", chosen);
      localStorage.setItem("tailgate.tour", "done");
    } catch {
      // A page without storage keeps its defaults.
    }
  }, view);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  await page.goto(base);
  await page
    .getByRole("button", { name: /^System status: Backend connected/ })
    .waitFor();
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
// A benchmark can have three rounds or five, so "last" is the race's own total.
const raceAtEnd = () => {
  const race = document.querySelector(".race-scroll");
  const total = race?.getAttribute("data-total");
  return Boolean(total) && total !== "0" && race.dataset.shown === total;
};
async function holdRace(page) {
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.waitForFunction(raceAtEnd, null, { timeout: 20_000 });
    await page.getByRole("button", { name: "Pause" }).click();
    await page.mouse.move(640, 24);
    await page.waitForTimeout(400);
    if (await page.evaluate(raceAtEnd)) return;
    await page.getByRole("button", { name: "Play", exact: true }).click();
  }
  throw new Error("Could not hold the Lab race on its last round");
}

const browser = await chromium.launch();
let record;
let caseRecord;
let labEvidence;
let mobileFits = true;
try {
  // Desktop, live run against the real API (scripted agents, Memory OFF).
  const { context, page } = await open(browser, desktop);
  const shoot = shooter(page);
  await shoot("decision-studio", { settle: 1200 });

  // The Home opens on the real model, with Memory ON, when the server has them; the capture plays
  // the scripted agents with Memory OFF, so the persistent bank is never written to.
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page
    .getByRole("radiogroup", { name: "Memory" })
    .getByRole("radio", { name: "Off", exact: true })
    .check();
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/runs") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /^Launch/ }).click();
  const response = await submitted;
  if (response.status() !== 202) throw new Error("Run submission failed");
  const queued = await response.json();
  // The kill cam: the camera moves in on the broken shield and the measured number counts up.
  await page
    .locator('.killcam[data-on="true"] .killcam-reading')
    .waitFor({ timeout: 60_000 });
  await shoot("arena-killcam", { settle: 1000 });

  await page.getByRole("button", { name: "Skip to result" }).click();
  await waitForStatus(page, /Run complete/);
  await shoot("simulation-arena", { settle: 1500 });

  // The run as it was saved: this one record is what the evidence file below keeps.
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

  // The Strategist revising plan v1 after the first proved failure: scrub to that event rather
  // than race the paced playback, give the camera its second to settle on the Strategist, then
  // return to the end of the run.
  const scrubber = page.getByRole("slider", { name: "Scrub through the run" });
  const revising = record.events.findIndex(
    (event) => event.kind === "revision",
  );
  if (revising < 0) throw new Error("The run has no revision event");
  await scrubber.fill(String(revising + 1));
  await shoot("arena-attack", { settle: 1300 });
  await scrubber.fill(String(record.events.length));
  await waitForStatus(page, /Run complete/);

  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page
    .getByRole("complementary", { name: "Inspector" })
    .getByText("Why it failed")
    .waitFor();
  await shoot("arena-inspect", { settle: 800 });

  await nav(page, "Battle Room");
  await page.getByRole("heading", { name: "Round 1", exact: true }).waitFor();
  await shoot("battle-room", { settle: 1000 });
  await page.getByRole("button", { name: "Details of round 1" }).click();
  await page.getByRole("dialog", { name: "Round 1 in full" }).waitFor();
  await shoot("battle-details", { settle: 900 });
  await page.keyboard.press("Escape");

  // The fourth and fifth worlds: one scripted run of each (Memory OFF), photographed in the Battle
  // Room, which names what the Verifier counted in the world's own words. Each run's record is kept.
  for (const [world, picture, counted] of [
    ["Banking", "world-banking", /Ledger postings made/],
    ["Logistics", "world-logistics", /Shipments created/],
  ]) {
    await nav(page, "Decision Studio");
    await page.getByRole("radio", { name: new RegExp(`^${world}`) }).click();
    await page.getByRole("radio", { name: "Scripted", exact: true }).check();
    await page
      .getByRole("radiogroup", { name: "Memory" })
      .getByRole("radio", { name: "Off", exact: true })
      .check();
    const started = page.waitForResponse(
      (reply) =>
        reply.url().endsWith("/api/runs") &&
        reply.request().method() === "POST",
    );
    await page.getByRole("button", { name: /^Launch/ }).click();
    const worldRun = await (await started).json();
    await page.getByRole("button", { name: "Skip to result" }).click();
    await waitForStatus(page, /Run complete/);
    const saved = await (
      await page.request.get(`${base}/api/runs/${worldRun.id}`)
    ).json();
    if (
      saved.status !== "completed" ||
      saved.source !== "scripted" ||
      saved.request.domain !== world.toLowerCase() ||
      saved.errors.length ||
      !saved.final_regression.every(
        (result) => result.executed && result.passed,
      )
    )
      throw new Error(`The ${world} run did not satisfy executable checks`);
    await writeFile(
      new URL(`${picture}.json`, evidence),
      JSON.stringify(saved, null, 2) + "\n",
    );
    await nav(page, "Battle Room");
    await page.getByRole("heading", { name: "Round 1", exact: true }).waitFor();
    await page.getByText(counted).first().waitFor();
    await shoot(picture, { settle: 1000 });
  }

  // Your own case: its gate, its reading by the scripted analyst, the questions and the card
  // before any run, a scripted run of the closest world with Memory OFF (the persistent bank is never
  // written to), and the Case report built from that run's own events.
  await nav(page, "Decision Studio");
  await page.getByRole("radio", { name: /^Your own case/ }).click();
  await page.getByLabel(/Describe your system/).fill(CASE_TEXT);
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await shoot("your-own-case", { settle: 900 });
  await page.getByRole("button", { name: /Analyze my case/ }).click();
  await page.getByRole("region", { name: "A few questions" }).waitFor();
  await shoot("case-questions", { settle: 900 });
  await page.getByRole("button", { name: "Skip the questions" }).click();
  const card = page.getByRole("region", { name: "Your case, before any run" });
  await card.waitFor();
  await card
    .getByRole("radiogroup", { name: "Memory" })
    .getByRole("radio", { name: "Off", exact: true })
    .check();
  await shoot("case-card", { settle: 900 });
  // The numbers a visitor may restate: the scripted reading offers the one its double-allocation test
  // uses. 12 actors at once is what the run is then asked for, and what the report names.
  const assumptions = card.getByRole("region", {
    name: "Assumptions you can change",
  });
  await assumptions
    .getByRole("textbox", { name: "Concurrent actors" })
    .fill("12");
  await assumptions.scrollIntoViewIfNeeded();
  await shoot("case-assumptions", { keepScroll: true, settle: 900 });
  const caseSubmitted = page.waitForResponse(
    (response) =>
      /\/api\/cases\/[0-9a-f]+\/runs$/.test(response.url()) &&
      response.request().method() === "POST",
  );
  await card
    .getByRole("button", { name: /Start the run|Run the closest simulator/ })
    .click();
  const caseResponse = await caseSubmitted;
  if (caseResponse.status() !== 202)
    throw new Error("The case run submission failed");
  const caseQueued = await caseResponse.json();
  await page.getByRole("button", { name: "Skip to result" }).click();
  await waitForStatus(page, /Run complete/);
  caseRecord = await (
    await page.request.get(`${base}/api/runs/${caseQueued.id}`)
  ).json();
  if (
    caseRecord.status !== "completed" ||
    caseRecord.source !== "scripted" ||
    !caseRecord.case ||
    caseRecord.errors.length ||
    !caseRecord.final_regression.every(
      (result) => result.executed && result.passed,
    ) ||
    // The number typed on the card is the number the Verifier ran the double-allocation test with.
    JSON.stringify(
      caseRecord.case.assumptions.map((item) => [item.knob, item.value]),
    ) !== JSON.stringify([["concurrency", 12]]) ||
    !caseRecord.final_regression.some(
      (result) =>
        result.test_id === "TK-DUP-ALLOCATION" &&
        result.assumptions?.concurrency === 12 &&
        result.evidence.customers === 12,
    )
  )
    throw new Error("Live scripted case run did not satisfy executable checks");
  await writeFile(
    new URL("case-run.json", evidence),
    JSON.stringify(caseRecord, null, 2) + "\n",
  );
  await page.getByRole("button", { name: "Case report", exact: true }).click();
  const caseReport = page.getByRole("dialog", { name: "Case report" });
  await caseReport.waitFor();
  await shoot("case-report", { settle: 1200 });
  await caseReport.locator("#cr-mapped").scrollIntoViewIfNeeded();
  await shoot("case-report-levels", { keepScroll: true, settle: 900 });
  await page.keyboard.press("Escape");

  // Desktop, the recorded story: e-commerce stores lessons, ticket booking reuses them.
  await nav(page, "Decision Studio");
  await page.getByRole("button", { name: /Customize/ }).click();
  await page.getByRole("dialog").waitFor();
  await shoot("studio-customize", { settle: 900 });
  await page.keyboard.press("Escape");
  await playRecording(page);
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

  // What the recorded run's memory changed: the lessons it recalled, whether the Verifier ran the
  // same failure class again, and what the run stored.
  await page.getByRole("button", { name: /What changed/ }).click();
  await page.getByRole("dialog", { name: "What changed" }).waitFor();
  await shoot("what-changed", { settle: 1000 });
  await page.keyboard.press("Escape");

  await nav(page, "Memory Vault");
  await page.getByTestId("vault-constellation").waitFor();
  await page.getByTestId("lesson-node").first().waitFor();
  await shoot("memory-vault", { settle: 2500 });
  await page.getByTestId("lesson-node").first().click();
  await page.getByTestId("vault-drawer").waitFor();
  await shoot("memory-vault-details", { settle: 1200 });
  await page.keyboard.press("Escape");

  await nav(page, "Intelligence Lab");
  labEvidence = await settledLab(page);
  if (labEvidence === "available") await holdRace(page);
  await shoot("intelligence-lab");

  // The recorded run of a real model, when one is committed: both of its labels, and the check
  // the model never got to pass.
  await nav(page, "Decision Studio");
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  const realAgents = page.getByRole("radio", { name: "Recorded real model" });
  if (await realAgents.isEnabled()) {
    await realAgents.check();
    await page.getByRole("button", { name: /^Launch/ }).click();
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
  // Your own case on a phone: the card before any run, then back to the gates.
  await mobile.page.getByRole("radio", { name: /^Your own case/ }).click();
  await mobile.page.getByLabel(/Describe your system/).fill(CASE_TEXT);
  await mobile.page
    .getByRole("radio", { name: "Scripted", exact: true })
    .check();
  await mobile.page.getByRole("button", { name: /Analyze my case/ }).click();
  await mobile.page.getByRole("region", { name: "A few questions" }).waitFor();
  await mobile.page.getByRole("button", { name: "Skip the questions" }).click();
  await mobile.page
    .getByRole("region", { name: "Your case, before any run" })
    .waitFor();
  await shootPhone("mobile-case-card", { settle: 900 });
  mobileFits &&= await fits(mobile.page);
  await mobile.page
    .getByRole("button", { name: "Pick a world instead" })
    .click();
  await mobile.page.getByRole("button", { name: /^Launch/ }).waitFor();
  await playRecording(mobile.page);
  await waitForStatus(
    mobile.page,
    /Strategist is revising the plan after a verified failure/,
  );
  await shootPhone("mobile-arena", { settle: 1300 });
  mobileFits &&= await fits(mobile.page);
  await mobile.page.getByRole("button", { name: "Skip to result" }).click();
  await mobile.page.getByRole("button", { name: "Replay" }).waitFor();
  await nav(mobile.page, "Battle Room");
  await mobile.page
    .getByRole("heading", { name: "Round 1", exact: true })
    .waitFor();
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
        case_run_id: caseRecord.id,
        case_run_status: caseRecord.status,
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
