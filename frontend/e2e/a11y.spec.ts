import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { available, racing, trio, unavailable } from "../src/testing/manifests";
import { crawlLab, expectNoTbd, playRecorded } from "./helpers";

// Every screen, at a desktop and a phone width: no serious or critical axe violation, no console
// error or page error, no sideways scrolling, and never the placeholder the owner retired. The API
// is mocked, so nothing leaves the machine and the data is the same on every run.

const GEMINI = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
];
const GROQ = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
const GEMINI_QUOTA = {
  provider: "gemini",
  limit: 400,
  used: 12,
  remaining: 388,
  per_minute: 20,
  tokens_per_minute: null,
  wait_seconds: 0,
  as_of: 1797508903,
};
const GROQ_QUOTA = {
  provider: "groq",
  limit: 100,
  remaining: 61,
  tokens_per_minute: 8000,
  as_of: 1797443468,
};
// Both real providers configured: the Studio shows its provider choice as well.
const HEALTH = {
  status: "ok",
  real_model_configured: true,
  real_provider: "gemini",
  memory_configured: true,
  models: GEMINI,
  quota: GEMINI_QUOTA,
  providers: {
    gemini: { configured: true, models: GEMINI, quota: GEMINI_QUOTA },
    groq: { configured: true, models: GROQ, quota: GROQ_QUOTA },
  },
};

const SCREENS = [
  "Decision Studio",
  "Simulation Arena",
  "Battle Room",
  "Memory Vault",
  "Intelligence Lab",
];

async function mockApi(page: Page) {
  await page.route("**/api/health", (route) => route.fulfill({ json: HEALTH }));
  await page.route("**/api/evidence", (route) =>
    route.fulfill({ json: available() }),
  );
  await page.route("**/api/memory**", (route) =>
    route.fulfill({
      status: 503,
      json: { detail: "Hindsight is not reachable in this test." },
    }),
  );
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

async function audit(page: Page, name: string, ignore: string[] = []) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .disableRules(ignore)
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
  await expectNoTbd(page, name);
}

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

// The lamps in the rail say the backend answered: their button's name starts with it.
const connected = (page: Page) =>
  expect(
    page.getByRole("button", { name: /^System status: Backend connected/ }),
  ).toBeVisible();

const SIZES = [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
] as const;

for (const { width, height } of SIZES) {
  test(`every screen is accessible, quiet and fits at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height });
    await mockApi(page);
    const errors = watchErrors(page);
    await page.goto("/");
    await connected(page);

    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const open = async (name: string) => {
      await nav.getByRole("button", { name, exact: true }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    };

    await audit(page, "Home");
    expect(await fits(page), "Home fits").toBe(true);
    await page.getByRole("radio", { name: /Real model/ }).check();
    await audit(page, "Home, a real model chosen");
    expect(await fits(page), "Home with a real model fits").toBe(true);
    await page.getByRole("button", { name: /Customize/ }).click();
    // Audit the sheet where it comes to rest, not while it slides in.
    await page
      .getByRole("dialog", { name: "Customize the run" })
      .evaluate((element) =>
        Promise.all(
          element.getAnimations().map((animation) => animation.finished),
        ),
      );
    await audit(page, "Home, the Customize sheet");
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("radio", { name: "Scripted" }).check();

    await open("Simulation Arena");
    await audit(page, "Arena, nothing run yet");
    await page.getByRole("button", { name: "Recorded demo" }).last().click();
    await page.getByRole("button", { name: "Skip to result" }).click();
    await expect(page.getByTestId("scene-result")).toBeVisible();
    await audit(page, "Arena scene, finished");
    expect(await fits(page), "Arena scene fits").toBe(true);
    await page.getByRole("button", { name: "What changed" }).click();
    await page
      .getByRole("dialog", { name: "What changed" })
      .evaluate((element) =>
        Promise.all(
          element.getAnimations().map((animation) => animation.finished),
        ),
      );
    await audit(page, "Arena, what changed");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await expect(page.getByTestId("arena-inspect")).toBeVisible();
    await audit(page, "Arena inspect");
    expect(await fits(page), "Arena inspect fits").toBe(true);

    for (const name of SCREENS.slice(2)) {
      await open(name);
      await expect(page.getByRole("main")).toBeVisible();
      await audit(page, name);
      expect(await fits(page), `${name} fits`).toBe(true);
    }

    // The Lab again, once for each state it can be in. Every benchmark it lists is chosen in turn,
    // then its Data drawer is opened: no placeholder, no sideways scrolling, and axe stays quiet.
    await crawlLab(page, "Lab, one benchmark", audit);
    for (const [state, evidence, phase] of [
      ["Lab, three benchmarks", trio(), "available"],
      ["Lab, one being measured", racing(), "available"],
      ["Lab, no benchmark", unavailable(), "unavailable"],
    ] as const) {
      await page.route("**/api/evidence", (route) =>
        route.fulfill({ json: evidence }),
      );
      await open("Battle Room");
      await open("Intelligence Lab");
      await expect(
        page.locator(`.lab[data-evidence="${phase}"]`),
      ).toBeVisible();
      await crawlLab(page, state, audit);
    }

    expect(errors).toEqual([]);
  });
}

test("every action can be reached and used from the keyboard", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto("/");
  await connected(page);

  // Worlds are one radio group: Tab lands on the chosen one, the arrows move the choice.
  const worlds = page.getByRole("radiogroup", { name: "Choose a world" });
  await worlds.getByRole("radio", { checked: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    worlds.getByRole("radio", { name: /^Ticket booking/ }),
  ).toBeChecked();
  await expect(
    worlds.getByRole("radio", { name: /^Ticket booking/ }),
  ).toBeFocused();

  // The scene is steppable without a pointer.
  await playRecorded(page);
  await page.getByRole("button", { name: "Pause" }).click();
  const scrub = page.getByRole("slider", { name: "Scrub through the run" });
  await scrub.focus();
  await page.keyboard.press("End");
  await expect(page.getByTestId("scene-result")).toBeVisible();
  await page.keyboard.press("Home");
  await expect(page.getByTestId("scene-result")).toHaveCount(0);
});
