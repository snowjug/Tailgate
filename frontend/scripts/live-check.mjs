import { chromium } from "@playwright/test";
import { execSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Drives a running Tailgate in a real browser from the Home to the end of a run, then through the
// memory sheet and the Lab, and writes what it saw: which world the rail says (LIVE), every console
// error or warning, every CSP violation, every /api response, the document's security headers,
// the run's id and its final status, each benchmark's verdict, and whether the retired placeholder
// text was on any screen. Used against the nginx edge in front of the API unit (Part 1 of Phase 6)
// and against the public site (the final check).
//
//   node scripts/live-check.mjs --base https://localhost:8443 --insecure --out ../results/...
//   --agents scripted|real   which Agents option to launch (default scripted)
//   --memory off|on|both     the Memory choice, once the Home has the control (default: leave it)
//   --domain ecommerce|ticketing|devops
//   --timeout 120            seconds to wait for the run to finish
//   --restart-after 4        restart the API unit (sudo systemctl restart tailgate-api) this many
//                            seconds after Launch, then Resume the interrupted run in the page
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
const out = resolve(args.get("out") ?? "/tmp/tailgate-live-check");
const agents = args.get("agents") ?? "scripted";
const memory = args.get("memory");
const domain = args.get("domain");
// The names of the worlds in the Home's radio group.
const WORLD = {
  ecommerce: /^E-commerce/,
  ticketing: /^Ticket booking/,
  devops: /^DevOps/,
  banking: /^Banking/,
  logistics: /^Logistics/,
};
if (domain && !(domain in WORLD)) {
  console.error(`--domain must be one of ${Object.keys(WORLD).join(", ")}`);
  process.exit(2);
}
const timeout = Number(args.get("timeout") ?? 120) * 1000;
const restartAfter = args.has("restart-after")
  ? Number(args.get("restart-after"))
  : null;
const viewport = {
  width: Number(args.get("width") ?? 1280),
  height: Number(args.get("height") ?? 720),
};
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport,
  ignoreHTTPSErrors: args.has("insecure"),
});
const page = await context.newPage();
const seen = {
  base,
  agents,
  memory: memory ?? null,
  viewport,
  console: [],
  pageErrors: [],
  cspViolations: [],
  failedRequests: [],
  expectedWhileRestarting: [],
  api: [],
  runIds: [],
  document: null,
  steps: [],
};
// A restart on purpose cuts the stream and makes the proxy answer 503 for a few seconds, which
// Chromium logs as failed loads. Those are listed apart; anything else is still a finding.
const cutByTheRestart = (text) =>
  restartAfter !== null && /Failed to load resource/.test(text);
page.on("console", (message) => {
  if (!["error", "warning"].includes(message.type())) return;
  const entry = { type: message.type(), text: message.text() };
  (cutByTheRestart(entry.text)
    ? seen.expectedWhileRestarting
    : seen.console
  ).push(entry);
});
page.on("pageerror", (error) => seen.pageErrors.push(error.message));
page.on("requestfailed", (request) => {
  const entry = { url: request.url(), failure: request.failure()?.errorText };
  (restartAfter !== null && /\/events/.test(entry.url)
    ? seen.expectedWhileRestarting
    : seen.failedRequests
  ).push(entry);
});
page.on("response", async (response) => {
  const url = new URL(response.url());
  if (!url.pathname.startsWith("/api/")) return;
  seen.api.push({
    method: response.request().method(),
    path: url.pathname.replace(/[0-9a-f]{32}/, "{id}"),
    status: response.status(),
    type: response.headers()["content-type"] ?? "",
  });
  if (
    response.request().method() === "POST" &&
    url.pathname === "/api/runs" &&
    response.status() === 202
  ) {
    const record = await response.json().catch(() => null);
    if (record?.id) seen.runIds.push(record.id);
  }
  if (
    response.request().method() === "POST" &&
    url.pathname === "/api/pairs" &&
    response.status() === 202
  ) {
    const pair = await response.json().catch(() => null);
    if (pair?.pair_id) {
      seen.pairId = pair.pair_id;
      seen.runIds.push(pair.off.id, pair.on.id);
    }
  }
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
  await action();
  seen.steps.push({ name, ms: Date.now() - started });
};
const shot = async (name) =>
  page.screenshot({ path: resolve(out, `${name}.png`), type: "png" });
// What a person reads on a screen: its text, and the names and titles that are announced. The
// placeholder the owner retired may be on none of them.
const placeholder = [];
const audit = async (screen) => {
  const text = await page.evaluate(() => {
    const found = [document.body.innerText];
    document.querySelectorAll("[title],[aria-label]").forEach((node) => {
      for (const name of ["title", "aria-label"]) {
        const value = node.getAttribute(name);
        if (value) found.push(value);
      }
    });
    return found.join("\n");
  });
  if (/\bTBD\b/i.test(text)) placeholder.push(screen);
};

const response = await page.goto(base);
const headers = response.headers();
seen.document = {
  status: response.status(),
  csp: headers["content-security-policy"] ?? null,
  hsts: headers["strict-transport-security"] ?? null,
  nosniff: headers["x-content-type-options"] ?? null,
  referrer: headers["referrer-policy"] ?? null,
  permissions: headers["permissions-policy"] ?? null,
  cache: headers["cache-control"] ?? null,
  protocol: await page.evaluate(
    () => performance.getEntriesByType("navigation")[0]?.nextHopProtocol,
  ),
};
let failed = "";
try {
  await step("home", async () => {
    await page.getByTestId("studio").waitFor({ timeout: 30_000 });
    // Which world this is: the rail says LIVE once the page has met its server.
    const badge = page.getByRole("img", { name: /^LIVE/ }).first();
    await badge.waitFor({ timeout: 30_000 });
    seen.world = {
      name: await badge.getAttribute("aria-label"),
      text: (await badge.innerText()).replace(/\s+/g, " ").trim(),
    };
    await audit("home");
    await shot("1-home");
  });
  seen.home = {
    health: await page.evaluate(async () =>
      (await fetch("/api/health")).json().then((h) => ({
        public_mode: h.public_mode,
        version: h.version,
        memory_mode: h.memory_mode,
        real_provider: h.real_provider,
        visitor: h.visitor,
      })),
    ),
    text: (await page.getByTestId("studio").innerText()).replace(/\s+/g, " "),
  };
  await step("choose", async () => {
    await page.getByRole("radio", { name: "Run", exact: true }).check();
    if (domain)
      await page
        .getByRole("radiogroup", { name: "Choose a world" })
        .getByRole("radio", { name: WORLD[domain] })
        .click();
    await page
      .getByRole("radio", {
        name: agents === "real" ? /Real model/ : "Scripted",
        exact: agents !== "real",
      })
      .check();
    if (memory) {
      const label = { off: "Off", on: "On", both: "Both" }[memory];
      // "Both" carries its cost under the label, so the name is matched by its start.
      await page
        .getByRole("radiogroup", { name: "Memory" })
        .getByRole("radio", { name: new RegExp(`^${label}\\b`) })
        .check();
      seen.memoryLine = (
        await page.locator(".memory-line").first().innerText()
      ).replace(/\s+/g, " ");
    }
  });
  await step("launch", async () => {
    await page.getByRole("button", { name: /^Launch/ }).click();
  });
  await step("finish", async () => {
    if (restartAfter !== null) {
      // A restart mid-run: the stream is cut, the unit comes back, the run is saved as interrupted.
      // The page says the connection was lost (Reconnect) and then that the run was interrupted
      // (Resume); if the unit is back before the page notices, only the second.
      await page.waitForTimeout(restartAfter * 1000);
      execSync("sudo -n systemctl restart tailgate-api", { stdio: "inherit" });
      seen.restarted = true;
      const lost = page
        .getByText("The connection to the backend was lost")
        .first();
      const interrupted = page
        .getByText("The run was interrupted", { exact: true })
        .first();
      await lost.or(interrupted).first().waitFor({ timeout });
      if (await lost.isVisible()) {
        await shot("3-lost");
        seen.lostBanner = true;
        await page.getByRole("button", { name: "Reconnect" }).click();
      }
      await interrupted.waitFor({ timeout });
      await shot("4-interrupted");
      seen.interruptedBanner = (
        await page.locator(".alert").first().innerText()
      ).replace(/\s+/g, " ");
      await page.getByRole("button", { name: "Resume" }).click();
      seen.resumed = true;
    }
    await page
      .getByRole("status")
      .filter({ hasText: /Run complete|Run failed|paused/i })
      .first()
      .waitFor({ timeout });
    if (memory === "both") {
      // The other run of the pair finishes on its own: "What changed" has the pair's numbers once
      // both are over, or says which one failed or was interrupted.
      await page.getByRole("button", { name: "What changed" }).click();
      await page.waitForFunction(
        () => {
          const line = document.querySelector(
            '[data-testid="pair-compare"] [role="status"]',
          );
          return (
            Boolean(line) && !/have to finish/.test(line.textContent ?? "")
          );
        },
        null,
        { timeout },
      );
      // Closed again: the page behind a modal sheet is out of reach of the status lookup below.
      await page.keyboard.press("Escape");
    }
  });
  seen.final = (
    await page
      .getByRole("status")
      .filter({ hasText: /Run complete|Run failed|paused/i })
      .first()
      .innerText()
  ).replace(/\s+/g, " ");
  await shot("2-arena-finished");
  await audit("arena");
  // What the page says changed: the memory state, and the sheet's sentences and numbers.
  await step("what-changed", async () => {
    seen.memoryState = await page
      .getByTestId("memory-state")
      .first()
      .innerText()
      .catch(() => null);
    await page.getByRole("button", { name: "What changed" }).click();
    const sheet = page.getByRole("dialog", { name: "What changed" });
    await sheet.getByTestId("memory-block").waitFor({ timeout: 30_000 });
    seen.changes = (await sheet.innerText()).replace(/[ \t]+/g, " ");
    await shot("5-what-changed");
    await audit("what changed");
    if (memory === "both") {
      seen.pair = await sheet.getByTestId("pair-compare").evaluate((node) => ({
        headline: node.querySelector('[role="status"]')?.textContent ?? "",
        rows: [...node.querySelectorAll("tbody tr")].map((row) =>
          [...row.children].map((cell) => cell.textContent?.trim()),
        ),
      }));
    }
    await page.keyboard.press("Escape");
  });
  // The Lab on this server: the benchmarks it lists and each one's verdict, in words.
  await step("lab", async () => {
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Intelligence Lab", exact: true })
      .click();
    await page
      .locator('.lab:not([data-evidence="loading"])')
      .waitFor({ timeout: 30_000 });
    seen.lab = {
      state: await page.locator(".lab").getAttribute("data-evidence"),
      chips: [],
      verdicts: {},
    };
    const chips = page
      .getByRole("radiogroup", { name: "Benchmark" })
      .getByRole("radio");
    const count = await chips.count();
    for (let index = 0; index < count; index += 1) {
      await chips.nth(index).click();
      await page.waitForTimeout(700);
      const name = (await chips.nth(index).innerText())
        .replace(/\s+/g, " ")
        .trim();
      seen.lab.chips.push(name);
      const lab = (await page.locator(".lab").innerText()).replace(/\s+/g, " ");
      seen.lab.verdicts[name] =
        lab.match(/Memory ON [^.]*?metrics?/)?.[0] ?? null;
      await audit(`lab ${name}`);
    }
    // Back on the newest benchmark, which is the one the Lab opens on.
    if (count) await chips.nth(0).click();
    await page.waitForTimeout(700);
    await shot("6-lab");
  });
  if (!/Run complete/.test(seen.final))
    failed = `the run ended as: ${seen.final}`;
} catch (error) {
  failed = `${error instanceof Error ? error.message : error}`.split("\n")[0];
  await shot("failed").catch(() => undefined);
}
seen.eventStream = seen.api.some((r) => r.type.includes("text/event-stream"));
seen.failed = failed;
seen.placeholder = placeholder;
seen.clean =
  !failed &&
  Boolean(seen.world) &&
  placeholder.length === 0 &&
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
  `${seen.clean ? "OK" : "NOT CLEAN"}: ${seen.final ?? failed} | ${seen.world?.text ?? "no world badge"} | console ${seen.console.length}, page errors ${seen.pageErrors.length}, failed requests ${seen.failedRequests.length}, placeholder on ${placeholder.length} screens, event stream ${seen.eventStream}`,
);
for (const line of seen.console)
  console.log(`  console ${line.type}: ${line.text}`);
for (const line of seen.pageErrors) console.log(`  page error: ${line}`);
for (const line of seen.failedRequests)
  console.log(`  failed: ${line.url} ${line.failure}`);
process.exit(seen.clean ? 0 : 1);
