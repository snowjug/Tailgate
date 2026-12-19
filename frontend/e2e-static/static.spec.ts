import { expect, test, type Page } from "@playwright/test";
import {
  expectLampsOnScreen,
  expectNoTbd,
  openData,
  playRealRecording,
  playRecorded,
} from "../e2e/helpers";

// What GitHub Pages serves must work with no backend at all: it replays the committed recordings
// and reads the benchmark evidence that `python -m tailgate.evidence --export-static` put next to
// the page. These tests drive the built page from the sub-path it has on the web
// (see playwright.static.config.ts), so a build that breaks fails here before it is deployed.

const BASE = process.env.TAILGATE_BASE ?? "/Tailgate/";
// Where the replay sends you: the same address the build was given (scripts/static-check.mjs).
const LIVE_URL =
  process.env.VITE_LIVE_URL ??
  "https://tailgate-live.centralindia.cloudapp.azure.com/";

interface Entry {
  id: string;
  state: string;
  manifest: { created_at?: string; files?: Record<string, string> } | null;
  analysis: { verdict: { headline: string } } | null;
}

// Everything the browser asked for, and everything that went wrong, for the whole session.
function watch(page: Page) {
  const requests: URL[] = [];
  const problems: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url())));
  page.on("requestfailed", (request) =>
    problems.push(`request failed: ${request.url()}`),
  );
  page.on("response", (response) => {
    if (response.status() >= 400)
      problems.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  page.on("pageerror", (error) =>
    problems.push(`page error: ${error.message}`),
  );
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning")
      problems.push(`console ${message.type()}: ${message.text()}`);
  });
  return { requests, problems };
}

function expectNothingBut(
  seen: ReturnType<typeof watch>,
  origin: string,
): void {
  expect(
    seen.requests.filter((url) => /\/api(\/|$)/.test(url.pathname)).map(String),
    "requests to /api",
  ).toEqual([]);
  expect(
    seen.requests
      .filter((url) => url.origin !== origin || !url.pathname.startsWith(BASE))
      .map(String),
    "requests to anything but this page",
  ).toEqual([]);
  expect(seen.problems, "console errors and failed requests").toEqual([]);
}

// Wording that is only true while a backend is being looked for. A static page must not use it.
const LIVE_ONLY_WORDING =
  /backend (is )?offline|backend connected|backend is not reached|checking (the )?backend|can[’']t reach the backend|backend did not answer|connection to the backend|sending the decision to the backend|waiting for the backend|retry connection|make dev/i;

async function liveOnlyWording(page: Page): Promise<string[]> {
  const strings = await page.evaluate(() => {
    const found = new Set<string>();
    document.body.innerText
      .split("\n")
      .forEach((line) => line.trim() && found.add(line.trim()));
    document.querySelectorAll(".sr-only").forEach((node) => {
      const text = node.textContent?.trim();
      if (text) found.add(text);
    });
    document.querySelectorAll("[title],[aria-label]").forEach((node) => {
      for (const name of ["title", "aria-label"]) {
        const value = node.getAttribute(name);
        if (value) found.add(value);
      }
    });
    return [...found];
  });
  return strings.filter((text) => LIVE_ONLY_WORDING.test(text));
}

const open = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true })
    .click();

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 });

// The newest finished benchmark is the one the Lab opens on.
function shownBy(index: { benchmarks: Entry[] }): Entry {
  const newestFirst = [...index.benchmarks].sort((a, b) =>
    (b.manifest?.created_at ?? "").localeCompare(a.manifest?.created_at ?? ""),
  );
  return (
    newestFirst.find((entry) => entry.state === "complete") ?? newestFirst[0]
  );
}

test("every screen opens with no backend, and the published evidence verifies in the browser", async ({
  page,
}) => {
  const seen = watch(page);
  await page.goto("./");
  const origin = new URL(page.url()).origin;
  const response = await page.request.get("evidence/index.json");
  expect(response.ok(), "evidence/index.json is next to the page").toBe(true);
  expect(response.headers()["content-type"]).toContain("json");
  const index = (await response.json()) as { benchmarks: Entry[] };
  const published = shownBy(index);
  const files = Object.keys(published.manifest?.files ?? {});
  expect(files.length, "the export lists the raw records").toBeGreaterThan(0);

  // The Home: the page says what it is, and every live-only control says why it is off.
  await expect(
    page.getByRole("heading", { name: /Fail in simulation/, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^System status: Backend none/ }),
  ).toBeVisible();
  // Every screen's rail says this is a replay, and is the way to the live site.
  await expect(page.getByRole("link", { name: /^REPLAY\. / })).toHaveAttribute(
    "href",
    LIVE_URL,
  );
  await expect(
    page
      .getByTestId("studio")
      .getByRole("link", { name: "Open the live site", exact: true }),
  ).toHaveAttribute("href", LIVE_URL);
  await expect(page.getByText("LIVE", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("radio", { name: "Recording", exact: true }),
  ).toBeChecked();
  await page.getByRole("radio", { name: "Run", exact: true }).check();
  await expect(page.getByText("Static demo", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Launch/ })).toBeDisabled();
  // The fourth gate is shown, closed: the replay has no model to read a case, and says so.
  const own = page.getByRole("radio", { name: /^Your own case/ });
  await expect(own).toHaveAttribute("aria-disabled", "true");
  await expect(own).toHaveAccessibleDescription(
    /Needs the live site: the replay has no model to read it\./,
  );
  await own.click({ force: true });
  await expect(own).not.toBeChecked();
  await expect(page.getByLabel(/Describe your system/)).toHaveCount(0);
  await page.getByRole("button", { name: /Customize/ }).click();
  // The sheet says what the wording changes (the plan) and what it does not (what is proved).
  const sheet = page.getByRole("dialog", { name: "Customize the run" });
  await expect(
    sheet.getByText(
      "The wording changes the plan the agents write, not what is proved: the proof runs in the world you picked.",
    ),
  ).toBeVisible();
  await expect(
    sheet.getByLabel("Decision", { exact: true }),
  ).toHaveAccessibleDescription(/not what is proved/);
  await expect(
    page.getByRole("radio", { name: "Recorded real model" }),
  ).toBeDisabled();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await page.getByRole("button", { name: "Close" }).click();
  // Memory is on the launch bar, and with no backend there is nothing to choose.
  const memory = page.getByRole("radiogroup", { name: "Memory" });
  for (const radio of await memory.getByRole("radio").all())
    await expect(radio).toBeDisabled();
  await page.getByRole("radio", { name: "Story", exact: true }).check();
  await expect(page.getByRole("button", { name: /^Launch/ })).toBeDisabled();
  expect(await liveOnlyWording(page), "Home").toEqual([]);
  await page.getByRole("radio", { name: "Recording", exact: true }).check();

  // Before anything has run, each screen offers the recording and never mentions a backend.
  await open(page, "Memory Vault");
  await expect(heading(page, "Memory Vault")).toBeVisible();
  await expect(page.getByText("No live bank on this page")).toBeVisible();
  expect(await liveOnlyWording(page), "empty Vault").toEqual([]);
  await open(page, "Battle Room");
  await expect(page.getByText("No battle yet")).toBeVisible();
  await open(page, "Simulation Arena");
  await expect(heading(page, "Simulation Arena")).toBeVisible();

  // The recording plays and finishes.
  await open(page, "Decision Studio");
  await playRecorded(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(
    page.locator("[data-testid=arena-hero] [role=status]"),
  ).toContainText("Run complete");
  expect(await liveOnlyWording(page), "Arena").toEqual([]);
  // What memory did is said in words, and a replay says it was recorded that way.
  await expect(page.getByTestId("memory-state").first()).toHaveText(
    /^Recorded with Memory ON, recalled \d+, stored \d+$/,
  );
  await page.getByRole("button", { name: "What changed" }).click();
  const changes = page.getByRole("dialog", { name: "What changed" });
  await expect(changes.getByTestId("memory-block")).toBeVisible();
  await expect(
    changes.getByRole("heading", { name: "Round 1", exact: true }),
  ).toBeVisible();
  expect(await liveOnlyWording(page), "What changed").toEqual([]);
  await page.keyboard.press("Escape");

  await open(page, "Battle Room");
  await expect(heading(page, "Battle Room")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Round 1", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("memory-block")).toBeVisible();
  expect(await liveOnlyWording(page), "Battle Room").toEqual([]);

  // The Vault shows the lessons and the Hindsight calls that were recorded with them.
  await open(page, "Memory Vault");
  await expect(page.getByTestId("vault-constellation")).toBeVisible();
  expect(await page.getByTestId("lesson-node").count()).toBeGreaterThan(0);
  await expect(
    page.locator('[data-testid="op-glyph"][data-source="hindsight"]').first(),
  ).toBeVisible();
  expect(await liveOnlyWording(page), "Vault").toEqual([]);

  // The Lab: the server's verdict word for word, then every raw record re-hashed here.
  await open(page, "Intelligence Lab");
  await expect(heading(page, "Intelligence Lab")).toBeVisible();
  await expect(page.locator('.lab[data-evidence="available"]')).toBeVisible();
  const verdict = page.getByRole("region", { name: "Verdict" });
  await expect(verdict).toBeVisible();
  await expect(verdict).toContainText(published.analysis!.verdict.headline);
  await expect(
    page.getByRole("radiogroup", { name: "Benchmark" }).getByRole("radio"),
  ).toHaveCount(index.benchmarks.length);
  expect(await liveOnlyWording(page), "Lab").toEqual([]);

  await page.getByRole("button", { name: "Data", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Verify on server" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Verify in browser" }).click();
  await expect(
    drawer.getByText(`All ${files.length} records match the manifest`),
  ).toBeVisible();
  expect(await liveOnlyWording(page), "Lab data drawer").toEqual([]);
  for (const name of files)
    expect(
      seen.requests.some((url) => url.pathname.endsWith(`/${name}`)),
      `${name} was fetched and hashed`,
    ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  // Presenter mode reaches the same screens without a backend.
  await open(page, "Simulation Arena");
  await page.keyboard.press("p");
  await expect(page.locator(".rail")).toBeHidden();
  await page.keyboard.press("5");
  await expect(verdict).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".rail")).toBeVisible();

  expectNothingBut(seen, origin);
});

// Rounds required has no number for a repetition that did not finish. For the committed records
// the Lab says it in the words tailgate/censoring.py says it (tests/test_censoring.py pins the
// same strings): how many finished, and the median of those.
const PUBLISHED_ROUNDS = {
  v1: ["0 of 5 finished", "0 of 5 finished"],
  v2: ["0 of 5 finished", "3 of 5 finished, median 3"],
} as const;

test("the committed v1 and v2 benchmarks say Rounds required in words, in the tile, the plot and the table", async ({
  page,
}) => {
  const seen = watch(page);
  await page.goto("./");
  const origin = new URL(page.url()).origin;
  await open(page, "Intelligence Lab");
  await expect(page.locator('.lab[data-evidence="available"]')).toBeVisible();
  const chips = page.getByRole("radiogroup", { name: "Benchmark" });

  for (const [tag, [off, on]] of Object.entries(PUBLISHED_ROUNDS)) {
    await chips.getByRole("radio", { name: new RegExp(`^${tag}`) }).click();
    await expect(
      page.getByRole("group", { name: "Rounds" }).locator(".mean-value"),
    ).toHaveText([off, on]);
    // The tile counts the repetitions that finished; the median is for the plot and the table.
    const tile = page.getByRole("img", {
      name: "Rounds required: not compared",
    });
    await expect(tile.locator(".seg-finished")).toHaveText([
      off.replace(/, median.*/, ""),
      on.replace(/, median.*/, ""),
    ]);

    const drawer = await openData(page);
    const block = drawer.locator("tbody", { hasText: /^Rounds/ });
    await expect(block.locator('tr[data-arm="off"] .mean-cell')).toHaveText(
      off,
    );
    await expect(block.locator('tr[data-arm="on"] .mean-cell')).toHaveText(on);
    await expect(
      drawer.getByText(/^A dash means the repetition did not finish/),
    ).toBeVisible();
    await expectNoTbd(page, `${tag}, the Data drawer`);
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expectNoTbd(page, tag);
  }
  expectNothingBut(seen, origin);
});

test("the recorded real-model run plays with no backend, labelled as a recording of a real model", async ({
  page,
}) => {
  const seen = watch(page);
  await page.goto("./");
  const origin = new URL(page.url()).origin;
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  const real = page.getByRole("radio", { name: "Recorded real model" });
  await expect(real).toBeEnabled();
  expect(await liveOnlyWording(page), "Home").toEqual([]);
  await playRealRecording(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(
    page.locator("[data-testid=arena-hero] [role=status]"),
  ).toContainText("Run complete");
  // A replay of a real model's work is both, and never reads as a live run.
  await expect(page.locator('.provenance[data-kind="recorded"]')).toBeVisible();
  await expect(page.locator('.provenance[data-kind="real"]')).toBeVisible();
  await expect(page.locator('.provenance[data-kind="live"]')).toHaveCount(0);
  expect(await liveOnlyWording(page), "Arena").toEqual([]);

  // The first chapter keeps the failure the model did not fix, and says so.
  await page
    .getByRole("group", { name: "Story chapters" })
    .getByRole("button", { name: /E-commerce/ })
    .click();
  await open(page, "Battle Room");
  await expect(page.getByText("1 unresolved")).toBeVisible();
  await open(page, "Memory Vault");
  await expect(page.getByTestId("vault-constellation")).toBeVisible();
  await expect(
    page.locator(".v-badge", { hasText: "Real model" }),
  ).toBeVisible();
  await expect(page.locator(".v-badge", { hasText: "Scripted" })).toHaveCount(
    0,
  );

  expectNothingBut(seen, origin);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("every screen fits and the tab bar opens it, still with no backend", async ({
    page,
  }) => {
    const seen = watch(page);
    await page.goto("./");
    const origin = new URL(page.url()).origin;
    const fits = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
    expect(await fits(), "Home").toBe(true);
    await playRecorded(page);
    await page.getByRole("button", { name: "Skip to result" }).click();
    for (const name of [
      "Simulation Arena",
      "Battle Room",
      "Memory Vault",
      "Intelligence Lab",
      "Decision Studio",
    ]) {
      await open(page, name);
      await expect(
        name === "Decision Studio"
          ? page.getByRole("heading", { name: /Fail in simulation/, level: 1 })
          : heading(page, name),
      ).toBeVisible();
      expect(await fits(), name).toBe(true);
      await expectLampsOnScreen(page, name);
      expect(await liveOnlyWording(page), name).toEqual([]);
    }
    expectNothingBut(seen, origin);
  });

  // The replay's rail holds the REPLAY link, two provenance badges and the lamps with the recorded
  // real-model run; the words of the badges used to push the lamps off the screen.
  test("a recorded real model leaves the lamps on screen at 390 and 360 px", async ({
    page,
  }) => {
    const seen = watch(page);
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("./");
      await expectLampsOnScreen(page, `Home at ${width}`);
      await playRealRecording(page);
      await page.getByRole("button", { name: "Skip to result" }).click();
      for (const name of [
        "Simulation Arena",
        "Battle Room",
        "Memory Vault",
        "Intelligence Lab",
        "Decision Studio",
      ]) {
        await open(page, name);
        await expectLampsOnScreen(page, `${name} at ${width}`);
      }
    }
    expectNothingBut(seen, new URL(page.url()).origin);
  });
});
