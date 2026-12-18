import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { RunEvent, RunRecord } from "../src/types";

// Memory Off, On and Both through a mocked backend: the control on the Home, a pair of runs
// streaming at once, and what the page says changed. The events are cut from the committed story
// (results/story); the run without memory is the same record with every memory event removed.
test.use({ reducedMotion: "reduce" });

const OFF_ID = "a".repeat(32);
const ON_ID = "b".repeat(32);
const PAIR_ID = "c".repeat(32);
const MEMORY_EVENTS = ["recalled", "retained", "memory_op"];

const story = JSON.parse(
  readFileSync(
    new URL("../../results/story/ticketing.json", import.meta.url),
    "utf8",
  ),
) as RunRecord;

const without = (events: RunEvent[]) =>
  events
    .filter((event) => !MEMORY_EVENTS.includes(event.kind))
    .map((event, sequence) => ({ ...event, sequence }));

function record(memory: boolean): RunRecord {
  const base: RunRecord = {
    ...story,
    id: memory ? ON_ID : OFF_ID,
    pair_id: PAIR_ID,
    source: "gemini",
    model: "gemini-3.5-flash-lite",
    request: { ...story.request, provider: "gemini", memory },
  };
  return memory
    ? base
    : { ...base, events: without(story.events), lessons: [], retained: [] };
}
const queued = (run: RunRecord): RunRecord => ({
  ...run,
  status: "queued",
  events: [],
  rounds: [],
});
const sse = (events: RunEvent[]) =>
  events
    .map((event) => `id: ${event.sequence}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");

const GEMINI = ["gemini-3.5-flash-lite"];
const QUOTA = {
  provider: "gemini",
  limit: 400,
  used: 40,
  remaining: 360,
  per_minute: 20,
  tokens_per_minute: null,
  wait_seconds: 0,
  as_of: 1797508903,
};
const HEALTH = {
  status: "ok",
  real_model_configured: true,
  real_provider: "gemini",
  memory_configured: true,
  models: GEMINI,
  quota: QUOTA,
  providers: {
    gemini: { configured: true, models: GEMINI, quota: QUOTA },
    groq: { configured: false, models: [], quota: null },
  },
  public_mode: true,
  version: "e2e",
  memory_mode: "per-visitor",
  limits: {
    real_per_hour: 3,
    real_per_day: 8,
    scripted_per_hour: 30,
    real_running: 2,
    real_waiting: 4,
    run_seconds: 900,
    body_bytes: 65536,
    real_run_requests: 10,
    real_reserve_requests: 100,
    retention_days: 14,
    visitor_bank_idle_hours: 24,
  },
  access: { enabled: true, valid: false },
  visitor: {
    real: { hour_left: 3, hour_next: null, day_left: 8, day_next: null },
    scripted: { hour_left: 30, hour_next: null },
  },
};

async function mockBackend(page: Page) {
  const calls = { pairs: [] as unknown[], runs: 0, streams: new Set<string>() };
  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/health", (route) => route.fulfill({ json: HEALTH }));
  await page.route("**/api/memory/bank", (route) =>
    route.fulfill({
      json: { available: false, reason: "Not read in this test." },
    }),
  );
  await page.route("**/api/runs", (route) => {
    calls.runs += 1;
    return route.abort();
  });
  await page.route("**/api/pairs", (route) => {
    calls.pairs.push(route.request().postDataJSON());
    return route.fulfill({
      status: 202,
      json: {
        pair_id: PAIR_ID,
        off: queued(record(false)),
        on: queued(record(true)),
      },
    });
  });
  for (const memory of [false, true]) {
    const run = record(memory);
    await page.route(`**/api/runs/${run.id}`, (route) =>
      route.fulfill({ json: run }),
    );
    await page.route(`**/api/runs/${run.id}/events`, (route) => {
      calls.streams.add(run.id);
      return route.fulfill({
        contentType: "text/event-stream",
        body: sse(run.events),
      });
    });
  }
  return calls;
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type()))
      errors.push(`console ${message.type()}: ${message.text()}`);
  });
  return errors;
}

async function audit(page: Page, name: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const serious = results.violations
    .filter((violation) =>
      ["serious", "critical"].includes(violation.impact ?? ""),
    )
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.nodes
          .slice(0, 3)
          .map((node) => node.target.join(" "))
          .join(" | ")}`,
    );
  expect(serious, `${name}: axe`).toEqual([]);
}

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

const memory = (page: Page) => page.getByRole("radiogroup", { name: "Memory" });
const choice = (page: Page, name: "Off" | "On" | "Both") =>
  memory(page).getByRole("radio", { name: new RegExp(`^${name}\\b`) });

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`Both starts a pair, shows both runs, and says what changed, at ${size.width}px`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    const calls = await mockBackend(page);
    const errors = watchErrors(page);
    await page.goto("/");
    await expect(
      page.getByRole("button", { name: /^System status: Backend connected/ }),
    ).toBeVisible();

    // The control is on the launch bar, On by default, with a line that follows the choice.
    const labels = await memory(page)
      .getByRole("radio")
      .evaluateAll((radios) =>
        radios.map((radio) => radio.closest("label")?.textContent?.trim()),
      );
    expect(labels).toEqual(["Off", "On", "Both about 10–20 requests"]);
    await expect(choice(page, "On")).toBeChecked();
    await expect(page.locator(".memory-line")).toContainText("plus your own");
    await choice(page, "Off").check();
    await expect(page.locator(".memory-line")).toHaveText(
      "Starts blank. Nothing is recalled and nothing is stored.",
    );
    await choice(page, "Both").check();
    await expect(page.locator(".memory-line")).toContainText(
      "One pair of runs, not a benchmark.",
    );
    await audit(page, "Home, Both chosen");
    expect(await fits(page), "Home fits").toBe(true);

    await page.getByRole("button", { name: /^Launch/ }).click();
    await expect.poll(() => calls.pairs.length).toBe(1);
    expect(calls.runs, "a pair is not two separate runs").toBe(0);

    // Both runs are followed at once, and the one on stage says what memory did.
    await expect.poll(() => calls.streams.size).toBe(2);
    await expect(
      page.getByRole("button", { name: "Memory OFF", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Memory ON", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("memory-state").first()).toHaveText(
      "Memory ON, recalled 3, stored 4",
    );

    await page.getByRole("button", { name: "What changed" }).click();
    const sheet = page.getByRole("dialog", { name: "What changed" });
    const compare = sheet.getByTestId("pair-compare");
    await expect(compare.getByRole("status")).toContainText(
      /No difference|Memory ON/,
    );
    await expect(compare).toContainText("One pair of runs, not a benchmark");
    await expect(
      compare
        .locator("tr", {
          has: page.getByRole("rowheader", { name: "Lessons recalled" }),
        })
        .getByRole("cell"),
    ).toHaveText(["0", "3"]);
    await expect(sheet.getByTestId("memory-block")).toContainText(
      "Recalled before round 1",
    );
    await audit(page, "What changed, a pair");
    await page.keyboard.press("Escape");
    expect(await fits(page), "Arena fits").toBe(true);

    // The Battle Room has the same numbers, and each run's own account.
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Battle Room", exact: true })
      .click();
    await expect(page.getByTestId("pair-compare")).toBeVisible();
    await expect(page.getByTestId("memory-block")).toContainText(
      "Recalled before round 1",
    );
    await page.getByRole("button", { name: "Memory OFF", exact: true }).click();
    await expect(page.getByTestId("memory-block")).toContainText(
      "Memory was off for this run: nothing recalled, nothing stored.",
    );
    await expect(page.getByTestId("memory-state").first()).toHaveText(
      "Memory OFF, nothing recalled",
    );
    await audit(page, "Battle Room, a pair");
    expect(await fits(page), "Battle Room fits").toBe(true);

    expect(errors).toEqual([]);
  });
}

test("Off and On start one run each, with the memory flag the choice means", async ({
  page,
}) => {
  const bodies: Record<string, unknown>[] = [];
  await mockBackend(page);
  await page.route("**/api/runs", (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({
      status: 202,
      json: queued(record(bodies.length === 1 ? false : true)),
    });
  });
  await page.goto("/");
  await expect(choice(page, "On")).toBeChecked();
  await choice(page, "Off").check();
  await page.getByRole("button", { name: /^Launch/ }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toMatchObject({ memory: false, provider: "gemini" });
  await expect(
    page.getByRole("button", { name: "What changed" }),
  ).toBeVisible();
  await expect(page.getByTestId("memory-state").first()).toContainText(
    "Memory OFF",
  );
});
