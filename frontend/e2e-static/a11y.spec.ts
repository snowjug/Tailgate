import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { crawlLab, expectNoTbd, playRecorded } from "../e2e/helpers";

// The Pages build, every screen, at the three widths the redesign is judged at: no serious or
// critical axe violation, nothing logged to the console, no sideways scrolling, and never the
// placeholder the owner retired. There is no backend, so everything shown is a recording or
// committed evidence.

const SIZES = [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
] as const;

const open = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true })
    .click();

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
  await expectNoTbd(page, name);
}

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

for (const size of SIZES)
  test(`the static page is accessible, quiet and fits at ${size.width}px`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    const problems: string[] = [];
    page.on("pageerror", (error) =>
      problems.push(`page error: ${error.message}`),
    );
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type()))
        problems.push(`console ${message.type()}: ${message.text()}`);
    });
    await page.goto("./");

    await audit(page, "Home");
    expect(await fits(page), "Home fits").toBe(true);
    await page.getByRole("button", { name: /Customize/ }).click();
    await page
      .getByRole("dialog", { name: "Customize the run" })
      .evaluate((element) =>
        Promise.all(
          element.getAnimations().map((animation) => animation.finished),
        ),
      );
    await audit(page, "Home, the Customize sheet");
    await page.getByRole("button", { name: "Close" }).click();

    await open(page, "Simulation Arena");
    await audit(page, "Arena, nothing run yet");
    await open(page, "Decision Studio");
    await playRecorded(page);
    await page.getByRole("button", { name: "Skip to result" }).click();
    await expect(page.getByTestId("scene-result")).toBeVisible();
    await audit(page, "Arena scene, finished");
    expect(await fits(page), "Arena scene fits").toBe(true);
    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await expect(page.getByTestId("arena-inspect")).toBeVisible();
    await audit(page, "Arena inspect");
    expect(await fits(page), "Arena inspect fits").toBe(true);

    for (const name of ["Battle Room", "Memory Vault", "Intelligence Lab"]) {
      await open(page, name);
      await expect(page.getByRole("main")).toBeVisible();
      if (name === "Intelligence Lab")
        await expect(
          page.locator('.lab[data-evidence="available"]'),
        ).toBeVisible();
      await audit(page, name);
      expect(await fits(page), `${name} fits`).toBe(true);
    }

    // The Lab again: every benchmark the export lists, each with its Data drawer open, and then
    // with no evidence at all.
    await crawlLab(page, "Lab", audit);
    await page.route("**/evidence/index.json", (route) =>
      route.fulfill({
        json: { generated_at: "2026-01-01T00:00:00+00:00", benchmarks: [] },
      }),
    );
    await open(page, "Battle Room");
    await open(page, "Intelligence Lab");
    await expect(
      page.locator('.lab[data-evidence="unavailable"]'),
    ).toBeVisible();
    await crawlLab(page, "Lab, no benchmark", audit);
    expect(problems).toEqual([]);
  });
