import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bannedPatterns } from "./plain-language.mjs";

// The jargon audit (Phase 9, Part 0). It drives every place and state of the product in a real
// browser (the Home, the five worlds, your own case, the Arena running and finished, the Battle
// Room, the Vault, the Lab, refusals, errors and the replay build) and lists every string a person
// can see or hear there: the text on the page, the names and tooltips (title, aria-label,
// placeholder, alt) and the text that is only read aloud. Each string is kept with where it was
// found, so the worklist of docs/PLAIN_LANGUAGE.md is a measurement, not a recollection.
//
//   TAILGATE_URL   the app (default http://127.0.0.1:5173) with a backend behind it. Use a stack of
//                  your own with no model or memory key: every run of this audit is scripted and
//                  costs nothing. It never starts a real-model run.
//   STATIC_URL     the replay build, e.g. http://127.0.0.1:4190/Tailgate/ (optional)
//   AUDIT_OUT      the JSON this writes (default results/demo/phase9-check/jargon-audit.json)
//   AUDIT_VIEW     plain (default) or technical: the view the interface is put in
//   AUDIT_VIEWPORTS  comma list of WxH (default 1280x720,390x844)
//   AUDIT_ONLY     comma list of state-name prefixes to run
//   AUDIT_SECTIONS comma list of sections to run: home, example (Plain only), worlds, case,
//                  recording, configured, refusals, offline, replay (default: all)
//   AUDIT_SEED=1   use the built-in seed list (the first inventory); without it the banned terms
//                  come from docs/PLAIN_LANGUAGE.md and a hit in the Plain view fails the run
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const base = (process.env.TAILGATE_URL ?? "http://127.0.0.1:5173").replace(
  /\/$/,
  "",
);
const replay = process.env.STATIC_URL ?? "";
const out = resolve(
  process.env.AUDIT_OUT ??
    `${repo}/results/demo/phase9-check/jargon-audit.json`,
);
const view = process.env.AUDIT_VIEW ?? "plain";
const only = process.env.AUDIT_ONLY?.split(",").filter(Boolean);
const sections = process.env.AUDIT_SECTIONS?.split(",").filter(Boolean);
const seedMode = process.env.AUDIT_SEED === "1";
const sizes = (process.env.AUDIT_VIEWPORTS ?? "1280x720,390x844")
  .split(",")
  .map((size) => {
    const [width, height] = size.split("x").map(Number);
    return { name: size, width, height };
  });
const LIVE_SITE = "https://tailgate-live.centralindia.cloudapp.azure.com";
const CASE_TEXT =
  "A hospital bed reservation system where two nurses can assign the last free bed at the same moment, and a transfer can be cancelled while an admission is being confirmed.";
const WORLDS = [
  ["ecommerce", /^E-commerce,|^A flash sale/],
  ["ticketing", /^Ticket booking,|^Booking tickets/],
  ["devops", /^DevOps,|^Releasing software/],
  ["banking", /^Banking,|^Moving money/],
  ["logistics", /^Logistics,|^Shipping stock/],
];

// What the first inventory looked for, before the document existed: the seed terms of the brief and
// the shapes of code (a test id, a snake_case name, a version). The gate uses the document instead.
const SEED = [
  ["Strategist", /\bStrategist\b/],
  ["Nemesis", /\bNemesis\b/],
  ["Swarm", /\bSwarm\b/],
  ["Verifier", /\bVerifier\b/],
  ["Hindsight", /\bHindsight\b/],
  ["Historian", /\bHistorian\b/],
  ["bank", /\bbank\b(?!ing| transfer| manager)/],
  ["recall", /\brecall/],
  ["retain", /\bretain/],
  ["lesson", /\blesson/],
  ["observation", /\bobservation/],
  ["regression", /\bregression/],
  ["countermeasure", /\bcountermeasure/],
  ["invariant", /\binvariant/],
  ["idempotency", /\bidempotency/],
  ["dedupe", /\bdedupe/],
  ["atomic", /\batomic/],
  ["reconciliation", /\breconcil/],
  ["state machine", /\bstate[ _]machine/],
  ["failure class", /\bfailure class/],
  ["catalog", /\bcatalog/],
  ["executed checks", /\bexecuted (?:check|test)/],
  ["plan vN", /\bplan v\d/],
  ["round N vM", /\bround \d+ v\d/],
  ["test id", /\b[A-Z]{2}-[A-Z]+(?:-[A-Z]+)+\b/],
  ["snake_case", /\b[a-z]+(?:_[a-z]+)+\b/],
  ["version tag", /\bv\d\b/],
  ["synthetic", /\bsynthetic/],
  ["deterministic", /\bdeterministic/],
  ["scripted", /\bscripted/],
  ["real model", /\breal[- ]model/],
  ["Gemini", /\bGemini\b/],
  ["model id", /\b(?:gemini-[\w.-]+|gpt-oss-\w+)\b/],
  ["quota", /\bquota/],
  ["token", /\btoken/],
  ["seed", /\bseed \d/],
  ["hex id", /\b[0-9a-f]{8,}\b/],
].map(([term, re]) => ({ term, re: new RegExp(re.source, "i") }));

async function patterns() {
  if (seedMode) return SEED;
  const text = await readFile(`${repo}/docs/PLAIN_LANGUAGE.md`, "utf8");
  return bannedPatterns(text);
}

// Everything a person can perceive on the page right now, with where it is.
function readPage() {
  const items = [];
  const names = new Set([
    "main",
    "header",
    "nav",
    "dialog",
    "section",
    "aside",
    "form",
    "details",
  ]);
  const trail = (start) => {
    const trail = [];
    for (let node = start; node && node !== document.body;) {
      const tag = node.tagName.toLowerCase();
      const name =
        node.getAttribute("aria-label") ||
        node.getAttribute("data-testid") ||
        node.getAttribute("role") ||
        "";
      if (name || node.id || names.has(tag))
        trail.unshift(
          `${tag}${node.id ? `#${node.id}` : ""}${name ? `[${name.slice(0, 40)}]` : ""}`,
        );
      if (trail.length >= 3) break;
      node = node.parentElement;
    }
    return trail.join(" > ") || "page";
  };
  const visible = (element) =>
    element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const add = (text, kind, element) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean || !/[\p{L}\p{N}]/u.test(clean)) return;
    items.push({
      text: clean,
      kind,
      where: trail(element),
      technical: Boolean(element.closest("[data-technical], [data-ai-notes]")),
    });
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const element = node.parentElement;
    if (!element || element.closest("script, style, noscript")) continue;
    if (!visible(element)) continue;
    add(
      node.textContent,
      element.closest(".sr-only") ? "read-aloud" : "text",
      element,
    );
  }
  for (const attribute of [
    "title",
    "aria-label",
    "placeholder",
    "alt",
    "aria-description",
  ])
    for (const element of document.querySelectorAll(`[${attribute}]`))
      if (visible(element) && !element.closest("script, style"))
        add(element.getAttribute(attribute), attribute, element);
  add(document.title, "document-title", document.documentElement);
  return items;
}

const problems = [];
const states = [];
let activePatterns = [];

function matchTerms(text) {
  return activePatterns
    .filter(({ re }) => re.test(text))
    .map(({ term }) => term);
}

async function snap(page, name, size, { expand = true } = {}) {
  if (only && !only.some((prefix) => name.startsWith(prefix))) return;
  await page.waitForTimeout(250);
  if (expand) {
    // A "Why?" or any other disclosure is part of what a person can read: open them all, except
    // the technical ones, which are allowed to speak in code.
    await page.evaluate(() => {
      for (const details of document.querySelectorAll(
        "details:not([data-technical]):not([open])",
      ))
        details.open = true;
    });
    for (const button of await page
      .locator('button[data-why][aria-expanded="false"]')
      .all())
      await button.click({ timeout: 1000 }).catch(() => undefined);
    await page.waitForTimeout(150);
  }
  const items = await page.evaluate(readPage);
  const seen = new Set();
  const strings = [];
  for (const item of items) {
    const key = `${item.kind}|${item.technical}|${item.text}|${item.where}`;
    if (seen.has(key)) continue;
    seen.add(key);
    strings.push({
      ...item,
      hits: item.technical ? [] : matchTerms(item.text),
    });
  }
  states.push({ state: name, viewport: size.name, strings });
  const hits = strings.filter((entry) => entry.hits.length).length;
  console.log(
    `  ${size.name} ${name}: ${strings.length} strings, ${hits} with jargon`,
  );
}

async function guarded(label, work) {
  // AUDIT_SECTIONS picks whole sections (home, worlds, case, recording, configured, refusals, offline,
  // replay); the steps inside a section are never skipped on their own.
  const top = /^\d+x\d+ (\w+)$/.exec(label);
  if (top && sections && !sections.includes(top[1])) return;
  try {
    await work();
  } catch (error) {
    problems.push(`${label}: ${String(error.message).split("\n")[0]}`);
    console.log(`  ! ${label}: ${String(error.message).split("\n")[0]}`);
  }
}

const browser = await chromium.launch();

async function open(size, { offline = false, route, url = base, tag } = {}) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
  });
  // The view is remembered by the page; the audit chooses it before any script runs.
  await context.addInitScript((chosen) => {
    try {
      localStorage.setItem("tailgate.view", chosen);
      localStorage.setItem("tailgate.tour", "done");
    } catch {
      // A page without storage keeps its defaults.
    }
  }, view);
  const page = await context.newPage();
  const label = tag ?? size.name;
  page.on("pageerror", (error) =>
    problems.push(`${label}: page error: ${error.message}`),
  );
  page.on("console", (message) => {
    // A refusal the audit stages on purpose is logged by the browser as a failed request.
    if (
      message.type() === "error" &&
      !offline &&
      !(
        (label.includes("refusals") || label.includes("configured")) &&
        /status of [45]\d\d/.test(message.text())
      )
    )
      problems.push(`${label}: console error: ${message.text()}`);
  });
  if (offline) await page.route("**/api/**", (request) => request.abort());
  if (route) await route(page);
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

const lamps = (page) =>
  page
    .getByRole("button", {
      name: /^(System status: Backend connected|Status: Server ready|System status: Backend offline|Status: Server cannot be reached)/,
    })
    .waitFor();

// The dock names a place for what it is for, with the product's name after it in the Plain view.
async function place(page, name) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: new RegExp(`${name}\\)?$`) })
    .click();
  await page.waitForTimeout(1300);
}

const technical = view === "technical";
// What each choice is called in the view the audit is in. "A saved run" must not also match the
// replay's "A saved run of a real AI".
const MODE_NAME = {
  Run: /^One run/,
  Story: /^A two-part story/,
  Recording: /^A saved run(?! of a real)/,
};
const WHO_NAME = {
  Scripted: /^A fixed script/,
  "Real model": /^A real AI/,
};

// The Home's launch controls: how, and who plays, then go. The Plain view keeps the first two under
// Options and the button is called Start.
async function launch(page, mode, agents) {
  if (technical) {
    await page.getByRole("radio", { name: mode, exact: true }).check();
    await page.getByRole("radio", { name: agents, exact: true }).check();
    await page.getByRole("button", { name: /^Launch/ }).click();
    return;
  }
  const options = page.locator("details.options");
  if ((await options.getAttribute("open")) === null)
    await options.locator("summary").click();
  await page.getByRole("radio", { name: MODE_NAME[mode] }).check();
  await page.getByRole("radio", { name: WHO_NAME[agents] }).check();
  await page.getByRole("button", { name: "Start", exact: true }).click();
}

const chooseWorld = (page, pattern) =>
  page
    .getByRole("radiogroup", { name: /^Choose a (world|situation)$/ })
    .getByRole("radio", { name: pattern })
    .click();

// The sheet with the decision's own words: Customize in the builders' view, behind Options in Plain.
async function openDetails(page) {
  if (technical) {
    await page.getByRole("button", { name: /Customize/ }).click();
    return;
  }
  const options = page.locator("details.options");
  if ((await options.getAttribute("open")) === null)
    await options.locator("summary").click();
  await page.getByRole("button", { name: "Edit the details" }).click();
}

// A run is over when the result card (Plain) or the "Run complete" status (Technical) says so.
const finished = (page) =>
  page
    .locator("[data-testid=result-panel]")
    .or(
      page
        .locator("[data-testid=arena-hero] [role=status]")
        .filter({ hasText: /Run complete/ }),
    )
    .first()
    .waitFor({ timeout: 120_000 });

async function skip(page) {
  await page
    .getByRole("button", { name: /^Skip to (result|the end)/ })
    .click({ timeout: 5000 })
    .catch(() => undefined);
  await page.waitForTimeout(1600);
}

// A run the scripted agents play in the world, through the Home: the Arena as it runs and as it
// ends, the inspector, the sheets, the Battle Room and the Vault of that run.
async function playWorld(page, size, world, pattern, { deep }) {
  await place(page, "Decision Studio");
  await chooseWorld(page, pattern);
  await launch(page, "Run", "Scripted");
  await page.waitForTimeout(2200);
  await snap(page, `arena-running-${world}`, size);
  if (!technical && deep) {
    await guarded(`${size.name} story list ${world}`, async () => {
      const story = page.getByRole("button", { name: /^The story so far/ });
      if (await story.count()) await story.click();
      await snap(page, `arena-story-${world}`, size);
    });
    await guarded(`${size.name} who is who ${world}`, async () => {
      await page.getByRole("button", { name: "Who's who" }).click();
      await snap(page, `arena-who-${world}`, size);
      await page.getByRole("button", { name: "Close" }).click();
    });
  }
  await skip(page);
  await finished(page);
  // The head's buttons come first: a snapshot opens every <details>, and on a phone the open card
  // then covers the head.
  if (deep) {
    await guarded(`${size.name} what changed ${world}`, async () => {
      await page
        .getByRole("button", { name: "What changed", exact: true })
        .click();
      await page.getByRole("dialog").waitFor();
      await snap(page, `arena-what-changed-${world}`, size);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    });
  }
  await snap(page, `arena-complete-${world}`, size);
  if (!technical)
    await guarded(`${size.name} whole result ${world}`, async () => {
      await page.getByRole("button", { name: "Read the whole result" }).click();
      await snap(page, `arena-result-open-${world}`, size);
    });
  if (deep) {
    if (technical)
      await guarded(`${size.name} inspect ${world}`, async () => {
        await page
          .getByRole("button", { name: "Inspect", exact: true })
          .click();
        await page.waitForTimeout(600);
        await snap(page, `arena-inspect-${world}`, size);
        await page.locator('[id^="node-test-"]').first().click();
        await page.waitForTimeout(500);
        await snap(page, `arena-inspector-${world}`, size);
        await page.getByRole("button", { name: "Scene", exact: true }).click();
      });
  }
  await place(page, "Battle Room");
  await snap(page, `battle-${world}`, size);
  if (deep && technical)
    await guarded(`${size.name} round sheet ${world}`, async () => {
      await page.getByRole("button", { name: "Details of round 1" }).click();
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(600);
      await snap(page, `battle-sheet-${world}`, size);
      await page.keyboard.press("Escape");
    });
  await place(page, "Memory Vault");
  await snap(page, `vault-after-${world}`, size);
}

async function memoryRoutes(page, health, bank) {
  await page.route("**/api/health", (request) =>
    request.fulfill({ json: health }),
  );
  await page.route("**/api/memory/bank", (request) =>
    request.fulfill({ json: bank }),
  );
}

// A visitor's own bank, as the server answers `?scope=own`: nothing saved yet, or the lessons.
function ownBank(bank, filled) {
  const lessons = filled ? bank.lessons : [];
  return {
    ...bank,
    scope: "own",
    bank_exists: filled,
    lessons,
    visitor: {
      mode: "per-visitor",
      has_bank: filled,
      lessons: lessons.length,
      idle_hours: 24,
    },
  };
}

async function liveFixtures() {
  try {
    const [health, bank] = await Promise.all(
      ["/api/health", "/api/memory/bank"].map(async (path) => {
        const response = await fetch(`${LIVE_SITE}${path}`, {
          signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) throw new Error(`${path} ${response.status}`);
        return response.json();
      }),
    );
    return { health, bank };
  } catch (error) {
    problems.push(
      `The public site's health and bank could not be read: ${error.message}`,
    );
    return null;
  }
}

async function refusal(page, size, code, status, detail, retry) {
  await place(page, "Decision Studio");
  await page.route("**/api/runs", (request) =>
    request.request().method() === "POST"
      ? request.fulfill({
          status,
          headers: retry ? { "retry-after": String(retry) } : {},
          json: { detail, code, retry_after: retry ?? null },
        })
      : request.continue(),
  );
  await launch(page, "Run", "Scripted");
  await page.waitForTimeout(900);
  await snap(page, `refusal-${code}`, size);
  await page.unroute("**/api/runs");
}

activePatterns = await patterns();
console.log(
  `${activePatterns.length} patterns (${seedMode ? "seed list" : "docs/PLAIN_LANGUAGE.md"}), view ${view}`,
);

// A recorded audit can be read again with today's banned list (AUDIT_RESCAN=<file>): the numbers
// that docs/PLAIN_LANGUAGE.md gives for the first audit are measured this way, with the same list
// that the gates enforce, so before and after are counted alike.
if (process.env.AUDIT_RESCAN) {
  const recorded = JSON.parse(
    await readFile(resolve(process.env.AUDIT_RESCAN), "utf8"),
  );
  const distinct = new Map();
  let strings = 0;
  let withJargon = 0;
  for (const state of recorded.states)
    for (const entry of state.strings) {
      if (entry.technical) continue;
      strings += 1;
      const hit = matchTerms(entry.text).length > 0;
      if (hit) withJargon += 1;
      distinct.set(entry.text, hit || distinct.get(entry.text) === true);
    }
  console.log(
    JSON.stringify(
      {
        states: recorded.states.length,
        strings,
        stringsWithJargon: withJargon,
        distinctStrings: distinct.size,
        distinctWithJargon: [...distinct.values()].filter(Boolean).length,
      },
      null,
      1,
    ),
  );
  await browser.close();
  process.exit(0);
}
const fixtures = await liveFixtures();

for (const size of sizes) {
  const wide = size.width >= 900;
  console.log(size.name);

  await guarded(`${size.name} home`, async () => {
    const { context, page } = await open(size);
    await lamps(page, "Backend connected");
    await snap(page, "home", size);
    await guarded("customize", async () => {
      await openDetails(page);
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(500);
      await snap(page, "home-customize", size);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    });
    await guarded("palette", async () => {
      const palette = page.getByRole("button", {
        name: /^Open (the command palette|quick actions)$/,
      });
      // A phone has no keyboard and no button for it.
      if (!(await palette.isVisible())) return;
      await palette.click();
      await page.getByRole("dialog").waitFor();
      await snap(page, "palette", size);
      await page.keyboard.press("Escape");
    });
    await guarded("lamps", async () => {
      await page.getByRole("button", { name: /^(System )?[Ss]tatus/ }).click();
      await page.waitForTimeout(500);
      await snap(page, "lamps-open", size);
      await page.keyboard.press("Escape");
    });
    await place(page, "Intelligence Lab");
    await guarded("lab", async () => {
      await page
        .locator('.lab:not([data-evidence="loading"])')
        .waitFor({ timeout: 20_000 });
      await snap(page, "lab", size);
      const chips = page.locator(".lab-picker [role=radio]");
      const count = await chips.count();
      for (let index = 1; index < count; index++) {
        await chips.nth(index).click();
        await page.waitForTimeout(600);
        await snap(page, `lab-benchmark-${index + 1}`, size);
      }
      await page.getByRole("button", { name: "Data", exact: true }).click();
      await page.getByRole("dialog", { name: "Data" }).waitFor();
      await page.waitForTimeout(700);
      await snap(page, "lab-data", size);
      await page.keyboard.press("Escape");
    });
    await place(page, "Memory Vault");
    await snap(page, "vault-empty", size);
    await place(page, "Simulation Arena");
    await snap(page, "arena-empty", size);
    await place(page, "Battle Room");
    await snap(page, "battle-empty", size);
    await context.close();
  });

  // The example a newcomer is offered first (Plain view only): told in words from its first beat to
  // its result, then the Results screen and the Memory of that run.
  if (!technical)
    await guarded(`${size.name} example`, async () => {
      const { context, page } = await open(size, {
        tag: `${size.name} example`,
      });
      await lamps(page, "Backend connected");
      await page.getByRole("button", { name: /Watch an example/ }).click();
      await page.waitForTimeout(1800);
      await snap(page, "example-start", size);
      await page.waitForTimeout(5000);
      await snap(page, "example-middle", size);
      await guarded("example story list", async () => {
        const story = page.getByRole("button", { name: /^The story so far/ });
        if (await story.count()) await story.click();
        await snap(page, "example-story", size);
      });
      await guarded("example who is who", async () => {
        await page.getByRole("button", { name: "Who's who" }).click();
        await snap(page, "example-who", size);
        await page.getByRole("button", { name: "Close" }).click();
      });
      await skip(page);
      await finished(page);
      await snap(page, "example-complete", size);
      await guarded("example whole result", async () => {
        await page
          .getByRole("button", { name: "Read the whole result" })
          .click();
        await snap(page, "example-result-open", size);
      });
      await place(page, "Battle Room");
      await snap(page, "example-battle", size);
      await place(page, "Memory Vault");
      await snap(page, "example-vault", size);
      await context.close();
    });

  // The five worlds, played by the scripted agents (no model, no memory, nothing spent).
  await guarded(`${size.name} worlds`, async () => {
    const { context, page } = await open(size, { tag: `${size.name} worlds` });
    await lamps(page, "Backend connected");
    const list = wide
      ? WORLDS
      : WORLDS.filter(
          ([world]) => world === "banking" || world === "ecommerce",
        );
    for (const [world, pattern] of list)
      await guarded(`${size.name} world ${world}`, () =>
        playWorld(page, size, world, pattern, {
          deep: world === "ecommerce" || world === "banking",
        }),
      );
    await context.close();
  });

  // Your own case: read by the keyword analyst (no model), run in the closest world, then its report.
  await guarded(`${size.name} case`, async () => {
    const { context, page } = await open(size, { tag: `${size.name} case` });
    await lamps(page, "Backend connected");
    await chooseWorld(page, /^Your own (case|situation)/);
    await snap(page, "case-composer", size);
    if (technical)
      await page.getByRole("radio", { name: "Scripted", exact: true }).check();
    await page.getByRole("textbox").first().fill(CASE_TEXT);
    await page
      .getByRole("button", { name: /^(Analyze my case|Read my case)/ })
      .click();
    const check = page
      .getByRole("button", { name: /^(Check my case|Launch|Run it)/ })
      .first();
    const skipQuestions = page.getByRole("button", {
      name: "Skip the questions",
    });
    await check.or(skipQuestions).first().waitFor({ timeout: 30_000 });
    if (await skipQuestions.count()) {
      await snap(page, "case-questions", size);
      await skipQuestions.click();
    }
    await check.waitFor({ timeout: 30_000 });
    await snap(page, "case-card", size);
    await check.click();
    await page.waitForTimeout(2200);
    await skip(page);
    await finished(page);
    // The report first: a snapshot opens every <details>, which can cover the head on a phone.
    await guarded("case report", async () => {
      await page
        .getByRole("button", { name: "Case report", exact: true })
        .click();
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(700);
      await snap(page, "case-report", size);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    });
    await snap(page, "case-arena-complete", size);
    await place(page, "Battle Room");
    await snap(page, "case-battle", size);
    await context.close();
  });

  // The recorded story (Memory ON, recorded with a real Hindsight bank): the Arena through its
  // beats, the Battle Room with its memory block, and the Vault with its lessons.
  await guarded(`${size.name} recording`, async () => {
    const { context, page } = await open(size, {
      tag: `${size.name} recording`,
    });
    await lamps(page, "Backend connected");
    await launch(page, "Recording", "Scripted");
    // The kill cam lasts a few seconds, about twenty seconds in: it is waited for first, because a
    // snapshot of the page takes long enough to miss it.
    await guarded("kill cam", async () => {
      await page
        .locator('.killcam[data-on="true"] .killcam-reading')
        .waitFor({ timeout: 90_000 });
      await snap(page, "recording-closeup", size);
    });
    await snap(page, "recording-middle", size);
    await skip(page);
    await snap(page, "recording-complete", size);
    await place(page, "Battle Room");
    await snap(page, "recording-battle", size);
    await place(page, "Memory Vault");
    await page.waitForTimeout(800);
    await snap(page, "recording-vault", size);
    await guarded("vault lesson", async () => {
      await page.getByTestId("lesson-node").first().click();
      await page.getByTestId("vault-drawer").waitFor();
      await page.waitForTimeout(700);
      await snap(page, "recording-vault-lesson", size);
      await page.keyboard.press("Escape");
    });
    await place(page, "Decision Studio");
    await snap(page, "home-after-recording", size);
    await context.close();
  });

  // A server with every key: the Home and the Vault with what the public site really holds.
  if (fixtures)
    await guarded(`${size.name} configured`, async () => {
      const { context, page } = await open(size, {
        tag: `${size.name} configured`,
        route: (target) => memoryRoutes(target, fixtures.health, fixtures.bank),
      });
      await lamps(page, "Backend connected");
      await snap(page, "home-configured", size);
      // Forget my data: what it says first, and how each answer is told.
      await guarded("forget my data", async () => {
        for (const [name, status, json] of [
          ["done", 200, { notebook: "deleted", runs: 2, analyses: 1 }],
          ["failed", 200, { notebook: "failed", runs: 1, analyses: 0 }],
          [
            "busy",
            409,
            { detail: "x", code: "run_in_progress", retry_after: null },
          ],
          [
            "limited",
            429,
            { detail: "x", code: "forget_rate_limited", retry_after: 1800 },
          ],
        ]) {
          await page.unroute("**/api/visitor/data");
          await page.route("**/api/visitor/data", (request) =>
            request.fulfill({
              status,
              json,
              headers: status === 429 ? { "retry-after": "1800" } : {},
            }),
          );
          await page.getByRole("button", { name: "Forget my data" }).click();
          await page.getByRole("dialog", { name: "Forget my data" }).waitFor();
          if (name === "done") await snap(page, "forget-ask", size);
          await page.getByRole("button", { name: "Delete my data" }).click();
          await page.waitForTimeout(600);
          await snap(page, `forget-${name}`, size);
          await page.keyboard.press("Escape");
          await page
            .getByRole("dialog", { name: "Forget my data" })
            .waitFor({ state: "hidden" });
        }
      });
      await guarded("customize configured", async () => {
        await openDetails(page);
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(500);
        await snap(page, "home-customize-configured", size);
        await page.keyboard.press("Escape");
      });
      await place(page, "Memory Vault");
      await page.waitForTimeout(2500);
      await snap(page, "vault-configured", size);
      await guarded("configured vault lesson", async () => {
        await page.getByTestId("lesson-node").first().click({ timeout: 8000 });
        await page.getByTestId("vault-drawer").waitFor({ timeout: 8000 });
        await page.waitForTimeout(700);
        await snap(page, "vault-configured-lesson", size);
        await page.keyboard.press("Escape");
      });
      // The visitor's own notebook beside the shared one: first with nothing saved, then with lessons.
      for (const [name, filled] of [
        ["empty", false],
        ["lessons", true],
      ])
        await guarded(`configured vault mine ${name}`, async () => {
          await page.unroute("**/api/memory/bank?scope=own");
          await page.route("**/api/memory/bank?scope=own", (request) =>
            request.fulfill({ json: ownBank(fixtures.bank, filled) }),
          );
          await page.getByRole("button", { name: "Mine", exact: true }).click();
          await page.waitForTimeout(1500);
          await snap(page, `vault-mine-${name}`, size);
          await page
            .getByRole("button", { name: /^(Curated|Shared)$/ })
            .click();
          await page.waitForTimeout(600);
        });
      await context.close();
    });

  // The refusals a visitor can meet when a run starts, in the sentences the page gives them.
  await guarded(`${size.name} refusals`, async () => {
    const { context, page } = await open(size, {
      tag: `${size.name} refusals`,
    });
    await lamps(page, "Backend connected");
    for (const [code, status, detail, retry] of [
      ["real_hourly_limit", 429, "hour limit", 1200],
      ["real_daily_limit", 429, "day limit", 40000],
      ["scripted_hourly_limit", 429, "scripted limit", 600],
      ["real_budget_used", 429, "budget used", 3000],
      ["busy", 503, "busy", 30],
      ["rate_limited", 429, "slow down", 20],
      ["unavailable", 503, "restarting", 5],
      ["body_too_large", 413, "too large", null],
    ])
      await guarded(`${size.name} refusal ${code}`, () =>
        refusal(page, size, code, status, detail, retry),
      );
    await context.close();
  });

  await guarded(`${size.name} offline`, async () => {
    const { context, page } = await open(size, {
      offline: true,
      tag: `${size.name} offline`,
    });
    await lamps(page, "Backend offline");
    await snap(page, "home-offline", size);
    await place(page, "Intelligence Lab");
    await page
      .locator('.lab:not([data-evidence="loading"])')
      .waitFor({ timeout: 20_000 });
    await snap(page, "lab-offline", size);
    await place(page, "Memory Vault");
    await snap(page, "vault-offline", size);
    await context.close();
  });

  if (replay)
    await guarded(`${size.name} replay`, async () => {
      const { context, page } = await open(size, {
        url: replay,
        tag: `${size.name} replay`,
      });
      await page.waitForTimeout(800);
      await snap(page, "replay-home", size);
      await launch(page, "Recording", "Scripted");
      await page.waitForTimeout(3000);
      await snap(page, "replay-arena", size);
      await skip(page);
      await snap(page, "replay-arena-complete", size);
      await place(page, "Battle Room");
      await snap(page, "replay-battle", size);
      await place(page, "Memory Vault");
      await page.waitForTimeout(800);
      await snap(page, "replay-vault", size);
      await place(page, "Intelligence Lab");
      await page
        .locator('.lab:not([data-evidence="loading"])')
        .waitFor({ timeout: 20_000 });
      await snap(page, "replay-lab", size);
      await context.close();
    });
}

await browser.close();

// The report: how many strings, how many speak in code, and which words, where.
const byTerm = new Map();
let total = 0;
let flagged = 0;
for (const state of states)
  for (const entry of state.strings) {
    if (!entry.technical) total += 1;
    if (entry.hits.length) flagged += 1;
    for (const term of entry.hits) {
      const row = byTerm.get(term) ?? {
        term,
        strings: new Set(),
        states: new Set(),
      };
      row.strings.add(entry.text);
      row.states.add(state.state);
      byTerm.set(term, row);
    }
  }
const summary = [...byTerm.values()]
  .map((row) => ({
    term: row.term,
    strings: row.strings.size,
    states: [...row.states],
    examples: [...row.strings].slice(0, 6),
  }))
  .sort((a, b) => b.strings - a.strings);

await mkdir(dirname(out), { recursive: true });
await writeFile(
  out,
  `${JSON.stringify(
    {
      generated: new Date().toISOString(),
      view,
      patterns: seedMode ? "seed list" : "docs/PLAIN_LANGUAGE.md",
      viewports: sizes.map((size) => size.name),
      statesVisited: states.length,
      stringsOutsideTechnicalDetails: total,
      stringsWithJargon: flagged,
      summary,
      problems,
      states,
    },
    null,
    1,
  )}\n`,
);
console.log(
  `\n${states.length} states, ${total} strings outside Technical details, ${flagged} with jargon.`,
);
for (const row of summary.slice(0, 40))
  console.log(`  ${String(row.strings).padStart(4)}  ${row.term}`);
if (problems.length) {
  console.log("\nProblems:");
  for (const problem of problems) console.log(`  - ${problem}`);
}
console.log(`\nWritten to ${out}`);
// In the gate, a banned term in the Plain view is a failure; in the seed inventory it is the finding.
if (!seedMode && view === "plain" && (flagged > 0 || problems.length > 0))
  process.exit(1);
