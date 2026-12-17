import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 } });

const offline = (page: Page) =>
  page.route("**/api/**", (route) => route.abort());

async function openRecordedVault(page: Page, { skip = true } = {}) {
  await offline(page);
  await page.goto("/");
  await page
    .getByRole("button", { name: /^Recorded demo/ })
    .first()
    .click();
  // Reduced motion shows the finished story at once, so there is nothing to skip.
  if (skip) await page.getByRole("button", { name: "Skip to result" }).click();
  await page
    .getByRole("button", { name: "Memory Vault", exact: true })
    .first()
    .click();
  await expect(page.getByTestId("vault-constellation")).toBeVisible();
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function serious(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((violation) =>
      ["serious", "critical"].includes(violation.impact ?? ""),
    )
    .map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
    );
}

test("the recorded Vault is a constellation of lessons with recalls only where a run reused one", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openRecordedVault(page);

  await expect(page.getByTestId("lesson-node")).toHaveCount(3);
  await expect(page.getByTestId("transfer-link")).toHaveCount(2);
  await expect(page.getByTestId("recall-link")).toHaveCount(1);
  const pulses = page.locator("[data-pulse]");
  await expect(pulses).toHaveCount(3);
  for (const pulse of await pulses.all())
    await expect(pulse.locator(".v-dot")).toHaveCount(1);
  await expect(
    page.getByTitle(/A saved run, replayed here\. Nothing is queried now/),
  ).toBeVisible();

  // A recall really travels: the dot of a pulse leaves the origin while the page is idle.
  const dot = pulses.first().locator(".v-dot");
  await expect
    .poll(
      () =>
        dot.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return `${Math.round(box.x)},${Math.round(box.y)}`;
        }),
      { timeout: 6000 },
    )
    .not.toBe(
      await dot.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return `${Math.round(box.x)},${Math.round(box.y)}`;
      }),
    );
  expect(await sideways(page)).toBe(0);
  expect(errors).toEqual([]);
});

test("every node is a button: Enter opens the details, Escape closes them and returns focus", async ({
  page,
}) => {
  await openRecordedVault(page);
  const node = page.getByTestId("lesson-node").first();
  await node.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByTestId("vault-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText(
    "Bound demand admission to sustainable processing capacity.",
  );
  await expect(drawer).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(node).toBeFocused();

  await node.hover();
  await expect(page.locator(".v-tip")).toContainText("Bound demand admission");
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByTestId("vault-list")).toBeVisible();
  await expect(page.getByTestId("vault-constellation")).toHaveCount(0);
});

test("reduced motion shows the finished scene at once, with static recall links", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openRecordedVault(page, { skip: false });
  await expect(page.getByTestId("lesson-node")).toHaveCount(3);
  const running = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.playState === "running").length,
  );
  expect(running).toBe(0);
  const hidden = await page.evaluate(
    () =>
      [...document.querySelectorAll<SVGElement>(".v-pop")].filter(
        (element) => getComputedStyle(element).opacity !== "1",
      ).length,
  );
  expect(hidden).toBe(0);
  await expect(page.locator(".v-dot").first()).toBeHidden();
});

test("the open details, the list view and the phone sheet have no serious accessibility violations", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openRecordedVault(page, { skip: false });
  await page.getByTestId("lesson-node").first().click();
  await expect(page.getByTestId("vault-drawer")).toBeVisible();
  expect(await serious(page), "details panel").toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByTestId("vault-list")).toBeVisible();
  expect(await serious(page), "list view").toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByTestId("vault-list")
    .getByRole("button", { name: /Bound demand/ })
    .first()
    .click();
  await expect(page.getByTestId("vault-drawer")).toBeVisible();
  expect(await serious(page), "phone sheet").toEqual([]);
});

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [768, 1024],
] as const) {
  test(`${width}x${height}: no sideways scroll, and the details sheet stays on screen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openRecordedVault(page);
    expect(await sideways(page)).toBe(0);
    const node = page.getByTestId("lesson-node").first();
    await node.click();
    const drawer = page.getByTestId("vault-drawer");
    await expect(drawer).toBeVisible();
    // Measure the sheet where it comes to rest, not while it slides in.
    await drawer.evaluate((element) =>
      Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      ),
    );
    const box = await drawer.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height + 1);
    expect(await sideways(page)).toBe(0);
    // The page scrolls the selected node above the sheet instead of leaving it underneath.
    await expect
      .poll(async () => {
        const nodeBox = await node.boundingBox();
        return nodeBox!.y + nodeBox!.height <= box!.y + 2;
      })
      .toBe(true);
  });
}
