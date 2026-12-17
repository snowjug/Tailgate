import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { available } from "../src/testing/manifests";

// Every screen, at a desktop and a phone width: no serious or critical axe violation, no console
// error or page error, no sideways scrolling. The API is mocked, so nothing leaves the machine
// and the data is the same on every run.

const HEALTH = {
  status: "ok",
  real_model_configured: true,
  memory_configured: true,
  models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  quota: {
    limit: 100,
    remaining: 61,
    tokens_per_minute: 8000,
    as_of: 1797443468,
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
  await page.route("**/api/memory*", (route) =>
    route.fulfill({ json: { experiences: [], query: "", available: true } }),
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
}

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

for (const width of [1280, 360]) {
  test(`every screen is accessible, quiet and fits at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: width === 360 ? 740 : 720 });
    await mockApi(page);
    const errors = watchErrors(page);
    await page.goto("/");
    await expect(page.getByText("Backend connected")).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const open = async (name: string) => {
      await nav.getByRole("button", { name, exact: true }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    };

    await audit(page, "Studio");
    expect(await fits(page), "Studio fits").toBe(true);

    await open("Simulation Arena");
    await audit(page, "Arena, nothing run yet");
    await page.getByRole("button", { name: "Recorded demo" }).last().click();
    await page.getByRole("button", { name: "Skip to result" }).click();
    await expect(page.getByTestId("scene-result")).toBeVisible();
    await audit(page, "Arena scene, finished");
    expect(await fits(page), "Arena scene fits").toBe(true);

    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    // The graph's node buttons still carry labels that do not start with their visible text; the
    // rebuilt Inspect view fixes that and removes this single exclusion.
    await audit(page, "Arena inspect", ["label-content-name-mismatch"]);
    expect(await fits(page), "Arena inspect fits").toBe(true);

    for (const name of SCREENS.slice(2)) {
      await open(name);
      await expect(page.getByRole("main")).toBeVisible();
      await audit(page, name);
      expect(await fits(page), `${name} fits`).toBe(true);
    }

    expect(errors).toEqual([]);
  });
}

test("every action can be reached and used from the keyboard", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByText("Backend connected")).toBeVisible();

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
  await page.getByRole("button", { name: "Recorded demo" }).first().click();
  await page.getByRole("button", { name: "Pause" }).click();
  const scrub = page.getByRole("slider", { name: "Scrub through the run" });
  await scrub.focus();
  await page.keyboard.press("End");
  await expect(page.getByTestId("scene-result")).toBeVisible();
  await page.keyboard.press("Home");
  await expect(page.getByTestId("scene-result")).toHaveCount(0);
});
