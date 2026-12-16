import { expect, test } from "@playwright/test";

test("offline replay works across the five product screens without a backend", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Great decisions deserve a challenge." }),
  ).toBeVisible();
  await expect(page.getByText("Offline replay ready")).toBeVisible();
  await page.getByRole("button", { name: "Explore recorded replay" }).click();
  await expect(
    page.getByText("RECORDED REPLAY", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Report ready" })).toBeVisible(
    { timeout: 15000 },
  );
  await expect(page.locator(".react-flow__node")).not.toHaveCount(0);
  await expect(page.locator(".react-flow__node").last()).toBeVisible();
  await page.getByRole("button", { name: "Battle Room", exact: true }).click();
  await expect(
    page.getByText("EC-LOAD-TIMEOUT", { exact: true }).first(),
  ).toBeVisible();
  await page.locator(".evidence").first().locator("summary").click();
  await expect(
    page.getByText("Timeout rate <= 1% and no retry storm").first(),
  ).toBeVisible();
  await page.getByLabel("Replay scenario").selectOption("ticketing");
  await expect(page.getByRole("heading", { name: "Report ready" })).toBeVisible(
    { timeout: 15000 },
  );
  await page.getByRole("button", { name: "Memory Vault", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The lesson outlives the scenario." }),
  ).toBeVisible();
  await expect(page.locator(".memory-card")).not.toHaveCount(0);
  await page
    .getByRole("button", { name: "Intelligence Lab", exact: true })
    .click();
  await expect(page.getByText("TBD", { exact: true })).toHaveCount(14);
  await expect(
    page.getByRole("button", { name: "Run real benchmark" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Decision Studio", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
