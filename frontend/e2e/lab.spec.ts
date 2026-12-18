import { expect, test, type Page } from "@playwright/test";
import {
  analysis,
  partial,
  entry,
  racing,
  recordBody,
  trio,
  verification,
} from "../src/testing/manifests";
import type { Evidence } from "../src/types";
import { expectNoTbd } from "./helpers";

// The Intelligence Lab against a mocked API: v1 finished, v2 still being measured. Nothing leaves
// the machine and the data is the same on every run (the numbers are test values, see manifests.ts).

test.use({ viewport: { width: 1280, height: 800 } });

const headline = analysis().verdict.headline;
const FILES = 15;

interface Mock {
  evidence?: () => Evidence;
  tamper?: Record<string, string>;
  verify?: unknown;
}

async function mockApi(page: Page, mock: Mock = {}) {
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        real_model_configured: true,
        memory_configured: true,
      },
    }),
  );
  await page.route("**/api/evidence", (route) =>
    route.fulfill({ json: (mock.evidence ?? racing)() }),
  );
  await page.route("**/api/evidence/*/files/*", (route) => {
    const name = decodeURIComponent(route.request().url().split("/files/")[1]);
    return route.fulfill({
      body: mock.tamper?.[name] ?? recordBody(name),
      contentType: "application/json",
    });
  });
  await page.route("**/api/evidence/*/verify", (route) =>
    route.fulfill({ json: mock.verify ?? verification() }),
  );
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function openLab(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /^System status: Backend connected/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Intelligence Lab", exact: true })
    .click();
  await expect(page.locator('.lab[data-evidence="available"]')).toBeVisible();
}

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
const race = (page: Page) => page.locator(".race-scroll");

// Records every value data-shown takes. The race starts over at 0 for under half a second, which
// polling can miss on a loaded machine; a recorded sequence cannot.
async function recordShown(page: Page) {
  await page.evaluate(() => {
    const node = document.querySelector(".race-scroll");
    const seen: string[] = [];
    Object.assign(window, { shownSeen: seen });
    const note = () => {
      const value = node?.getAttribute("data-shown");
      if (value && seen[seen.length - 1] !== value) seen.push(value);
    };
    note();
    if (node)
      new MutationObserver(note).observe(node, {
        attributes: true,
        attributeFilter: ["data-shown"],
      });
  });
}
const shownSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { shownSeen: string[] }).shownSeen);

test("v1 is published as measured and v2 is labelled incomplete, picked from one row", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await mockApi(page);
  await openLab(page);

  const chips = page.getByRole("radiogroup", { name: "Benchmark" });
  await expect(chips.getByRole("radio")).toHaveCount(2);
  await expect(chips.getByRole("radio").first()).toContainText("v2");
  await expect(chips.getByRole("radio").first()).toContainText("3/5");
  await expect(chips.getByRole("radio").first()).toHaveAccessibleName(
    /Incomplete, 3 of 5 pairs/,
  );
  const v1 = chips.getByRole("radio", { name: /^v1/ });
  await expect(v1).toHaveAttribute("aria-checked", "true");

  const verdict = page.getByRole("region", { name: "Verdict" });
  await expect(verdict.getByText(headline, { exact: true })).toBeVisible();
  await expect(verdict.getByText("Incomplete")).toHaveCount(0);
  await expect(
    verdict
      .getByRole("list", { name: "Outcome of each metric" })
      .getByRole("img"),
  ).toHaveCount(7);
  // Rounds required has no number for a repetition that did not finish: each arm says how many did.
  const rounds = verdict.getByRole("img", {
    name: "Rounds required: not compared",
  });
  await expect(rounds).toContainText("0 of 5 finished");
  await expect(rounds).toContainText("3 of 5 finished");
  await expectNoTbd(page, "Lab, v1");

  await chips.getByRole("radio", { name: /^v2/ }).click();
  await expect(verdict.getByText("Incomplete")).toBeVisible();
  await expect(verdict).toContainText("3/5");
  await expect(
    verdict.getByRole("img", { name: "v2, pre-registered" }),
  ).toBeVisible();
  await expect(page.locator(".pager button")).toHaveCount(3);
  await expect(page.locator(".plot-row")).toHaveCount(9);
  await expectNoTbd(page, "Lab, v2 still being measured");

  expect(errors).toEqual([]);
});

test("a Gemini benchmark is the third chip, opens first, and is described in its own terms", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await mockApi(page, { evidence: trio });
  await openLab(page);

  const chips = page
    .getByRole("radiogroup", { name: "Benchmark" })
    .getByRole("radio");
  await expect(chips).toHaveCount(3);
  await expect(chips.nth(0)).toContainText("v3");
  await expect(chips.nth(0)).toContainText("gemini-3.5-flash-lite");
  await expect(chips.nth(0)).toHaveAttribute("aria-checked", "true");
  await expect(chips.nth(1)).toContainText("v2");
  await expect(chips.nth(2)).toContainText("v1");

  // Both arms finished some repetitions: the tile counts them, the row gives the median of those.
  const rounds = page.getByRole("img", {
    name: "Rounds required: not compared",
  });
  await expect(rounds.getByText("4 of 5 finished")).toHaveCount(2);
  await expect(
    page
      .getByRole("group", { name: "Rounds" })
      .getByText("4 of 5 finished, median 4.5"),
  ).toBeVisible();
  expect(await fits(page), "Lab with three benchmarks fits").toBe(true);

  await page.getByRole("button", { name: "Data", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Data" });
  const fact = (label: string) =>
    dialog.locator("dl > div", { has: page.getByText(label, { exact: true }) });
  await expect(fact("Models")).toContainText("gemini-3.5-flash-lite");
  await expect(fact("Rounds")).toContainText("up to 5 rounds, 2 tests each");
  await expect(fact("Levers")).toContainText(
    "fresh tests, revision repair, carry failures",
  );
  await expect(fact("Request limits")).toContainText(
    "300 requests per day, 20 requests per minute",
  );
  await expect(dialog.getByText("make bench-v3")).toBeVisible();
  await expectNoTbd(page, "Lab, v3 with the Data drawer");
  expect(errors).toEqual([]);
});

test("the finished screen is a few dozen words, and it keeps moving by itself", async ({
  page,
}) => {
  await mockApi(page);
  await openLab(page);
  await expect(race(page)).toHaveAttribute("data-shown", "3", {
    timeout: 6000,
  });
  const text = await page.locator(".lab").innerText();
  const words = text.split(/\s+/).filter(Boolean);
  // Rounds required says in words what it once hid behind a placeholder: how many repetitions
  // finished, and the median of those, in the tile and in the plot. That is 18 of these words.
  expect(words.length, text).toBeLessThanOrEqual(105);

  // Something purposeful is always moving: the light along each lane, the pulse on the measured
  // transfer, and the race itself, which runs again after it has been read.
  const moving = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.playState === "running").length,
  );
  expect(moving).toBeGreaterThan(0);
  await recordShown(page);
  await expect(async () => {
    const seen = await shownSeen(page);
    const restart = seen.indexOf("0");
    expect(
      restart,
      `the race starts over by itself (saw ${seen})`,
    ).toBeGreaterThan(-1);
    expect(seen.slice(restart), "and runs to the end again").toContain("3");
  }).toPass({ timeout: 20_000 });
});

test("the race runs by itself, lane against lane, and can be paused and replayed", async ({
  page,
}) => {
  await mockApi(page);
  await openLab(page);
  // It starts on its own; pause it wherever the first attacks have landed.
  await expect(race(page)).not.toHaveAttribute("data-shown", "0", {
    timeout: 6000,
  });
  await page.getByRole("button", { name: "Pause" }).click();
  await page.waitForTimeout(300);
  const frozen = (await race(page).getAttribute("data-shown")) ?? "";
  expect(Number(frozen)).toBeGreaterThan(0);
  await page.waitForTimeout(1800);
  await expect(race(page)).toHaveAttribute("data-shown", frozen);
  for (const lane of ["off", "on"])
    await expect(
      page.locator(`[data-lane="${lane}"] .cell[data-revealed="true"]`),
    ).toHaveCount(Number(frozen));

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(race(page)).toHaveAttribute("data-shown", "3", {
    timeout: 10_000,
  });
  // Hold the finished state still, so the checks below cannot meet the race starting over.
  await page.getByRole("button", { name: "Pause" }).click();
  // Once it has settled the stylesheet is in charge again: nothing is left shrunk or shifted.
  await expect(
    page.locator('.atk[style*="transform"], .flag[style*="transform"]'),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-stat="attacks"] .lane-stat-value').first(),
  ).toHaveAttribute("data-value", "4");

  await recordShown(page);
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(async () => {
    expect(await shownSeen(page), "Replay starts the race over").toContain("0");
  }).toPass({ timeout: 10_000 });
  await page.getByRole("button", { name: /^Repetition 2/ }).click();
  await expect(
    page.getByRole("button", { name: "Repetition 2, seed 43" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(race(page)).toHaveAttribute("data-shown", "3", {
    timeout: 10_000,
  });
});

test("with reduced motion the race is already finished and nothing is moving", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page);
  await openLab(page);
  await expect(race(page)).toHaveAttribute("data-shown", "3");
  await expect(page.locator('.cell[data-revealed="false"]')).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Pause|Play|Replay/ }),
  ).toHaveCount(0);
  await expect(page.locator(".atk").first()).toBeVisible();
  const moving = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.playState === "running").length,
  );
  expect(moving).toBe(0);
});

test("the data drawer is used from the keyboard: it holds focus, closes with Escape and gives focus back", async ({
  page,
}) => {
  await mockApi(page);
  await openLab(page);
  const button = page.getByRole("button", { name: "Data", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Data" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();

  for (let press = 0; press < 40; press++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () => document.activeElement?.closest("[role=dialog]") !== null,
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(
      () => document.activeElement?.closest("[role=dialog]") !== null,
    ),
  ).toBe(true);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("verify in the browser fetches every raw record and hashes it here", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await mockApi(page);
  await openLab(page);
  await page.getByRole("button", { name: "Data", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Data" });
  await dialog.getByRole("button", { name: "Verify in browser" }).click();
  await expect(
    dialog.getByText(`All ${FILES} records match the manifest`),
  ).toBeVisible();
  await expect(dialog.getByLabel("Matches the manifest")).toHaveCount(FILES);
  await expect(dialog.getByRole("alert")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Verify on server" }).click();
  await expect(
    dialog.getByText(
      `The server's checks pass: ${FILES}/${FILES} records match`,
    ),
  ).toBeVisible();
  await expect(dialog.getByText("make bench-v2")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a record changed after the manifest was written fails verification, loudly and by name", async ({
  page,
}) => {
  await mockApi(page, {
    tamper: { "3-on-ticketing.json": '{"record":"edited after the fact"}' },
  });
  await openLab(page);
  await page.getByRole("button", { name: "Data", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Data" });
  await dialog.getByRole("button", { name: "Verify in browser" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    `Verification failed: ${FILES - 1} of ${FILES} records match`,
  );
  await expect(dialog.getByLabel("Does not match the manifest")).toHaveCount(1);
  await expect(
    dialog.locator("li", { hasText: "3-on-ticketing.json" }),
  ).toContainText("Hash differs");
  await expect(dialog.getByLabel("Matches the manifest")).toHaveCount(
    FILES - 1,
  );
});

test("a v2 benchmark grows from 3 to 5 pairs while the Lab is open, and its labels follow", async ({
  page,
}) => {
  await page.clock.install();
  let evidence: Evidence = racing();
  await mockApi(page, { evidence: () => evidence });
  await openLab(page);
  const v2 = page.getByRole("radio", { name: /^v2/ });
  await v2.click();
  await expect(page.locator(".pager button")).toHaveCount(3);
  await expect(v2).toContainText("3/5");

  evidence = {
    ...racing(),
    benchmarks: [entry(), { ...partial(5), state: "complete" }],
    running: null,
  };
  await page.clock.fastForward(10_000);
  await expect(page.locator(".pager button")).toHaveCount(5);
  await expect(v2).not.toHaveAccessibleName(/Incomplete/);
  await expect(
    page.getByRole("region", { name: "Verdict" }).getByText("Incomplete"),
  ).toHaveCount(0);
});

for (const [width, height] of [
  [360, 740],
  [768, 1024],
]) {
  test(`at ${width}px nothing scrolls sideways and the race scrolls inside its own region`, async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width, height });
    await mockApi(page);
    await openLab(page);
    expect(await fits(page), "v1").toBe(true);
    await page.getByRole("radio", { name: /^v2/ }).click();
    await expect(race(page)).toHaveAttribute("data-shown", "3", {
      timeout: 7000,
    });
    expect(await fits(page), "v2").toBe(true);

    if (width === 360) {
      const region = await race(page).evaluate((element) => ({
        scrolls: element.scrollWidth > element.clientWidth,
        focusable: element.tabIndex === 0,
      }));
      expect(region).toEqual({ scrolls: true, focusable: true });
    }

    await page.getByRole("button", { name: "Data", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Data" })).toBeVisible();
    expect(await fits(page), "drawer").toBe(true);
    const panel = await page
      .locator(".drawer-panel")
      .evaluate((element) => element.getBoundingClientRect().width);
    expect(panel).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}
