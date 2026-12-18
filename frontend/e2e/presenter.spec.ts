import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { offline, playRecorded } from "./helpers";

test.use({ viewport: { width: 1280, height: 720 } });

// Presenter mode: P hides the rail and the dock so the story has the whole screen; Escape brings
// them back.
test("P presents the story full-bleed, keys switch screens, Escape returns, and it stays accessible", async ({
  page,
}) => {
  await offline(page);
  await page.goto("/");
  await playRecorded(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(page.getByTestId("scene-result")).toBeVisible();
  const head = page.locator(".hero-head");
  const before = await head.boundingBox();

  await page.keyboard.press("p");
  await expect(page.locator(".rail")).toBeHidden();
  await expect(page.locator(".dock")).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: "Esc" }),
  ).toBeVisible();
  // The control line moves up into the space the rail left.
  const during = await head.boundingBox();
  expect(during!.y).toBeLessThan(before!.y - 20);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations
      .filter((violation) =>
        ["serious", "critical"].includes(violation.impact ?? ""),
      )
      .map((violation) => violation.id),
  ).toEqual([]);

  // Nothing moves for a few seconds: the control line fades, and any key brings it back.
  await page.waitForTimeout(3600);
  await expect(head).toHaveCSS("opacity", "0");
  await page.keyboard.press("ArrowLeft");
  await expect(head).not.toHaveCSS("opacity", "0");

  await page.keyboard.press("3");
  await expect(
    page.getByRole("heading", { name: "Round 1", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("4");
  await expect(page.getByTestId("vault-constellation")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.locator(".rail")).toBeVisible();
  await expect(page.locator(".dock")).toBeVisible();
});

test("P does nothing while typing in a field", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Customize/ }).click();
  const box = page.getByRole("textbox", { name: "Decision" });
  await box.fill("");
  await box.pressSequentially("a plan with a p in it");
  await expect(box).toHaveValue("a plan with a p in it");
  await expect(page.locator(".rail")).toBeVisible();
});

test("the Present button in the Arena does the same", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await playRecorded(page);
  await page.getByRole("button", { name: "Present" }).click();
  await expect(page.locator(".rail")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator(".rail")).toBeVisible();
});
