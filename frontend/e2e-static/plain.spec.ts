import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expectPlain, skipToEnd } from "../e2e/plain";

// The replay in the Plain view, the way a stranger meets it on GitHub Pages: the Home says what the
// product is, the example is told in words, the result card says what happened, and the Memory and
// the Lab pages are in everyday words too. At the four widths people use: no serious or critical
// axe violation, a quiet console, no banned term, no sideways scroll. The page also names its
// picture, which is served as a PNG from under the sub-path.

const port = Number(process.env.STATIC_PORT ?? 4190);
test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: `http://127.0.0.1:${port}`,
        localStorage: [
          { name: "tailgate.view", value: "plain" },
          { name: "tailgate.tour", value: "done" },
        ],
      },
    ],
  },
});

const SIZES = [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
] as const;

const place = (page: Page, brand: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: new RegExp(`${brand}\\)?$`) });

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

async function serious(page: Page): Promise<string[]> {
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

for (const size of SIZES)
  test(`the replay is told in plain words, accessible and quiet at ${size.width}px`, async ({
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
    await expect(
      page.getByRole("heading", {
        name: "Fail in simulation. Win in reality.",
      }),
    ).toBeVisible();
    await expectPlain(page, "the replay Home");
    expect(await serious(page), "the replay Home: axe").toEqual([]);
    expect(await fits(page), "the replay Home fits").toBe(true);

    await page.getByRole("button", { name: /Watch an example/ }).click();
    await expect(
      page.locator("[data-testid=narrator] [role=status]"),
    ).toBeVisible({ timeout: 20_000 });
    await expectPlain(page, "the replay example");
    expect(await serious(page), "the replay example: axe").toEqual([]);
    expect(await fits(page), "the replay example fits").toBe(true);

    await skipToEnd(page).click();
    await expect(page.getByTestId("result-card")).toBeVisible({
      timeout: 20_000,
    });
    await expectPlain(page, "the replay result card");
    expect(await serious(page), "the replay result card: axe").toEqual([]);

    await place(page, "Memory Vault").click();
    await expect(
      page.getByRole("heading", { name: "What the app has learned" }),
    ).toBeVisible();
    await expectPlain(page, "the replay Memory page");
    expect(await serious(page), "the replay Memory page: axe").toEqual([]);
    expect(await fits(page), "the replay Memory page fits").toBe(true);

    await place(page, "Intelligence Lab").click();
    await page
      .locator('.lab:not([data-evidence="loading"])')
      .waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1_300);
    await expectPlain(page, "the replay Lab");
    expect(await serious(page), "the replay Lab: axe").toEqual([]);
    expect(await fits(page), "the replay Lab fits").toBe(true);
    expect(problems).toEqual([]);
  });

test("the replay names its picture, which is a PNG under the sub-path", async ({
  page,
  request,
}) => {
  await page.goto("./");
  const picture = await page
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  expect(picture).toMatch(/^https:\/\/[^/]+\/Tailgate\/og\.png$/);
  const response = await request.get("og.png");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  expect(await page.content()).not.toContain("%SITE%");
});
