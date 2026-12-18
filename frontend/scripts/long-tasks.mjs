import { chromium } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";

// Plays the recorded story in the Arena at normal speed and reports the main thread's long tasks
// two ways. The browser's PerformanceObserver ("longtask", a task of more than 50 ms) is the wall
// clock: on a machine that is busy with other work it counts the time the task spent waiting for a
// CPU. The trace's thread time for the same tasks (`tdur`) is the CPU the task really used. The gate
// is that no task is longer than 200 ms; the CPU figure is what decides it, the wall-clock figure is
// printed beside the machine's load so the two can be read together.
//   node scripts/long-tasks.mjs
// Needs the app on TAILGATE_URL (default http://127.0.0.1:5173; the built page is steadier).
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const LIMIT = 200;

const folder = await mkdtemp(join(os.tmpdir(), "tailgate-trace-"));
const tracePath = join(folder, "trace.json");
const browser = await chromium.launch();
const page = await (
  await browser.newContext({ viewport: { width: 1280, height: 720 } })
).newPage();
await page.addInitScript(() => {
  window.__tasks = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      window.__tasks.push({
        at: Math.round(entry.startTime),
        ms: Math.round(entry.duration),
      });
  }).observe({ type: "longtask", buffered: true });
});
await page.route("**/api/**", (route) => route.abort());
await page.goto(base);
await page.getByRole("radio", { name: "Recording", exact: true }).check();
await page.getByRole("radio", { name: "Scripted", exact: true }).check();
// Page load is not playback: only tasks after the launch count.
const launched = await page.evaluate(() => performance.now());
await browser.startTracing(page, {
  path: tracePath,
  categories: ["devtools.timeline", "disabled-by-default-devtools.timeline"],
});
await page.getByRole("button", { name: /^Launch/ }).click();
const started = Date.now();
// The story has two chapters; the second one ends with all five executed checks passing.
await page
  .locator("[data-testid=arena-hero] [role=status]")
  .filter({ hasText: "5 of 5 executed checks" })
  .first()
  .waitFor({ timeout: 240_000 });
await page.waitForTimeout(2000);
const seconds = Math.round((Date.now() - started) / 1000);
const observed = (await page.evaluate(() => window.__tasks)).filter(
  (task) => task.at >= launched,
);
await browser.stopTracing();
await browser.close();

const events = JSON.parse(await readFile(tracePath, "utf8")).traceEvents;
await rm(folder, { recursive: true, force: true });
const main = events.find(
  (event) =>
    event.name === "thread_name" && event.args?.name === "CrRendererMain",
);
const tasks = events
  .filter(
    (event) =>
      event.name === "RunTask" &&
      event.ph === "X" &&
      event.pid === main?.pid &&
      event.tid === main?.tid,
  )
  .map((event) => ({
    wall: Math.round(event.dur / 1000),
    cpu: Math.round((event.tdur ?? 0) / 1000),
  }));

const longest = (list, key) =>
  list.reduce((max, item) => Math.max(max, item[key]), 0);
const worstWall = longest(observed, "ms");
const worstCpu = longest(tasks, "cpu");
const load = os.loadavg().map((value) => value.toFixed(2));
console.log(
  `Arena playback, ${seconds} s at 1x, machine load average ${load.join(" ")}`,
);
console.log(
  `  PerformanceObserver, wall clock: ${observed.length} long tasks, longest ${worstWall} ms`,
);
console.log(
  `  main thread, CPU time: ${tasks.length} tasks, longest ${worstCpu} ms, ${tasks.filter((task) => task.cpu > 50).length} over 50 ms (limit ${LIMIT} ms)`,
);
process.exit(worstCpu > LIMIT ? 1 : 0);
