import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trio } from "../src/testing/manifests";
import {
  expectPlain,
  plainState,
  serve,
  skipToEnd,
  WORLD_RECORDS,
} from "./plain";

// The Plain view, held to what it promises: through each of the five worlds' recorded examples,
// from the Home to the Results and the Memory of the run, no word of the builders' language is on
// the page, and nothing scrolls sideways. The examples are recordings in the page itself; the
// server it talks to is one with no AI and no Memory. The Lab, with three published tests behind it,
// is held to the same, and the pages are held to axe at the four widths people use.

test.use({ storageState: plainState });

const WORLDS = [
  ["ecommerce", "A flash sale"],
  ["ticketing", "Booking tickets"],
  ["devops", "Releasing software"],
  ["banking", "Moving money"],
  ["logistics", "Shipping stock"],
] as const;

const SIZES = [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
] as const;

const offline = (page: Page) =>
  page.route("**/api/**", (route) => route.abort());

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

const place = (page: Page, brand: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: new RegExp(`${brand}\\)?$`) });

async function chooseWorld(page: Page, title: string) {
  await page
    .getByRole("radiogroup", { name: "Choose a situation" })
    .getByRole("radio", { name: title })
    .click();
}

async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((item) => ["serious", "critical"].includes(item.impact ?? ""))
    .map(
      (item) =>
        `${item.id}: ${item.nodes
          .slice(0, 2)
          .map((node) => node.target.join(" "))
          .join(" | ")}`,
    );
}

// The Lab with the three published tests behind it, as the server serves them.
async function serveLab(page: Page) {
  await page.route("**/api/**", (route) => route.abort());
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
    route.fulfill({ json: trio() }),
  );
}

for (const [world, title] of WORLDS)
  test(`the ${world} example is told without a word of the builders' language`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    // A server with no AI: the five situations can be chosen, and the example is a recording.
    await serve(page, () => WORLD_RECORDS[world]);
    await page.goto("/");

    await chooseWorld(page, title);
    await expectPlain(page, `the Home, ${world} chosen`);
    await page.getByText("Options").click();
    await expectPlain(page, `the Home, options open, ${world}`);
    expect(await fits(page), "the Home fits").toBe(true);

    await page.getByRole("button", { name: /Watch an example/ }).click();
    const caption = page.locator("[data-testid=narrator] [role=status]");
    await expect(caption).toBeVisible({ timeout: 20_000 });
    // Who played is said beside "Recorded": the script, not the AIs that the first screen describes.
    const head = page.locator(".hero-head");
    await expect(
      head.locator('.provenance[data-kind="recorded"]'),
    ).toBeVisible();
    await expect(head.locator('.provenance[data-kind="scripted"]')).toHaveText(
      /Fixed script/,
    );
    await expectPlain(page, `the first beat of the ${world} example`);
    // Let a few beats play, so that the pictures, the hud and the story list have words too.
    await page.waitForTimeout(6_000);
    await expectPlain(page, `the ${world} example, a few beats in`);
    expect(await fits(page), "the Arena fits").toBe(true);

    await skipToEnd(page).click();
    await expect(page.getByTestId("result-card")).toBeVisible({
      timeout: 20_000,
    });
    await expectPlain(page, `the ${world} result card`);

    await place(page, "Battle Room").click();
    await expect(page.getByTestId("result-card")).toBeVisible();
    await page.waitForTimeout(1_300);
    await expectPlain(page, `the ${world} Results screen`);
    expect(await fits(page), "the Results fit").toBe(true);

    await place(page, "Memory Vault").click();
    // The example saved lessons and keeps no notebook: the page says so, not "no lessons yet".
    await expect(
      page.getByText("This example did not keep its notebook"),
    ).toBeVisible();
    await expectPlain(page, `the Memory of the ${world} example`);
    expect(await fits(page), "the Memory page fits").toBe(true);
    expect(errors).toEqual([]);
  });

for (const size of SIZES) {
  test(`the Home, the example and the result pass axe at ${size.width} px`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await offline(page);
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: "Fail in simulation. Win in reality.",
      }),
    ).toBeVisible();
    expect(await seriousViolations(page), "the Home: axe").toEqual([]);
    expect(await fits(page), "the Home fits").toBe(true);

    await page.getByRole("button", { name: /Watch an example/ }).click();
    await expect(
      page.locator("[data-testid=narrator] [role=status]"),
    ).toBeVisible({ timeout: 20_000 });
    expect(await seriousViolations(page), "the example: axe").toEqual([]);
    expect(await fits(page), "the Arena fits").toBe(true);

    await skipToEnd(page).click();
    await expect(page.getByTestId("result-card")).toBeVisible({
      timeout: 20_000,
    });
    expect(await seriousViolations(page), "the result card: axe").toEqual([]);
    expect(await fits(page), "the result card fits").toBe(true);

    await place(page, "Battle Room").click();
    await page.waitForTimeout(1_300);
    expect(await seriousViolations(page), "the Results screen: axe").toEqual(
      [],
    );
    expect(await fits(page), "the Results screen fits").toBe(true);

    await place(page, "Memory Vault").click();
    await expect(
      page.getByRole("heading", { name: "What the app has learned" }),
    ).toBeVisible();
    expect(await seriousViolations(page), "the Memory page: axe").toEqual([]);
    expect(await fits(page), "the Memory page fits").toBe(true);
  });

  test(`the Lab is plain, and passes axe, at ${size.width} px`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await serveLab(page);
    await page.goto("/");
    await place(page, "Intelligence Lab").click();
    await page
      .locator('.lab:not([data-evidence="loading"])')
      .waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1_300);
    await expectPlain(page, "the Lab");
    expect(await seriousViolations(page), "the Lab: axe").toEqual([]);
    expect(await fits(page), "the Lab fits").toBe(true);

    await page.getByRole("button", { name: "Data", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Data" });
    await expect(drawer).toBeVisible();
    await expect
      .poll(() => drawer.evaluate((node) => getComputedStyle(node).transform))
      .toBe("none");
    await expectPlain(page, "the Lab's Data drawer");
    expect(await seriousViolations(page), "the Lab's Data: axe").toEqual([]);
  });
}
