import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 } });

// Presenter mode: P hides the chrome and gives the story the whole screen; Escape brings it back.
test("P presents the story full-bleed, keys switch screens, Escape returns, and it stays accessible", async ({
  page,
}) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page
    .getByRole("button", { name: /^Recorded demo/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(page.getByTestId("scene-result")).toBeVisible();
  const stage = page.getByTestId("arena-stage");
  const before = await stage.boundingBox();

  await page.keyboard.press("p");
  await expect(page.locator(".sidebar")).toBeHidden();
  await expect(page.locator(".topbar")).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: "Esc" }),
  ).toBeVisible();
  const during = await stage.boundingBox();
  expect(during!.height).toBeGreaterThan(before!.height + 60);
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

  // Nothing moves for a few seconds: the controls fade, and any key brings them back.
  await page.waitForTimeout(3600);
  await expect(page.locator(".controls")).toHaveCSS("opacity", "0");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".controls")).not.toHaveCSS("opacity", "0");

  await page.keyboard.press("3");
  await expect(page.getByRole("heading", { name: "Round 1" })).toBeVisible();
  await page.keyboard.press("4");
  await expect(page.getByTestId("vault-constellation")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar")).toBeVisible();
  await expect(page.locator(".topbar")).toBeVisible();
});

test("P does nothing while typing in a field", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  const box = page.getByRole("textbox", { name: "Decision" });
  await box.fill("");
  await box.pressSequentially("a plan with a p in it");
  await expect(box).toHaveValue("a plan with a p in it");
  await expect(page.locator(".sidebar")).toBeVisible();
});

test("the Present button in the Arena does the same", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page
    .getByRole("button", { name: /^Recorded demo/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Present" }).click();
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar")).toBeVisible();
});
