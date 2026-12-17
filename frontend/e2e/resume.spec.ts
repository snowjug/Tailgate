import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { RunEvent, RunRecord } from "../src/types";

// Reduced motion shows every event at once, so the test does not wait out the cinematic pacing.
test.use({
  viewport: { width: 1280, height: 720 },
  reducedMotion: "reduce",
});

// A real-model run that its provider's limits pause, then Resume. The backend is mocked: the events
// are cut from the committed story record (results/story) with only the pause added. The pause and
// resume themselves run against the real API in tests/test_api.py and tests/test_api_gemini.py; this
// checks what the viewer sees, in each provider's own words.

const ID = "paused-run";

interface Variant {
  provider: "groq" | "gemini";
  model: string;
  health: Record<string, unknown>;
  // The words of the backend's 429 when the limit has not passed yet, and of the pause event.
  tooSoon: string;
  tooSoonShown: RegExp;
  message: string;
  paused: string;
}

const VARIANTS: Variant[] = [
  {
    provider: "groq",
    model: "openai/gpt-oss-120b",
    health: {
      status: "ok",
      real_model_configured: true,
      memory_configured: true,
      models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
      quota: null,
    },
    tooSoon:
      "The Groq free tier needs about 3 h 12 min before the next request. Nothing was lost: resume then.",
    tooSoonShown: /needs about 3 h 12 min/,
    message: "Groq daily request limit reached.",
    paused: "Paused for the Groq free tier",
  },
  {
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    health: {
      status: "ok",
      real_model_configured: true,
      real_provider: "gemini",
      memory_configured: true,
      models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
      quota: null,
      providers: {
        gemini: {
          configured: true,
          models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
          quota: null,
        },
        groq: { configured: false, models: [], quota: null },
      },
    },
    tooSoon:
      "The Gemini request limit needs about 3h12m0s before the next request. Nothing was lost: resume then.",
    tooSoonShown: /Gemini request limit needs about 3h12m0s/,
    message:
      "gemini-3.5-flash-lite: Nemesis Gemini request limit reached (daily cap of 400 requests); about 3h12m0s until the next request is possible",
    paused: "Paused at the Gemini request limit",
  },
];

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
const unfinished = {
  rounds: story.rounds.slice(0, 1),
  retained: [],
  lessons: [],
  final_regression: [],
  final_strategy: null,
  report: {},
};

const sse = (events: RunEvent[]) =>
  events
    .map((event) => `id: ${event.sequence}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");

// The recorded story, played by `variant`'s provider and stopped by its limit before round two.
function recordsFor(variant: Variant) {
  const live = (change: Partial<RunRecord>): RunRecord => ({
    ...story,
    id: ID,
    source: variant.provider,
    model: variant.model,
    request: { ...story.request, provider: variant.provider },
    ...change,
  });
  const pause = marker("paused", {
    reason: "quota",
    wait_seconds: 11520,
    message: variant.message,
    rounds_done: 1,
  });
  const stoppedEvents = renumber([...story.events.slice(0, cut), pause]);
  const finishedEvents = renumber([
    ...story.events.slice(0, cut),
    pause,
    marker("resumed", { rounds_done: 1 }),
    ...story.events.slice(cut),
  ]);
  return {
    live,
    stoppedEvents,
    finishedEvents,
    stopped: live({
      ...unfinished,
      status: "interrupted",
      events: stoppedEvents,
    }),
    finished: live({ status: "completed", events: finishedEvents }),
  };
}

async function mockBackend(page: Page, variant: Variant) {
  const { live, stopped, finished, stoppedEvents, finishedEvents } =
    recordsFor(variant);
  const calls = { resume: 0, streams: 0, created: [] as unknown[] };
  let resumed = false;
  // Anything not mocked below fails fast instead of reaching a preview server.
  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: variant.health }),
  );
  await page.route("**/api/runs", (route) => {
    calls.created.push(route.request().postDataJSON());
    return route.fulfill({
      status: 202,
      json: live({
        ...unfinished,
        status: "queued",
        events: [],
        rounds: [],
      }),
    });
  });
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
        json: { detail: variant.tooSoon },
      });
    resumed = true;
    return route.fulfill({
      status: 202,
      json: { ...stopped, status: "queued" },
    });
  });
  return calls;
}

for (const variant of VARIANTS)
  test(`a ${variant.provider} limit pause is calm and can be resumed to completion`, async ({
    page,
  }) => {
    const calls = await mockBackend(page, variant);
    await page.goto("/");
    await page.getByRole("radio", { name: /Real model/ }).check();
    await page.getByRole("button", { name: /Launch/ }).click();
    expect(calls.created).toHaveLength(1);
    expect(calls.created[0]).toMatchObject({
      provider: variant.provider,
      swarm: false,
    });

    const paused = page.locator(".alert.info");
    await expect(paused).toContainText(variant.paused);
    await expect(paused).toContainText(/from about \d{2}:\d{2}/);
    if (variant.provider === "gemini")
      await expect(paused).not.toContainText("free tier");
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
    await expect(page.getByText(variant.tooSoonShown)).toBeVisible();
    await expect(resume).toBeEnabled();
    expect(calls.resume).toBe(1);

    await resume.click();
    await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(0);
    await expect(page.getByText(/Run complete/).first()).toBeVisible();
    expect(calls.resume).toBe(2);
    // The run was followed again after the resume: once before it, once after.
    expect(calls.streams).toBe(2);
  });
