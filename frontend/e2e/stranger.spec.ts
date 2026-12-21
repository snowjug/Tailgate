import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { gradeOf, longestSentence } from "../src/copy/readability";
import { expectPlain, readable, stranger, storyLines } from "./plain";

// The stranger-path test: a person who has never seen Tailgate and has nothing stored in their
// browser opens the page and, in at most three actions, watches the narrated example and reaches
// the result card. Every sentence they are told is plain, readable and large enough; the page is
// quiet and fits the screen at a phone's width and a laptop's. The server is not there (the example
// is a recording), so nothing here depends on a backend.

test.use({ storageState: stranger });

const SIZES = [
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
] as const;

const COLOUR = ["color-contrast"];

async function noSeriousViolation(page: Page, where: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const serious = results.violations
    .filter((item) => ["serious", "critical"].includes(item.impact ?? ""))
    .map(
      (item) =>
        `${item.id}: ${item.nodes
          .slice(0, 2)
          .map((node) => node.target.join(" "))
          .join(" | ")}`,
    );
  expect(serious, `${where}: axe`).toEqual([]);
  // Contrast is a rule of its own here, so a failure names the pair and not only the rule.
  expect(
    results.violations.filter((item) => COLOUR.includes(item.id)),
    `${where}: contrast`,
  ).toEqual([]);
}

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Where something is on the screen; it is an error for it not to be there at all.
async function boxOf(place: Locator): Promise<Box> {
  const box = await place.boundingBox();
  if (!box) throw new Error("it is not on the screen");
  return box;
}

// Whether two boxes leave each other room: neither covers any of the other.
const apart = (a: Box, b: Box) =>
  a.y + a.height <= b.y ||
  b.y + b.height <= a.y ||
  a.x + a.width <= b.x ||
  b.x + b.width <= a.x;

for (const size of SIZES)
  test(`a stranger understands the example at ${size.width} px, in two actions`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      // The refused requests of a page with no server are the browser's own report of them.
      if (
        ["error", "warning"].includes(message.type()) &&
        !/Failed to load resource/.test(message.text())
      )
        errors.push(`${message.type()}: ${message.text()}`);
    });
    await page.setViewportSize(size);
    // No server: the example is a recording, and the page says nothing is wrong with that.
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/");

    // What this is, said before anything else: one plain sentence under the headline.
    await expect(
      page.getByRole("heading", {
        name: "Fail in simulation. Win in reality.",
        level: 1,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/^An AI makes a plan\. Another AI tries to break it\./),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Why trust it?" }),
    ).toBeVisible();

    // A first visit is offered the tour in the flow, under the headline: it covers nothing and it is
    // the visitor's to take or leave. The headline is whole in the window, and the offer sits clear of
    // what the visitor came to read and press.
    const invite = page.getByTestId("tour-invite");
    await expect(invite).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("tour")).toHaveCount(0);
    const [offer, headline, example, start] = await Promise.all(
      [
        invite,
        page.getByRole("heading", { level: 1 }),
        page.getByRole("button", { name: /Watch an example/ }),
        page.locator("button.launch"),
      ].map(boxOf),
    );
    expect(headline.y, "the headline starts in the window").toBeGreaterThan(0);
    expect(headline.y + headline.height).toBeLessThanOrEqual(size.height);
    // The way to the example is on the first screen: its name stands above the dock that runs along
    // the bottom edge.
    expect(
      example.y + 30,
      "Watch an example is on the first screen",
    ).toBeLessThanOrEqual(size.height - 76);
    expect(start.y + start.height).toBeLessThanOrEqual(size.height - 76);
    expect(apart(offer, headline), "the offer clears the headline").toBe(true);
    expect(apart(offer, example), "the offer clears the example").toBe(true);
    expect(apart(offer, start), "the offer clears Start").toBe(true);
    await expectPlain(page, "the Home with the tour offered");
    await noSeriousViolation(page, "the Home with the tour offered");
    expect(await fits(page), "the Home fits").toBe(true);

    // Action 1: the example. It ends the offer, because the visitor has chosen what to do.
    await page.getByRole("button", { name: /Watch an example/ }).click();
    await expect(invite).toHaveCount(0);

    // The story is told in a caption of at least 16 px, in plain words, from the first second.
    const caption = page.locator("[data-testid=narrator] [role=status]");
    await expect(caption).toBeVisible({ timeout: 20_000 });
    await expect(caption).not.toHaveText("");
    const px = await caption.evaluate((node) =>
      parseFloat(getComputedStyle(node).fontSize),
    );
    expect(px, "the caption is at least 16 px").toBeGreaterThanOrEqual(16);
    await expectPlain(page, "the narrated example");
    await noSeriousViolation(page, "the narrated example");
    expect(await fits(page), "the Arena fits").toBe(true);

    // Action 2: skip to the end. The result card says what happened and what to do next.
    await page
      .getByRole("button", { name: /^Skip to the end/ })
      .first()
      .click();
    const card = page.getByTestId("result-card");
    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(card.getByRole("heading", { level: 2 })).toHaveText(
      /breaks the plan now|still breaks|needs more work|no verdict/,
    );
    await expect(
      card.getByRole("group", { name: "What to do next" }),
    ).toBeVisible();
    for (const name of ["Try another situation", "Save the summary as a file"])
      await expect(card.getByRole("button", { name })).toBeVisible();
    await expectPlain(page, "the result card");
    await noSeriousViolation(page, "the result card");
    expect(await fits(page), "the result card fits").toBe(true);

    // The story so far holds every line: each is short, plain and easy to read.
    const open = page.getByRole("button", { name: "Read the whole result" });
    if (await open.count()) await open.click();
    await page.locator(".result-story summary").click();
    const lines = await storyLines(page);
    expect(lines.length).toBeGreaterThan(10);
    for (const line of lines) {
      expect(
        longestSentence(line).words,
        `"${line}" is short`,
      ).toBeLessThanOrEqual(25);
      expect(gradeOf(line), `"${line}" is easy to read`).toBeLessThanOrEqual(
        12,
      );
    }
    const average =
      lines.reduce((sum, line) => sum + gradeOf(line), 0) / lines.length;
    expect(
      average,
      "the story reads at about grade 8 or easier",
    ).toBeLessThanOrEqual(8);
    // The card is the page's last word on the run: it never speaks in code.
    const everything = (await readable(page)).join(" ");
    expect(everything).not.toMatch(/\b[A-Z]{2}-[A-Z]+(?:-[A-Z]+)+\b/);
    expect(errors).toEqual([]);
  });

test("the tour is taken when it is asked for, and leaving it is remembered", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  const invite = page.getByTestId("tour-invite");
  await expect(invite).toBeVisible({ timeout: 10_000 });

  // Asking for it opens the five steps, which can be left at any step.
  await invite.getByRole("button", { name: "Show me around" }).click();
  const tour = page.getByTestId("tour");
  await expect(tour).toBeVisible();
  await expect(tour).toContainText("1 of 5");
  await expect(invite).toHaveCount(0);
  // The first step points at cards that are partly below the fold: the headline stays in the window.
  await page.waitForTimeout(800);
  const headline = await boxOf(page.getByRole("heading", { level: 1 }));
  expect(headline.y, "the page did not move off the headline").toBeGreaterThan(
    0,
  );
  await tour.getByRole("button", { name: "Skip the tour" }).click();
  await expect(tour).toHaveCount(0);

  // It was done once: a second visit is not offered it again, and the "?" still opens it.
  await page.reload();
  await expect(page.getByTestId("studio")).toBeVisible();
  await expect(page.getByTestId("tour-invite")).toHaveCount(0);
  await page.getByRole("button", { name: "Take a tour" }).first().click();
  await expect(page.getByTestId("tour")).toBeVisible();
});
