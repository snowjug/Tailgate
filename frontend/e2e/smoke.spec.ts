import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  expectLampsOnScreen,
  HERO_STATUS,
  offline,
  place,
  playRealRecording,
  playRecorded,
  status,
} from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });

// The lamps in the rail say the backend answered: their button's name starts with it. The badge
// beside them says which world this is.
const connected = async (page: Page) => {
  await expect(
    page.getByRole("button", { name: /^System status: Backend connected/ }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: /^LIVE\. / })).toBeVisible();
};

// Records every distinct status text, so a short-lived step can never be missed by polling.
async function recordStatuses(page: Page) {
  await page.evaluate((selector) => {
    const seen: string[] = [];
    Object.assign(window, { seenStatuses: seen });
    new MutationObserver(() => {
      const text = document
        .querySelector(selector)
        ?.textContent?.replace(/\s+/g, " ")
        .trim();
      if (text && seen[seen.length - 1] !== text) seen.push(text);
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, HERO_STATUS);
}
const statuses = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { seenStatuses: string[] }).seenStatuses,
  );

test("offline: the recorded demo tells the whole story, step by step, without a backend", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await offline(page);
  await page.goto("/");

  await expect(
    page.getByRole("heading", {
      name: "Fail in simulation. Win in reality.",
      level: 1,
    }),
  ).toBeVisible();

  // The first Tab stop is the skip link, and it works.
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.id))
    .toBe("main");

  await expect(
    page.getByRole("radiogroup", { name: "Choose a world" }).getByRole("radio"),
  ).toHaveCount(6);
  // The sixth gate needs a server to read the case: without one it is closed, and says why.
  const own = page.getByRole("radio", { name: /^Your own case/ });
  await expect(own).toHaveAttribute("aria-disabled", "true");
  await expect(own).toHaveAccessibleDescription(
    /Needs the backend, which is not reached\./,
  );
  // Without a backend the recording is the way in, and everything live says why it is off.
  await expect(
    page.getByRole("radio", { name: "Recording", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("button", { name: /^System status: Backend offline/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: /^OFFLINE\. The backend cannot be reached/ }),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Story", exact: true }).check();
  await expect(page.getByText("Offline", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Launch/ })).toBeDisabled();
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await expect(page.getByRole("button", { name: /^Launch/ })).toBeEnabled();

  // Paced reveal: the status names the actor and the step, not just "running".
  await recordStatuses(page);
  await playRecorded(page);
  await expect(
    page.getByRole("heading", { name: "Simulation Arena", level: 1 }),
  ).toBeVisible();
  await expect
    .poll(() => statuses(page), { timeout: 20000 })
    .toEqual(
      expect.arrayContaining([
        expect.stringContaining("Historian is recalling verified lessons"),
        expect.stringContaining("Baseline plan: the decision as submitted"),
        expect.stringContaining(
          "Nemesis is choosing an attack against plan v1",
        ),
        expect.stringContaining(
          "Verifier is executing EC-LOAD-TIMEOUT (seed 42)",
        ),
        expect.stringContaining(
          "Strategist is revising the plan after a verified failure",
        ),
      ]),
    );
  await expect(page.getByLabel("Round 1 of 3")).toBeVisible();

  await page.getByRole("button", { name: "Pause" }).click();
  const frozen = await status(page).innerText();
  await page.waitForTimeout(1600);
  expect(await status(page).innerText()).toBe(frozen);
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  // The close-up on a proved failure: go back to the start, then step forward until the
  // Verifier's verdict is the last event. The number is the executed test's own measurement (90%
  // of the payments timed out), and the chips the zoom would crop step aside.
  await page.getByRole("slider", { name: "Scrub through the run" }).fill("0");
  const closeup = page.locator('.killcam[data-on="true"] .killcam-reading');
  for (let step = 0; step < 12 && (await closeup.count()) === 0; step++)
    await page.getByRole("button", { name: "Step forward" }).click();
  await expect(closeup.locator(".killcam-number")).toHaveAttribute(
    "data-value",
    "90",
  );
  await expect(closeup).toContainText("EC-LOAD-TIMEOUT");
  await expect(closeup).toContainText("timeouts");
  await expect(page.locator('.camera[data-closeup="true"]')).toHaveCSS(
    "transform",
    /matrix\(1\.5, 0,/,
  );
  await expect(
    page.locator('.camera[data-closeup="true"] .test-chips'),
  ).toHaveCSS("opacity", "0");
  // Hindsight's counter would slide under the dock in the zoom, so it steps aside too.
  await expect(page.locator('.camera[data-closeup="true"] .stored')).toHaveCSS(
    "opacity",
    "0",
  );

  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(status(page)).toContainText(
    "Run complete · plan v3 passes 5 of 5 executed checks",
  );
  await expect(page.getByTestId("scene-result")).toBeVisible();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ticket booking" }),
  ).toHaveAttribute("aria-pressed", "true");

  // The scene is the story; Inspect is the same run as a graph of every node.
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await expect(
    page.getByLabel("Story progress").locator("[data-state=done]"),
  ).toHaveCount(6);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(
    inspector.getByText("Where this run verified them again"),
  ).toBeVisible();

  // Mouse: a click on a graph node opens it, a second click closes it again.
  const node = page.locator("#node-test-1-TK-PAY-AFTER-EXPIRY");
  await node.click();
  await expect(
    inspector.getByRole("heading", { name: "TK-PAY-AFTER-EXPIRY" }),
  ).toBeVisible();
  await node.click();
  await expect(
    inspector.getByRole("heading", { name: "Recalled lessons" }),
  ).toBeVisible();

  // Keyboard: open a node with Enter, read the before/after, close with Escape.
  await node.focus();
  await page.keyboard.press("Enter");
  await expect(
    inspector.getByText("2 customers hold the same seat (limit 1)"),
  ).toBeVisible();
  await expect(inspector.getByText("Before and after the fix")).toBeVisible();
  await expect(inspector.getByText("atomic seat updates")).toBeVisible();
  await expect(
    inspector.getByText("Swarm · hypothetical, not measured"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    inspector.getByRole("button", { name: /Close inspector/ }),
  ).toHaveCount(0);
  await expect(node).toBeFocused();

  // Battle Room: a card per round; the violated clauses and the fix sit in the round's sheet.
  await page
    .getByRole("group", { name: "Story chapters" })
    .getByRole("button", { name: /E-commerce/ })
    .click();
  await place(page, "Battle Room").click();
  await expect(
    page.getByRole("heading", { name: "Round 1", exact: true }),
  ).toBeVisible();
  // The finished run's status stays with the places that read the run.
  await expect(
    page.getByRole("status").filter({ hasText: "Run complete" }),
  ).toBeVisible();
  await expect(page.getByText("EC-LOAD-TIMEOUT").first()).toBeVisible();
  await expect(page.getByLabel("Final regression")).toBeVisible();
  await page.getByRole("button", { name: "Details of round 1" }).click();
  const sheet = page.getByRole("dialog", { name: "Round 1 in full" });
  await sheet.locator(".result-card summary").first().click();
  await expect(
    sheet.getByText("90.0% of 10,000 payments timed out (limit 1%)").first(),
  ).toBeVisible();
  await expect(
    sheet.getByText("Before and after the fix").first(),
  ).toBeVisible();
  await expect(sheet.getByText("Before · plan v1").first()).toBeVisible();
  await expect(sheet.getByText("After · plan v2").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await place(page, "Memory Vault").click();
  await expect(
    page.getByRole("heading", { name: "The lesson outlives the scenario." }),
  ).toBeVisible();
  await expect(page.getByTestId("lesson-node")).toHaveCount(3);
  await expect(page.getByTestId("transfer-link")).toHaveCount(2);

  await place(page, "Intelligence Lab").click();
  await expect(
    page.locator(".lab").getByText("Can’t reach the backend"),
  ).toBeVisible();
  await expect(
    page.locator(".lab").getByRole("button", { name: "Try again" }),
  ).toBeVisible();
  // The benchmark view carries no status of the finished run.
  await expect(
    page.getByRole("status").filter({ hasText: "Run complete" }),
  ).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("phone width: every screen fits without sideways scrolling and the tab bar works", async ({
  page,
}) => {
  await offline(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  expect(await fits()).toBe(true);
  await playRecorded(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
  for (const name of [
    "Simulation Arena",
    "Battle Room",
    "Memory Vault",
    "Intelligence Lab",
    "Decision Studio",
  ]) {
    await place(page, name).click();
    await expect(
      name === "Decision Studio"
        ? page.getByRole("heading", { name: /Fail in simulation/, level: 1 })
        : page.getByRole("heading", { name, level: 1 }),
    ).toBeVisible();
    expect(await fits(), name).toBe(true);
    await expectLampsOnScreen(page, name);
  }
  const bar = await page
    .getByRole("navigation", { name: "Main navigation" })
    .boundingBox();
  expect(bar?.y).toBeGreaterThan(700);
  // Phones get the readable list instead of a canvas that would shrink the text.
  await place(page, "Simulation Arena").click();
  await expect(page.getByTestId("arena-stage")).toBeVisible();
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await expect(page.locator(".react-flow")).toHaveCount(0);
  await expect(page.locator("#node-test-1-TK-PAY-AFTER-EXPIRY")).toBeVisible();
  expect(await fits(), "inspect").toBe(true);
});

// With the recorded real-model run the rail holds the world badge, two provenance badges and the
// lamps; the words of the badges used to push the lamps off the screen on a phone.
for (const width of [390, 360]) {
  test(`phone width ${width}: a real-model recording leaves the lamps on screen on every place`, async ({
    page,
  }) => {
    await offline(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expectLampsOnScreen(page, "Home");
    await playRealRecording(page);
    await page.getByRole("button", { name: "Skip to result" }).click();
    for (const name of [
      "Simulation Arena",
      "Battle Room",
      "Memory Vault",
      "Intelligence Lab",
      "Decision Studio",
    ]) {
      await place(page, name).click();
      await expect(
        name === "Decision Studio"
          ? page.getByRole("heading", { name: /Fail in simulation/, level: 1 })
          : page.getByRole("heading", { name, level: 1 }),
      ).toBeVisible();
      await expectLampsOnScreen(page, name);
    }
  });
}

test("the recorded real-model run is labelled as both, keeps its unresolved failure and logs nothing", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (error) =>
    problems.push(`page error: ${error.message}`),
  );
  page.on("console", (message) => {
    // `offline` aborts the API calls on purpose; the browser logs each one.
    if (message.text().startsWith("Failed to load resource")) return;
    if (["error", "warning"].includes(message.type()))
      problems.push(`console ${message.type()}: ${message.text()}`);
  });
  await offline(page);
  await page.goto("/");
  await playRealRecording(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(status(page)).toContainText("passes 2 of 2");
  await expect(page.locator('.provenance[data-kind="recorded"]')).toBeVisible();
  await expect(page.locator('.provenance[data-kind="real"]')).toBeVisible();

  // The real model attacked the same test in several rounds; each round is listed once.
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(
    inspector.getByText("Where this run verified them again"),
  ).toBeVisible();
  expect(
    await inspector.getByText(/^TK-PAY-AFTER-EXPIRY \(round \d\)/).count(),
  ).toBeGreaterThan(1);

  // The first chapter ends with a check the model never got to pass, and says so.
  await page
    .getByRole("group", { name: "Story chapters" })
    .getByRole("button", { name: /E-commerce/ })
    .click();
  await expect(page.getByText(/passes 1 of 2 executed checks/)).toBeVisible();
  await place(page, "Battle Room").click();
  await expect(page.getByText("1 unresolved")).toBeVisible();
  expect(problems).toEqual([]);
});

test("tablet width: the dock floats at the bottom and every screen still fits", async ({
  page,
}) => {
  await offline(page);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  const dock = await page.locator(".dock").boundingBox();
  // A floating pill, centred, not a bar across the screen.
  expect(dock!.width).toBeLessThan(560);
  expect(Math.abs(dock!.x + dock!.width / 2 - 384)).toBeLessThan(4);
  expect(dock!.y).toBeGreaterThan(900);
  await expect(place(page, "Battle Room")).toBeVisible();
  await playRecorded(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
  for (const name of [
    "Simulation Arena",
    "Battle Room",
    "Memory Vault",
    "Intelligence Lab",
    "Decision Studio",
  ]) {
    await place(page, name).click();
    await expect(
      name === "Decision Studio"
        ? page.getByRole("heading", { name: /Fail in simulation/, level: 1 })
        : page.getByRole("heading", { name, level: 1 }),
    ).toBeVisible();
    expect(await fits(), name).toBe(true);
  }
});

for (const { width, height } of [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
] as const) {
  test(`at ${width} x ${height} the six gates and Launch sit above the dock`, async ({
    page,
  }) => {
    await offline(page);
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const gates = page
      .getByRole("radiogroup", { name: "Choose a world" })
      .getByRole("radio");
    await expect(gates).toHaveCount(6);
    const dock = page.getByRole("navigation", { name: "Main navigation" });
    const above = async (target: Locator) => {
      const box = await target.boundingBox();
      const dockBox = await dock.boundingBox();
      return box !== null && dockBox !== null && box.y + box.height < dockBox.y;
    };
    // The gates rise into place: wait for them to stop, then measure the last one.
    await expect.poll(() => above(gates.last())).toBe(true);
    await expect
      .poll(() => above(page.getByRole("button", { name: /^Launch/ })))
      .toBe(true);
  });
}

test("reduced motion shows the finished story at once and keeps the controls honest", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await offline(page);
  await page.goto("/");
  await playRecorded(page);
  await expect(status(page)).toContainText("Run complete", { timeout: 3000 });
  await expect(page.getByRole("button", { name: "Pause" })).toHaveCount(0);
  const animations = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.playState === "running").length,
  );
  expect(animations).toBe(0);
  // The camera stays put and the kill cam shows no zoom: the finished scene is still.
  await expect(page.locator(".camera")).toHaveCSS(
    "transform",
    "matrix(1, 0, 0, 1, 0, 0)",
  );
});

test("live states: configuration problems are explained, never hidden or faked", async ({
  page,
}) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        real_model_configured: false,
        memory_configured: true,
      },
    }),
  );
  await page.route("**/api/memory**", (route) =>
    route.fulfill({
      status: 503,
      json: {
        detail: "Hindsight recall unavailable; no experiences were invented.",
      },
    }),
  );
  await page.route("**/api/runs", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 503,
          json: {
            detail:
              "GROQ_API_KEY is absent; choose the labelled scripted provider.",
          },
        })
      : route.continue(),
  );
  await page.goto("/");
  await connected(page);

  await expect(page.getByRole("radio", { name: /Real model/ })).toBeDisabled();
  await expect(page.getByRole("radio", { name: "Scripted" })).toBeChecked();

  await page.getByRole("button", { name: /^Launch/ }).click();
  await expect(
    page.getByRole("heading", { name: "The run could not start" }).first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Traceback");

  await place(page, "Memory Vault").click();
  await expect(page.getByText("Hindsight did not answer")).toBeVisible();
  await expect(page.getByRole("button", { name: /Try again/ })).toBeVisible();
});

test("keyboard focus is always visible", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  for (let index = 0; index < 4; index++) await page.keyboard.press("Tab");
  const outline = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(outline.style).not.toBe("none");
  expect(outline.width).toBeGreaterThanOrEqual(2);
});

test("the Home flags a low quota while the real model is chosen", async ({
  page,
}) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        real_model_configured: true,
        memory_configured: true,
        models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
        quota: {
          limit: 100,
          remaining: 12,
          tokens_per_minute: 8000,
          as_of: 1797443468,
        },
      },
    }),
  );
  await page.goto("/");

  // With a key the real model is the default; the chip says how few requests are left.
  await place(page, "Decision Studio").click();
  await expect(page.getByRole("radio", { name: /Real model/ })).toBeChecked();
  await expect(page.getByText(/12 left/)).toBeVisible();
  await page.getByRole("radio", { name: "Scripted" }).check();
  await expect(page.getByText(/12 left/)).toHaveCount(0);
});

test("the Home offers Gemini and Groq when both have a key, defaults to Gemini and launches the one chosen", async ({
  page,
}) => {
  const gemini = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
  ];
  const groq = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  const launched: Record<string, unknown>[] = [];
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        real_model_configured: true,
        real_provider: "gemini",
        memory_configured: true,
        models: gemini,
        quota: null,
        providers: {
          gemini: {
            configured: true,
            models: gemini,
            quota: {
              provider: "gemini",
              limit: 400,
              used: 392,
              remaining: 8,
              per_minute: 20,
              tokens_per_minute: null,
              wait_seconds: 0,
              as_of: 1797508903,
            },
          },
          groq: {
            configured: true,
            models: groq,
            quota: {
              provider: "groq",
              limit: 100,
              remaining: 60,
              tokens_per_minute: 8000,
              as_of: 1797508903,
            },
          },
        },
      },
    }),
  );
  // Refusing the run is the cheapest way to read exactly what the Home sent.
  await page.route("**/api/runs", (route) => {
    launched.push(route.request().postDataJSON());
    return route.fulfill({
      status: 503,
      json: {
        detail:
          "GEMINI_API_KEY is absent; choose the labelled scripted provider.",
      },
    });
  });
  await page.goto("/");

  // The provider choice lives in the Customize sheet; Gemini is the default.
  await page.getByRole("button", { name: /Customize/ }).click();
  const choice = page.getByRole("radiogroup", { name: "Real model provider" });
  await expect(choice.getByRole("radio")).toHaveCount(2);
  await expect(choice.getByRole("radio", { name: "Gemini" })).toBeChecked();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(
    page.getByRole("radio", { name: /Real model/ }),
  ).toHaveAccessibleName(/Gemini · gemini-3\.5-flash-lite/);
  // Gemini's own cap is nearly spent: the chip says so, in Gemini's words.
  await expect(page.getByText(/8 left/)).toBeVisible();

  await page.getByRole("button", { name: /^Launch/ }).click();
  await expect(
    page.getByRole("heading", { name: "The run could not start" }).first(),
  ).toBeVisible();
  await expect(page.getByText(/no Gemini key/).first()).toBeVisible();
  expect(launched[0]).toMatchObject({ provider: "gemini", swarm: false });

  await place(page, "Decision Studio").click();
  await page.getByRole("button", { name: /Customize/ }).click();
  await choice.getByRole("radio", { name: "Groq" }).check();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(
    page.getByRole("radio", { name: /Real model/ }),
  ).toHaveAccessibleName(/Groq · gpt-oss-120b/);
  await expect(page.getByText(/8 left/)).toHaveCount(0);
  await page.getByRole("button", { name: /^Launch/ }).click();
  await expect.poll(() => launched.length).toBe(2);
  expect(launched[1]).toMatchObject({ provider: "groq", swarm: false });
});
