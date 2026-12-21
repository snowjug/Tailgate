import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Drives the Plain interface as a newcomer would, in a real browser with no cookies and no local
// storage, against a running Tailgate (the public site, or the nginx stand-in in front of the unit),
// and writes what it saw: the first screen, the narrator's lines as they came, the Result card, the
// whole result, the Results and Memory pages, the run as the server stored it, the visitor's own
// notebook, every console message, CSP violation and /api response, and what each step took.
//
//   node scripts/live-plain.mjs --flow world --base https://localhost:8443 --insecure \
//     --out ../results/real-test/phase9/flash-sale --situation "A flash sale" --agents real --memory on
//   node scripts/live-plain.mjs --flow case --text-file case.txt --out ../results/real-test/phase9/case
//   --flow world|case       a situation of the five, or your own (default world)
//   --situation "A flash sale"   the card to pick (world flow; default A flash sale)
//   --agents real|scripted  who plays, for a world and for a case (default real: this spends the shared allowance)
//   --memory on|off         Learn from earlier runs, set before Start (default: leave what the page has)
//   --text / --text-file    the case (case flow)
//   --answers N             pick the first suggested answer of the first N questions (default 0: skip)
//   --timeout 360           seconds to wait for the run to finish
//   --resolve 127.0.0.1     reach --base's host name at this address
//   --width 1280 --height 720
// Exit status 1 when the run did not finish or the page logged an error, a warning or a violation.
const args = new Map();
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  if (!argv[i].startsWith("--")) continue;
  const next = argv[i + 1];
  if (next === undefined || next.startsWith("--"))
    args.set(argv[i].slice(2), "1");
  else {
    args.set(argv[i].slice(2), next);
    i += 1;
  }
}
const base = (args.get("base") ?? "http://127.0.0.1:5173").replace(/\/$/, "");
const out = resolve(args.get("out") ?? "/tmp/tailgate-live-plain");
const flow = args.get("flow") ?? "world";
const situation = args.get("situation") ?? "A flash sale";
const agents = args.get("agents") ?? "real";
const memory = args.get("memory");
const answers = Number(args.get("answers") ?? 0);
const timeout = Number(args.get("timeout") ?? 360) * 1000;
const viewport = {
  width: Number(args.get("width") ?? 1280),
  height: Number(args.get("height") ?? 720),
};
let text = args.get("text") ?? "";
if (!text && args.has("text-file"))
  text = (await readFile(resolve(args.get("text-file")), "utf8")).trim();
if (flow === "case" && !text) {
  console.error("give the case with --text or --text-file");
  process.exit(2);
}
await mkdir(out, { recursive: true });
if (flow === "case") await writeFile(resolve(out, "case.txt"), `${text}\n`);

const resolveTo = args.get("resolve");
const browser = await chromium.launch(
  resolveTo
    ? {
        args: [
          `--host-resolver-rules=MAP ${new URL(base).hostname} ${resolveTo}`,
        ],
      }
    : {},
);
const context = await browser.newContext({
  viewport,
  acceptDownloads: true,
  ignoreHTTPSErrors: args.has("insecure"),
});
const page = await context.newPage();
const seen = {
  base,
  flow,
  agents,
  memory: memory ?? null,
  viewport,
  startedAt: new Date().toISOString(),
  console: [],
  pageErrors: [],
  cspViolations: [],
  failedRequests: [],
  api: [],
  steps: [],
  narration: [],
};
page.on("console", (message) => {
  if (["error", "warning"].includes(message.type()))
    seen.console.push({ type: message.type(), text: message.text() });
});
page.on("pageerror", (error) => seen.pageErrors.push(error.message));
page.on("requestfailed", (request) =>
  seen.failedRequests.push({
    url: request.url(),
    failure: request.failure()?.errorText,
  }),
);
page.on("response", (response) => {
  const url = new URL(response.url());
  if (!url.pathname.startsWith("/api/")) return;
  seen.api.push({
    method: response.request().method(),
    path: url.pathname.replace(/[0-9a-f]{32}/, "{id}"),
    status: response.status(),
    type: response.headers()["content-type"] ?? "",
  });
});
await page.addInitScript(() => {
  window.addEventListener("securitypolicyviolation", (event) => {
    console.error(
      `CSP violation: ${event.violatedDirective} blocked ${event.blockedURI}`,
    );
  });
});

const step = async (name, action) => {
  const started = Date.now();
  const value = await action();
  seen.steps.push({ name, ms: Date.now() - started });
  return value;
};
const shot = (name) =>
  page.screenshot({
    path: resolve(out, `${name}.jpg`),
    type: "jpeg",
    quality: 82,
  });
const flat = (value) => value.replace(/\s+/g, " ").trim();
// The words a visitor can read on the screen now, kept beside its picture.
const words = async (name) =>
  writeFile(
    resolve(out, `${name}.txt`),
    `${(await page.evaluate(() => document.body.innerText)).trim()}\n`,
  );
const place = async (name) => {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: new RegExp(`^${name}\\b`) })
    .click();
  await page.waitForTimeout(1500);
};
const health = () =>
  page.evaluate(async () =>
    (await fetch("/api/health")).json().then((h) => ({
      public_mode: h.public_mode,
      version: h.version,
      memory_mode: h.memory_mode,
      real_provider: h.real_provider,
      visitor: h.visitor,
      quota: h.quota,
    })),
  );

// What the page says about where the text goes and how long it is kept (only a public server says it).
const privacyLine = async () =>
  flat(
    await page
      .locator(".launch-note")
      .first()
      .innerText({ timeout: 2000 })
      .catch(() => ""),
  );
// The card's own button: it says so when the closest practice world fits the case only in part.
const checkButton = page.getByRole("button", {
  name: /^Check (my case|it in the nearest practice world anyway)/,
});
let failed = "";
let runId = "";
try {
  await page.goto(base);
  await step("first visit", async () => {
    await page.getByTestId("studio").waitFor({ timeout: 30_000 });
    await page
      .getByRole("button", { name: /^Status: / })
      .waitFor({ timeout: 30_000 });
    seen.tourOffered = await page
      .getByTestId("tour-invite")
      .waitFor({ timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    seen.headline = flat(await page.locator("h1").first().innerText());
    seen.healthBefore = await health();
    await shot("1-first-visit");
    await words("1-first-visit");
    if (seen.tourOffered)
      await page.getByRole("button", { name: "No thanks" }).click();
  });

  if (flow === "world")
    await step("choose and set", async () => {
      await page
        .getByRole("radiogroup", { name: "Choose a situation" })
        .getByRole("radio", { name: new RegExp(`^${situation}`) })
        .click();
      await page.locator("details.options > summary").click();
      await page
        .getByRole("radio", {
          name: agents === "real" ? /^A real AI/ : /^A fixed script/,
        })
        .check();
      const learn = page.getByRole("switch", {
        name: /Learn from earlier runs/,
      });
      if (memory && (await learn.isChecked()) !== (memory === "on"))
        await learn.click();
      seen.memoryOn = await learn.isChecked();
      seen.options = flat(await page.locator("details.options").innerText());
      seen.launchLine = flat(await page.locator(".launch-line").innerText());
      seen.privacyLine = await privacyLine();
      await shot("2-ready");
    });
  else
    await step("write the case", async () => {
      // Who plays and whether Memory learns are set while a world is chosen (the options are not on
      // the page once your own situation is), and they stay: a fixed script reads the case by keyword
      // table and plays the run, and nothing is spent.
      await page.locator("details.options > summary").click();
      await page
        .getByRole("radio", {
          name: agents === "real" ? /^A real AI/ : /^A fixed script/,
        })
        .check();
      const learn = page.getByRole("switch", {
        name: /Learn from earlier runs/,
      });
      if (memory && (await learn.isChecked()) !== (memory === "on"))
        await learn.click();
      seen.memoryOn = await learn.isChecked();
      await page
        .getByRole("radiogroup", { name: "Choose a situation" })
        .getByRole("radio", { name: /^Your own situation/ })
        .click();
      await page.getByRole("textbox").first().fill(text);
      seen.privacyLine = await privacyLine();
      await shot("2-case-written");
    });

  if (flow === "case") {
    let analysis = null;
    await step("read the case", async () => {
      const answered = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/cases/analyze") &&
          response.request().method() === "POST",
        { timeout },
      );
      await page.getByRole("button", { name: /^Read my case/ }).click();
      const response = await answered;
      seen.analysisStatus = response.status();
      if (response.status() !== 200)
        throw new Error(
          `the reading was refused (${response.status()}): ${await response.text()}`,
        );
      analysis = await response.json();
      // The run has not started: a model that read the case when a script was asked for stops it here.
      if (agents === "scripted" && analysis.source === "model")
        throw new Error(
          "a fixed script was asked for, and a model read the case: nothing was run",
        );
      await writeFile(
        resolve(out, "analysis.json"),
        `${JSON.stringify(analysis, null, 2)}\n`,
      );
    });
    await step("questions", async () => {
      const skip = page.getByRole("button", { name: "Skip the questions" });
      await checkButton.or(skip).first().waitFor({ timeout: 30_000 });
      if (await skip.count()) {
        await shot("3-questions");
        await words("3-questions");
        seen.answered = [];
        for (const question of analysis.questions.slice(0, answers)) {
          const chip = page
            .getByRole("group", { name: question.question })
            .getByRole("radio")
            .first();
          await chip.check();
          seen.answered.push({
            question: question.question,
            answer: question.suggestions[0],
          });
        }
        await page
          .getByRole("button", {
            name: answers
              ? /^Continue with \d+ answers?/
              : "Skip the questions",
          })
          .click();
      }
    });
    await step("the card", async () => {
      await checkButton.waitFor({ timeout: 30_000 });
      await shot("4-card");
      await words("4-card");
    });
  }

  const started = page.waitForResponse(
    (response) => {
      const { pathname } = new URL(response.url());
      return (
        response.request().method() === "POST" &&
        (pathname === "/api/runs" ||
          /^\/api\/cases\/[^/]+\/runs$/.test(pathname))
      );
    },
    { timeout: 60_000 },
  );
  started.catch(() => undefined);
  await step("start", async () => {
    await (
      flow === "case" ? checkButton : page.locator("button.launch")
    ).click();
    const response = await started;
    seen.startStatus = response.status();
    const body = await response.json().catch(() => ({}));
    runId = String(body.id ?? "");
    if (response.status() !== 200 && response.status() !== 202)
      throw new Error(
        `the run was refused (${response.status()}): ${JSON.stringify(body)}`,
      );
  });

  await step("watch the story", async () => {
    const began = Date.now();
    let last = "";
    let shots = 0;
    const panel = page.getByTestId("result-panel");
    while (Date.now() - began < timeout) {
      const line = flat(
        await page
          .locator('[data-testid="narrator"] .narrator-text')
          .first()
          .innerText()
          .catch(() => ""),
      );
      if (line && line !== last) {
        seen.narration.push({ seconds: (Date.now() - began) / 1000, line });
        last = line;
        if ([3, 8, 14].includes(seen.narration.length) && shots < 3) {
          shots += 1;
          await shot(`5-story-${shots}`);
        }
      }
      if (await panel.count()) break;
      await page.waitForTimeout(700);
    }
    await panel.waitFor({ timeout: 5000 });
    seen.watchedSeconds = (Date.now() - began) / 1000;
  });

  await step("the result", async () => {
    const panel = page.getByTestId("result-panel");
    await page.waitForTimeout(1500);
    seen.result = flat(await panel.innerText());
    await shot("6-result");
    await page.getByRole("button", { name: "Read the whole result" }).click();
    await page.waitForTimeout(800);
    seen.resultWhole = flat(await panel.innerText());
    await shot("7-result-whole");
    await words("7-result-whole");
  });

  if (flow === "case")
    await step("the case report", async () => {
      await page.getByRole("button", { name: "Read the case report" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor({ timeout: 15_000 });
      await page.waitForTimeout(800);
      seen.report = flat(await dialog.innerText());
      await shot("8-case-report");
      await words("8-case-report");
      await page.keyboard.press("Escape");
    });

  await step("results page", async () => {
    await place("Results");
    await shot("9-results");
    await words("9-results");
  });

  await step("memory page", async () => {
    await place("Memory");
    const mine = page.getByRole("button", { name: /^Mine/ });
    if (await mine.count()) await mine.first().click();
    await page.waitForTimeout(2500);
    await shot("10-memory-mine");
    await words("10-memory-mine");
    seen.ownBank = await page.evaluate(async () => {
      const response = await fetch("/api/memory/bank?scope=own");
      return { status: response.status, body: await response.json() };
    });
    await writeFile(
      resolve(out, "bank-own.json"),
      `${JSON.stringify(seen.ownBank, null, 2)}\n`,
    );
  });

  await step("the lab", async () => {
    await place("Does it work");
    await page
      .locator('.lab:not([data-evidence="loading"])')
      .waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1200);
    await shot("11-lab");
    await words("11-lab");
  });

  await step("the technical view", async () => {
    await page.getByRole("button", { name: "Technical", exact: true }).click();
    await page.waitForTimeout(1000);
    seen.technicalRail = flat(await page.locator("header").first().innerText());
    await shot("12-technical");
  });

  await step("the record", async () => {
    seen.healthAfter = await health();
    if (!runId) return;
    const record = await page.evaluate(async (id) => {
      const response = await fetch(`/api/runs/${id}`);
      return { status: response.status, body: await response.json() };
    }, runId);
    seen.runStatus = record.body.status;
    seen.rounds = record.body.rounds ?? null;
    await writeFile(
      resolve(out, "run.json"),
      `${JSON.stringify(record.body, null, 2)}\n`,
    );
  });
} catch (error) {
  failed = error.message.split("\n")[0];
  await shot("failed").catch(() => undefined);
  await words("failed").catch(() => undefined);
}

seen.runId = runId;
seen.finishedAt = new Date().toISOString();
seen.failed = failed;
await writeFile(
  resolve(out, "seen.json"),
  `${JSON.stringify(seen, null, 2)}\n`,
);
await browser.close();

const problems = [
  failed && `flow stopped: ${failed}`,
  seen.runStatus && seen.runStatus !== "completed" && `run ${seen.runStatus}`,
  seen.console.length && `${seen.console.length} console message(s)`,
  seen.pageErrors.length && `${seen.pageErrors.length} page error(s)`,
  seen.failedRequests.length &&
    `${seen.failedRequests.length} failed request(s)`,
].filter(Boolean);
console.log(
  `${flow}: ${runId || "no run"} ${seen.runStatus ?? ""} ${(seen.watchedSeconds ?? 0).toFixed(0)} s`,
);
if (problems.length) {
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exit(1);
}
