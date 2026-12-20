import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Drives "Your own case" in a real browser, from the Home to the Case report, against a running
// Tailgate (the nginx edge in front of the unit, or the public site), and writes what it saw: the
// analysis the server stored, the questions and what was answered, the card, the run record as the
// store held it, the Case report as the page showed it and as it downloaded (Markdown), every console
// message, CSP violation and /api response, and whether anything the visitor typed reached the run's
// memory lines or the visitor's bank (a canary word in the case is looked for in both).
//
//   node scripts/live-case.mjs --base https://localhost:8443 --insecure --out ../results/real-test/phase8/x \
//     --text "A hospital bed reservation system ..." --canary Marrowby --agents real --answers 2
//   --text-file path        the case, read from a file instead
//   --agents scripted|real  who reads the case and plays the run (default real)
//   --memory off|on         the Memory choice on the card (default: leave what the card chose)
//   --answers N             pick the first suggested answer of the first N questions (default 0: skip)
//   --canary word           a rare word of the case that no lesson or bank may ever hold
//   --timeout 240           seconds to wait for the run to finish
//   --analysis-only         stop at the card: the case is read and nothing is run
//   --assume "Label=3,Other label=800"
//                           type these numbers into the card's assumption boxes by their label (default:
//                           leave every box as the card shows it, the analyst's proposals included)
//   --resolve 127.0.0.1     reach --base's host name at this address (the public name, through this
//                           machine's own nginx, with its real certificate)
// Exit status 1 when the flow did not reach the report or the page logged an error or a violation.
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
const out = resolve(args.get("out") ?? "/tmp/tailgate-live-case");
const agents = args.get("agents") ?? "real";
const memory = args.get("memory");
const answers = Number(args.get("answers") ?? 0);
const canary = args.get("canary") ?? "";
const timeout = Number(args.get("timeout") ?? 240) * 1000;
const viewport = {
  width: Number(args.get("width") ?? 1280),
  height: Number(args.get("height") ?? 720),
};
let text = args.get("text") ?? "";
if (!text && args.has("text-file")) {
  const { readFile } = await import("node:fs/promises");
  text = (await readFile(resolve(args.get("text-file")), "utf8")).trim();
}
if (!text) {
  console.error("give the case with --text or --text-file");
  process.exit(2);
}
await mkdir(out, { recursive: true });
await writeFile(resolve(out, "case.txt"), `${text}\n`);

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
// With --analysis-only the flow ends at the card: the case is read, and nothing is run.
const analysisOnly = args.has("analysis-only");
const later = analysisOnly ? async () => undefined : step;
const shot = (name) =>
  page.screenshot({
    path: resolve(out, `${name}.jpg`),
    type: "jpeg",
    quality: 82,
  });
const flat = (value) => value.replace(/\s+/g, " ").trim();
const dock = (name) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true })
    .click();

let failed = "";
let analysis = null;
let runId = "";
try {
  await page.goto(base);
  await step("home", async () => {
    await page.getByTestId("studio").waitFor({ timeout: 30_000 });
    const badge = page.getByRole("img", { name: /^LIVE/ }).first();
    await badge.waitFor({ timeout: 30_000 });
    seen.world = flat(await badge.innerText());
    seen.health = await page.evaluate(async () =>
      (await fetch("/api/health")).json().then((h) => ({
        public_mode: h.public_mode,
        version: h.version,
        memory_mode: h.memory_mode,
        real_provider: h.real_provider,
        cases: h.cases,
        visitor: h.visitor,
        quota: h.quota,
      })),
    );
    seen.gates = await page
      .getByRole("radiogroup", { name: "Choose a world" })
      .getByRole("radio")
      .evaluateAll((radios) =>
        radios.map((radio) => radio.getAttribute("aria-label")),
      );
  });

  await step("write", async () => {
    await page.getByRole("radio", { name: /^Your own case/ }).click();
    await page.getByLabel(/Describe your system/).fill(text);
    await page
      .getByRole("radio", {
        name: agents === "real" ? /Real model/ : "Scripted",
        exact: agents !== "real",
      })
      .check();
    seen.privacy = flat(
      await page.locator(".case-composer .launch-note").first().innerText(),
    );
    await shot("1-text");
  });

  await step("analyze", async () => {
    const answered = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/cases/analyze") &&
        response.request().method() === "POST",
      { timeout },
    );
    await page.getByRole("button", { name: /Analyze my case/ }).click();
    const response = await answered;
    seen.analysisStatus = response.status();
    if (response.status() !== 200)
      throw new Error(
        `the reading was refused (${response.status()}): ${await response.text()}`,
      );
    analysis = await response.json();
    await writeFile(
      resolve(out, "analysis.json"),
      `${JSON.stringify(analysis, null, 2)}\n`,
    );
  });

  await step("questions", async () => {
    const region = page.getByRole("region", {
      name: /A few questions|Your case, before/,
    });
    await region.waitFor({ timeout: 30_000 });
    const questions = page.getByRole("region", { name: "A few questions" });
    if (await questions.count()) {
      seen.questions = analysis.questions.map((question) => ({
        question: question.question,
        suggestions: question.suggestions,
      }));
      await shot("2-questions");
      seen.answered = [];
      for (const question of analysis.questions.slice(0, answers)) {
        const chip = questions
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
          name: answers ? /Continue with \d+ answers?/ : "Skip the questions",
        })
        .click();
    }
  });

  await step("card", async () => {
    const card = page.getByRole("region", {
      name: "Your case, before any run",
    });
    await card.waitFor({ timeout: 30_000 });
    if (memory) {
      await card
        .getByRole("radiogroup", { name: "Memory" })
        .getByRole("radio", {
          name: new RegExp(`^${{ off: "Off", on: "On" }[memory]}\\b`),
        })
        .check();
    }
    seen.card = flat(await card.innerText());
    // What the card offered to change, and what each box held when the run was started: the analyst's
    // proposal as it came, or the number typed here.
    const stated = (args.get("assume") ?? "")
      .split(",")
      .map((pair) => pair.split("=").map((part) => part.trim()))
      .filter(([label, value]) => label && value);
    const region = card.getByRole("region", {
      name: "Assumptions you can change",
    });
    if (await region.count()) {
      for (const [label, value] of stated)
        await region
          .getByRole("textbox", { name: label, exact: true })
          .fill(value);
      seen.assumptions = await region
        .locator("li.assume")
        .evaluateAll((items) =>
          items.map((item) => ({
            label: item.querySelector("label")?.textContent ?? "",
            value: item.querySelector("input")?.value ?? "",
            source: item.querySelector(".assume-source")?.textContent ?? "",
            text: item.textContent.replace(/\s+/g, " ").trim(),
          })),
        );
    } else if (stated.length) throw new Error("the card offers no assumptions");
    await shot("3-card");
    if (await region.count()) {
      await region.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await shot("3b-assumptions");
    }
  });

  await later("run", async () => {
    const started = page.waitForResponse(
      (response) =>
        /\/api\/cases\/[0-9a-f]+\/runs$/.test(response.url()) &&
        response.request().method() === "POST",
      { timeout },
    );
    await page
      .getByRole("button", { name: /Start the run|Run the closest simulator/ })
      .click();
    const response = await started;
    seen.runStatus = response.status();
    if (response.status() !== 202)
      throw new Error(
        `the run was refused (${response.status()}): ${await response.text()}`,
      );
    runId = (await response.json()).id;
    seen.runId = runId;
    await page
      .getByRole("status")
      .filter({ hasText: /Run complete|Run failed|paused/i })
      .first()
      .waitFor({ timeout });
    seen.final = flat(
      await page
        .getByRole("status")
        .filter({ hasText: /Run complete|Run failed|paused/i })
        .first()
        .innerText(),
    );
    await shot("4-arena");
  });

  await later("battle", async () => {
    await dock("Battle Room");
    const banner = page.getByTestId("case-banner");
    await banner.waitFor({ timeout: 30_000 });
    seen.banner = flat(await banner.innerText());
    await shot("5-battle");
  });

  await later("report", async () => {
    await dock("Simulation Arena");
    await page
      .getByRole("button", { name: "Case report", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "Case report" });
    await sheet.getByTestId("case-report").waitFor({ timeout: 30_000 });
    await page.waitForTimeout(600);
    seen.report = flat(await sheet.innerText());
    await shot("6-report");
    await sheet.locator("#cr-mapped").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await shot("7-report-levels");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      sheet.getByRole("button", { name: "Download Markdown" }).click(),
    ]);
    seen.download = download.suggestedFilename();
    await download.saveAs(resolve(out, "report.md"));
    await page.keyboard.press("Escape");
  });

  await later("records", async () => {
    const record = await (
      await page.request.get(`${base}/api/runs/${runId}`)
    ).json();
    await writeFile(
      resolve(out, "run.json"),
      `${JSON.stringify(record, null, 2)}\n`,
    );
    const bank = await (
      await page.request.get(`${base}/api/memory/bank`)
    )
      .json()
      .catch(() => null);
    // What the run remembered and what the visitor's bank holds, said by the Verifier: the case's
    // own words may be in neither.
    const memoryLines = JSON.stringify({
      lessons: record.lessons,
      retained: record.retained,
      reflection: record.reflection,
      memory: record.events.filter((event) =>
        ["recalled", "retained", "memory_op"].includes(event.kind),
      ),
      bank,
    }).toLowerCase();
    const words = new Set(
      [canary, ...(args.get("canary-words") ?? "").split(",")]
        .map((word) => word.trim().toLowerCase())
        .filter(Boolean),
    );
    seen.memorySafety = {
      checked: [...words],
      foundInMemoryLines: [...words].filter((word) =>
        memoryLines.includes(word),
      ),
      lessons: record.lessons.length,
      retained: record.retained.length,
      recalled:
        record.events.find((event) => event.kind === "recalled")?.data?.lessons
          ?.length ?? null,
    };
    seen.result = {
      status: record.status,
      source: record.source,
      model: record.model,
      world: record.request.domain,
      rounds: record.rounds.length,
      final_checks: record.final_regression.length,
      final_checks_passed: record.final_regression.filter(
        (result) => result.passed,
      ).length,
      requests: record.requests ?? null,
      errors: record.errors,
    };
  });
} catch (error) {
  failed = `${error instanceof Error ? error.message : error}`.split("\n")[0];
  await shot("failed").catch(() => undefined);
}
seen.finishedAt = new Date().toISOString();
seen.failed = failed;
seen.clean =
  !failed &&
  seen.console.length === 0 &&
  seen.pageErrors.length === 0 &&
  seen.cspViolations.length === 0 &&
  seen.failedRequests.length === 0;
await writeFile(
  resolve(out, "seen.json"),
  `${JSON.stringify(seen, null, 2)}\n`,
);
await browser.close();
console.log(
  `${seen.clean ? "OK" : "NOT CLEAN"}: ${seen.final ?? failed} | analysis ${analysis?.source ?? "none"} (${analysis?.model ?? ""}), world ${seen.result?.world ?? "?"} | console ${seen.console.length}, page errors ${seen.pageErrors.length}, failed requests ${seen.failedRequests.length}`,
);
for (const line of seen.console)
  console.log(`  console ${line.type}: ${line.text}`);
for (const line of seen.pageErrors) console.log(`  page error: ${line}`);
for (const line of seen.failedRequests)
  console.log(`  failed: ${line.url} ${line.failure}`);
process.exit(seen.clean ? 0 : 1);
