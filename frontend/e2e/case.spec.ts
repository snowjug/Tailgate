import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type {
  AssumptionOffer,
  CaseAnalysis,
  CaseAssumption,
  CaseContext,
  Provider,
  RunEvent,
  RunRecord,
  TestResult,
} from "../src/types";

// Your own case through a mocked backend: its gate, the reading, the optional questions,
// the card before any run, the run in the closest world, the Case report and its Markdown. The
// events are cut from the committed story (results/story), so every number the report prints is
// one the Verifier produced there; nothing leaves the machine.
test.use({ reducedMotion: "reduce" });

const ANALYSIS_ID = "d".repeat(32);
const RUN_ID = "e".repeat(32);
const CASE =
  "A hospital bed reservation system where two nurses can assign the last free bed at the same moment, and a transfer can be cancelled while an admission is being confirmed.";

const story = JSON.parse(
  readFileSync(
    new URL("../../results/story/ticketing.json", import.meta.url),
    "utf8",
  ),
) as RunRecord;

const DESCRIPTIONS: Record<string, string> = {
  "TK-DUP-ALLOCATION":
    "Two customers concurrently attempt to book the same available seat.",
  "TK-PAY-AFTER-EXPIRY":
    "A payment confirmation arrives after the seat hold expired.",
  "TK-REPEATED-CALLBACK": "The payment provider repeats its callback.",
  "TK-PAID-NO-SEAT": "A payment succeeds but no seat could be booked.",
  "TK-CANCEL-BOOK-RACE":
    "Cancellation, new booking and delayed confirmation interleave.",
};
const tests = [
  ...new Map(
    story.rounds
      .flatMap((round) => [...round.results, ...round.regression])
      .map((result) => [result.test_id, result.failure_class]),
  ),
];

// The numbers a visitor may state for this plan: the three tests of it that use a knob.
const OFFERS: AssumptionOffer[] = [
  {
    knob: "confirmation_ratio",
    label: "Confirmation time",
    meaning:
      "How long the payment takes to confirm, as a multiple of how long the hold lasts. Below 1 it confirms before the hold expires and this failure cannot happen.",
    default: null,
    default_words: "3 to 4, drawn from the seed",
    minimum: 0.1,
    maximum: 10,
    integer: false,
    applies_to: ["TK-PAY-AFTER-EXPIRY"],
    suggested: null,
    reason: "",
  },
  {
    knob: "redeliveries",
    label: "Repeated deliveries",
    meaning:
      "How many times the provider redelivers the identical confirmation.",
    default: null,
    default_words: "1 to 3, drawn from the seed",
    minimum: 1,
    maximum: 50,
    integer: true,
    applies_to: ["TK-REPEATED-CALLBACK"],
    suggested: null,
    reason: "",
  },
  {
    knob: "concurrency",
    label: "Concurrent actors",
    meaning:
      "How many customers, pipelines or workers act on the same resource at the same moment.",
    default: null,
    default_words: "2 to 4, drawn from the seed",
    minimum: 2,
    maximum: 100,
    integer: true,
    applies_to: ["TK-DUP-ALLOCATION"],
    suggested: null,
    reason: "",
  },
];

function analysisFor(provider: Provider): CaseAnalysis {
  const model = provider !== "scripted";
  return {
    id: ANALYSIS_ID,
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    provider,
    source: model ? "model" : "scripted",
    model: model ? "gemini-3.5-flash-lite" : "keyword table",
    note: "",
    requests: model ? 1 : 0,
    assumptions: OFFERS,
    restatement:
      "A hospital wants to assign beds without double booking, even when a transfer is cancelled during an admission.",
    questions: [
      {
        id: "q1",
        question: "How many nurses assign beds at once?",
        suggestions: ["Two", "A few", "Many", "Not sure"],
      },
      {
        id: "q2",
        question: "What would hurt most if this went wrong?",
        suggestions: ["Lost money", "Wrong data", "Downtime", "Not sure"],
      },
    ],
    classes: [
      {
        failure_class: "concurrent-allocation",
        reason: "Two nurses can take the same bed.",
        confidence: "high",
      },
      {
        failure_class: "race",
        reason: "A transfer can be cancelled during an admission.",
        confidence: "medium",
      },
      {
        failure_class: "capacity-overload",
        reason: "Admissions spike at night.",
        confidence: "low",
      },
    ],
    unknowns: ["How many beds there are."],
    cannot_test: ["Clinical safety."],
    plan: {
      world: "ticketing",
      world_reason: "A bed behaves like a seat: one holder at a time.",
      fit: "partial",
      analyst_fit: "strong",
      fit_note:
        "The analyst called the fit strong, but 1 of 3 classes has no test.",
      tests: tests.map(([id, failureClass]) => ({
        id,
        failure_class: failureClass,
        description: DESCRIPTIONS[id] ?? id,
      })),
      covers: ["concurrent-allocation", "race"],
      untestable: ["capacity-overload"],
      closest_only: false,
    },
  };
}

function contextFor(
  analysis: CaseAnalysis,
  stated: CaseAssumption[] = [],
): CaseContext {
  return {
    analysis_id: analysis.id,
    source: analysis.source,
    model: analysis.model,
    restatement: analysis.restatement,
    classes: analysis.classes,
    unknowns: analysis.unknowns,
    cannot_test: analysis.cannot_test,
    plan: analysis.plan,
    answers: [
      { question: "How many nurses assign beds at once?", answer: "Two" },
    ],
    assumptions: stated,
  };
}

// What the server answers to a run started with these numbers: the same run, its record naming them
// and the results of the test that uses one carrying it, as the Verifier writes them.
function assumedRun(run: RunRecord, values: Record<string, number>): RunRecord {
  if (!("concurrency" in values)) return run;
  const mark = (result: TestResult): TestResult =>
    result.test_id === "TK-DUP-ALLOCATION"
      ? { ...result, assumptions: { concurrency: values.concurrency } }
      : result;
  const events = run.events.map((event) =>
    event.kind === "test_result"
      ? {
          ...event,
          data: {
            ...event.data,
            result: mark(event.data.result as TestResult),
          },
        }
      : event.kind === "regression"
        ? {
            ...event,
            data: {
              ...event.data,
              results: (event.data.results as TestResult[]).map(mark),
            },
          }
        : event,
  );
  return {
    ...run,
    events,
    rounds: run.rounds.map((round) => ({
      ...round,
      results: round.results.map(mark),
      regression: round.regression.map(mark),
    })),
    final_regression: run.final_regression.map(mark),
    case: {
      ...run.case!,
      assumptions: [
        {
          knob: "concurrency",
          label: "Concurrent actors",
          value: values.concurrency,
          phrase: `${values.concurrency} at once`,
          source: "visitor",
        },
      ],
    },
  };
}

function recordFor(
  provider: Provider,
  values: Record<string, number> = {},
): RunRecord {
  const model = provider !== "scripted";
  return assumedRun(
    {
      ...story,
      id: RUN_ID,
      source: provider,
      model: model ? "gemini-3.5-flash-lite" : "scripted",
      request: { ...story.request, provider },
      case: contextFor(analysisFor(provider)),
    },
    values,
  );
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
  cases: {
    available: true,
    text_min: 40,
    text_max: 4000,
    questions_max: 5,
    answer_max: 160,
    expires_minutes: 60,
  },
  limits: {
    real_per_hour: 3,
    real_per_day: 8,
    scripted_per_hour: 30,
    case_per_hour: 10,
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
    case: { hour_left: 10, hour_next: null },
  },
};

interface Calls {
  analyses: { text: string; provider: Provider }[];
  runs: Record<string, unknown>[];
}

async function mockBackend(page: Page): Promise<Calls> {
  const calls: Calls = { analyses: [], runs: [] };
  // What the last run was started with: the server runs the case with these numbers.
  let stated: Record<string, number> = {};
  const provider = () => calls.analyses.at(-1)?.provider ?? "scripted";
  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/health", (route) => route.fulfill({ json: HEALTH }));
  await page.route("**/api/memory/bank", (route) =>
    route.fulfill({
      json: { available: false, reason: "Not read in this test." },
    }),
  );
  await page.route("**/api/cases/analyze", (route) => {
    const body = route.request().postDataJSON() as {
      text: string;
      provider: Provider;
    };
    calls.analyses.push(body);
    return route.fulfill({ json: analysisFor(body.provider) });
  });
  await page.route(`**/api/cases/${ANALYSIS_ID}/runs`, (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    calls.runs.push(body);
    stated = (body.assumptions as Record<string, number> | undefined) ?? {};
    return route.fulfill({
      status: 202,
      json: queued(recordFor(provider(), stated)),
    });
  });
  await page.route(`**/api/runs/${RUN_ID}`, (route) =>
    route.fulfill({ json: recordFor(provider(), stated) }),
  );
  await page.route(`**/api/runs/${RUN_ID}/events`, (route) =>
    route.fulfill({
      contentType: "text/event-stream",
      body: sse(recordFor(provider(), stated).events),
    }),
  );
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

const connected = (page: Page) =>
  expect(
    page.getByRole("button", { name: /^System status: Backend connected/ }),
  ).toBeVisible();

const gate = (page: Page) =>
  page
    .getByRole("radiogroup", { name: "Choose a world" })
    .getByRole("radio", { name: /^Your own case/ });
const text = (page: Page) => page.getByLabel(/Describe your system/);

// A sheet is audited where it comes to rest, not while it slides in.
const settled = (page: Page, name: string) =>
  page
    .getByRole("dialog", { name })
    .evaluate((element) =>
      Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      ),
    );

const SIZES = [
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
] as const;

for (const { width, height } of SIZES) {
  test(`your own case, from the text to the Case report, is accessible and fits at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height });
    const calls = await mockBackend(page);
    const errors = watchErrors(page);
    await page.goto("/");
    await connected(page);

    // A sixth gate, beside the five worlds, open on a server that can read a case.
    await expect(
      page
        .getByRole("radiogroup", { name: "Choose a world" })
        .getByRole("radio"),
    ).toHaveCount(6);
    await expect(gate(page)).not.toHaveAttribute("aria-disabled", "true");
    await audit(page, "Home, six gates");
    expect(await fits(page), "Home fits").toBe(true);

    // Choosing it swaps Launch for the text, who reads it, and Analyze: nothing is sent yet.
    await gate(page).click();
    await expect(text(page)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Launch/ })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Analyze my case/ }),
    ).toBeDisabled();
    expect(calls.analyses).toEqual([]);
    await text(page).fill(CASE);
    await page.getByRole("radio", { name: "Scripted", exact: true }).check();
    await expect(
      page.getByText(/^The case stays on this server and is kept 14 days/),
    ).toBeVisible();
    await audit(page, "Your own case, the text");
    expect(await fits(page), "The text fits").toBe(true);

    // One reading, then the optional questions.
    await page.getByRole("button", { name: /Analyze my case/ }).click();
    const questions = page.getByRole("region", { name: "A few questions" });
    await expect(questions).toBeVisible();
    expect(calls.analyses).toEqual([{ text: CASE, provider: "scripted" }]);
    await audit(page, "Your own case, the questions");
    expect(await fits(page), "The questions fit").toBe(true);
    await questions.getByRole("radio", { name: "Two" }).check();
    await page.getByRole("button", { name: "Continue with 1 answer" }).click();

    // The card says what will be proved and what cannot be, before anything runs.
    const card = page.getByRole("region", {
      name: "Your case, before any run",
    });
    await expect(card).toBeVisible();
    await expect(card.getByText("PROVED", { exact: true })).toBeVisible();
    await expect(card.getByText("HYPOTHETICAL", { exact: true })).toBeVisible();
    await expect(card).toContainText("Ticket booking");
    await expect(card).toContainText(
      "No test of Capacity overload in this world",
    );
    await audit(page, "Your own case, the card");
    expect(await fits(page), "The card fits").toBe(true);
    // The assumptions make the left column long; what is beside it keeps its own height.
    const memoryControl = await card
      .getByRole("radiogroup", { name: "Memory" })
      .boundingBox();
    expect(memoryControl?.height ?? 0, "Memory is not stretched").toBeLessThan(
      120,
    );

    await card.getByRole("button", { name: "Start the run" }).click();
    await expect.poll(() => calls.runs.length).toBe(1);
    expect(calls.runs[0]).toEqual({
      answers: [{ id: "q1", answer: "Two" }],
      memory: true,
    });

    // The run is of the closest world, and says so everywhere it is shown.
    await expect(
      page.getByRole("button", { name: "Case report", exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("scene-result")).toBeVisible();

    await page
      .getByRole("button", { name: "Case report", exact: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "Case report" });
    await expect(sheet).toBeVisible();
    await settled(page, "Case report");
    for (const section of [
      "Your case",
      "What we tested and why",
      /^PROVED/,
      /^MAPPED/,
      /^HYPOTHETICAL/,
      "Not tested",
      "What to do next",
    ])
      await expect(
        sheet.getByRole("heading", { name: section, level: 3, exact: true }),
      ).toBeVisible();
    await expect(sheet.getByTestId("case-report")).toContainText(
      "the scripted agents (labelled; the Verifier is real)",
    );
    await audit(page, "Case report");

    // The numbers in the report are the ones the Verifier produced in this run, and no figure
    // appears in the part that was not executed.
    const first = story.rounds[0].results.find(
      (result) => result.test_id === "TK-DUP-ALLOCATION",
    )!;
    const final = story.rounds[2].regression.find(
      (result) => result.test_id === "TK-DUP-ALLOCATION",
    )!;
    await expect(sheet).toContainText(
      new RegExp(
        `${first.evidence.bookings}\\s*→\\s*then\\s*${final.evidence.bookings}`,
      ),
    );
    const unexecuted = await sheet
      .locator('section[aria-labelledby="cr-hyp"]')
      .innerText();
    expect(unexecuted).toContain("the Nemesis supposed");
    expect(unexecuted).not.toMatch(/\d/);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);

    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Battle Room", exact: true })
      .click();
    await expect(page.getByTestId("case-banner")).toContainText(
      "Run in the closest world, Ticket booking. Fit: partial.",
    );
    await audit(page, "Battle Room, your own case");
    expect(await fits(page), "Battle Room fits").toBe(true);

    expect(errors).toEqual([]);
  });
}

test("the Case report downloads as Markdown with the same sections and numbers", async ({
  page,
}) => {
  await mockBackend(page);
  await page.goto("/");
  await connected(page);
  await gate(page).click();
  await text(page).fill(CASE);
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page.getByRole("button", { name: /Analyze my case/ }).click();
  await page.getByRole("button", { name: "Skip the questions" }).click();
  await page.getByRole("button", { name: "Start the run" }).click();
  await expect(page.getByTestId("scene-result")).toBeVisible();
  await page.getByRole("button", { name: "Case report", exact: true }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Markdown" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(
    `tailgate-case-report-${RUN_ID.slice(0, 8)}.md`,
  );
  const markdown = readFileSync((await file.path())!, "utf8");
  for (const heading of [
    "# Case report",
    "## Your case",
    "## PROVED",
    "## MAPPED",
    "## HYPOTHETICAL",
    "## Not tested",
    "## What to do next",
    "## Scope",
  ])
    expect(markdown).toContain(heading);
  expect(markdown).toContain(
    "the scripted agents \\(labelled; the Verifier is real\\)",
  );
  const hypothetical = markdown
    .split("## HYPOTHETICAL")[1]
    .split("## Not tested")[0];
  expect(hypothetical).toContain("the Nemesis supposed");
  expect(hypothetical).not.toMatch(/\d/);
});

test("a refusal is explained in the page's words and the text is kept", async ({
  page,
}) => {
  await mockBackend(page);
  await page.route("**/api/cases/analyze", (route) =>
    route.fulfill({
      status: 429,
      headers: { "retry-after": "1800" },
      json: {
        detail: "A SERVER SENTENCE",
        code: "case_hourly_limit",
        retry_after: 1800,
      },
    }),
  );
  await page.goto("/");
  await connected(page);
  await gate(page).click();
  await text(page).fill(CASE);
  await page.getByRole("button", { name: /Analyze my case/ }).click();
  await expect(
    page.getByText("That is this hour's limit for reading cases"),
  ).toBeVisible();
  await expect(page.getByText(/A SERVER SENTENCE/)).toHaveCount(0);
  await expect(text(page)).toHaveValue(CASE);
  await expect(
    page.getByRole("button", { name: /Analyze my case/ }),
  ).toBeEnabled();
});

test("the whole flow works from the keyboard, and focus lands on what is new", async ({
  page,
}) => {
  await mockBackend(page);
  await page.goto("/");
  await connected(page);

  // The gates are one radio group: the arrow before the first one wraps to the last.
  await page
    .getByRole("radiogroup", { name: "Choose a world" })
    .getByRole("radio", { checked: true })
    .focus();
  await page.keyboard.press("ArrowLeft");
  await expect(gate(page)).toBeChecked();
  await expect(gate(page)).toBeFocused();

  // The text box is there once the flow has opened; Tab goes from the gate straight to it.
  await expect(text(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(text(page)).toBeFocused();
  await page.keyboard.type(CASE);
  await page.getByRole("button", { name: /Analyze my case/ }).focus();
  await page.keyboard.press("Enter");

  // The button that was pressed is gone: focus goes to the heading of the next screen.
  await expect(
    page.getByRole("heading", { name: "A few questions" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Skip the questions" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Your case, as we read it" }),
  ).toBeFocused();

  // Back to the text: it is kept, and it has the focus.
  await page.getByRole("button", { name: "Edit my case" }).focus();
  await page.keyboard.press("Enter");
  await expect(text(page)).toBeFocused();
  await expect(text(page)).toHaveValue(CASE);
});

test("the numbers stated on the card are what the run is asked for, and the report names them", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const calls = await mockBackend(page);
  const errors = watchErrors(page);
  await page.goto("/");
  await connected(page);
  await gate(page).click();
  await text(page).fill(CASE);
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page.getByRole("button", { name: /Analyze my case/ }).click();
  await page.getByRole("button", { name: "Skip the questions" }).click();

  // Every number the plan's tests use is offered, with its default, its range and the tests it changes.
  const card = page.getByRole("region", { name: "Your case, before any run" });
  const section = card.getByRole("region", {
    name: "Assumptions you can change",
  });
  await expect(section).toBeVisible();
  await expect(section.getByRole("textbox")).toHaveCount(3);
  await expect(section).toContainText(
    "Default 2 to 4, drawn from the seed; range 2 to 100, whole numbers. Changes TK-DUP-ALLOCATION.",
  );
  await expect(section.getByText("Default", { exact: true })).toHaveCount(3);
  await audit(page, "The card, assumptions offered");
  expect(await fits(page), "The card fits").toBe(true);

  // A number that cannot be run is explained where it is typed, and nothing is sent.
  const actors = section.getByRole("textbox", { name: "Concurrent actors" });
  await actors.fill("500");
  await expect(actors).toHaveAttribute("aria-invalid", "true");
  await expect(section).toContainText("Concurrent actors is 2 to 100.");
  await audit(page, "The card, a number out of range");
  await card.getByRole("button", { name: "Start the run" }).click();
  await expect(actors).toBeFocused();
  expect(calls.runs).toEqual([]);

  // Fixed, it is sent, and only it: an empty box keeps the simulator's default.
  await actors.fill("12");
  await expect(section.getByText("Set by you", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Start the run" }).click();
  await expect.poll(() => calls.runs.length).toBe(1);
  expect(calls.runs[0]).toEqual({
    answers: [],
    memory: true,
    assumptions: { concurrency: 12 },
  });

  // The report prints the numbers next to the result they changed, and says what they are.
  await page.getByRole("button", { name: "Case report", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Case report" });
  await expect(sheet).toBeVisible();
  await settled(page, "Case report");
  await expect(sheet.getByTestId("case-assumptions")).toContainText(
    "Assumptions: 12 at once (set by you). Every other value is the simulator’s own default.",
  );
  const body = sheet.getByTestId("case-report");
  await expect(body).toContainText("Run at 12 at once.");
  await expect(body).toContainText("The numbers you stated were run as stated");
  expect((await body.innerText()).match(/Run at/g)).toHaveLength(1);
  await audit(page, "Case report with assumptions");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  // The Battle Room says under what the case ran.
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Battle Room", exact: true })
    .click();
  await expect(page.getByTestId("case-banner")).toContainText(
    "Fit: partial. At 12 at once.",
  );
  expect(errors, "a quiet console").toEqual([]);
});
