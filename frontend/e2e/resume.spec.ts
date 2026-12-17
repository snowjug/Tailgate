import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { RunEvent, RunRecord } from "../src/types";

// Reduced motion shows every event at once, so the test does not wait out the cinematic pacing.
test.use({
  viewport: { width: 1280, height: 720 },
  reducedMotion: "reduce",
});

// A real-model run that the Groq free tier pauses, then Resume. The backend is mocked: the events
// are cut from the committed story record (results/story) with only the pause added. The pause and
// resume themselves run against the real API in tests/test_api.py; this checks what the viewer sees.

const ID = "paused-run";
const TOO_SOON =
  "The Groq free tier needs about 3 h 12 min before the next request. Nothing was lost: resume then.";

const story = JSON.parse(
  readFileSync(
    new URL("../../results/story/ecommerce.json", import.meta.url),
    "utf8",
  ),
) as RunRecord;

const renumber = (events: RunEvent[]): RunEvent[] =>
  events.map((event, sequence) => ({ ...event, sequence }));
const marker = (kind: string, data: Record<string, unknown>): RunEvent => ({
  sequence: 0,
  kind,
  timestamp: new Date().toISOString(),
  data,
});

const cut = story.events.findIndex(
  (event) => event.kind === "attack" && event.data.round === 2,
);
const pause = marker("paused", {
  reason: "quota",
  wait_seconds: 11520,
  message: "Groq daily request limit reached.",
  rounds_done: 1,
});
const stoppedEvents = renumber([...story.events.slice(0, cut), pause]);
const finishedEvents = renumber([
  ...story.events.slice(0, cut),
  pause,
  marker("resumed", { rounds_done: 1 }),
  ...story.events.slice(cut),
]);

const live = (change: Partial<RunRecord>): RunRecord => ({
  ...story,
  id: ID,
  source: "groq",
  model: "openai/gpt-oss-120b",
  request: { ...story.request, provider: "groq" },
  ...change,
});
const unfinished = {
  rounds: story.rounds.slice(0, 1),
  retained: [],
  lessons: [],
  final_regression: [],
  final_strategy: null,
  report: {},
};
const stopped = live({
  ...unfinished,
  status: "interrupted",
  events: stoppedEvents,
});
const finished = live({ status: "completed", events: finishedEvents });

const sse = (events: RunEvent[]) =>
  events
    .map((event) => `id: ${event.sequence}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");

async function mockBackend(page: Page) {
  const calls = { resume: 0, streams: 0 };
  let resumed = false;
  // Anything not mocked below fails fast instead of reaching a preview server.
  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        real_model_configured: true,
        memory_configured: true,
        models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
        quota: null,
      },
    }),
  );
  await page.route("**/api/runs", (route) =>
    route.fulfill({
      status: 202,
      json: live({
        ...unfinished,
        status: "queued",
        events: [],
        rounds: [],
      }),
    }),
  );
  await page.route(`**/api/runs/${ID}`, (route) =>
    route.fulfill({ json: resumed ? finished : stopped }),
  );
  await page.route(`**/api/runs/${ID}/events`, (route) => {
    calls.streams += 1;
    return route.fulfill({
      contentType: "text/event-stream",
      body: sse(resumed ? finishedEvents : stoppedEvents),
    });
  });
  await page.route(`**/api/runs/${ID}/resume`, (route) => {
    calls.resume += 1;
    if (calls.resume === 1)
      return route.fulfill({
        status: 429,
        headers: { "Retry-After": "11520" },
        json: { detail: TOO_SOON },
      });
    resumed = true;
    return route.fulfill({
      status: 202,
      json: { ...stopped, status: "queued" },
    });
  });
  return calls;
}

test("a free-tier pause is calm and can be resumed to completion", async ({
  page,
}) => {
  const calls = await mockBackend(page);
  await page.goto("/");
  await page.getByRole("radio", { name: /Real model/ }).check();
  await page.getByRole("button", { name: /Launch/ }).click();

  const paused = page.locator(".alert.info");
  await expect(paused).toContainText("Paused for the Groq free tier");
  await expect(paused).toContainText(/from about \d{2}:\d{2}/);
  await expect(page.getByRole("alert")).toHaveCount(0);

  const audit = await new AxeBuilder({ page })
    .include(".alert")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    audit.violations
      .filter((item) => ["serious", "critical"].includes(item.impact ?? ""))
      .map((item) => item.id),
  ).toEqual([]);

  // Too soon: the backend refuses, and says so where the button is.
  const resume = page.getByRole("button", { name: "Resume" });
  await resume.click();
  await expect(page.getByText(/needs about 3 h 12 min/)).toBeVisible();
  await expect(resume).toBeEnabled();
  expect(calls.resume).toBe(1);

  await resume.click();
  await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(0);
  await expect(page.getByText(/Run complete/).first()).toBeVisible();
  expect(calls.resume).toBe(2);
  // The run was followed again after the resume: once before it, once after.
  expect(calls.streams).toBe(2);
});
