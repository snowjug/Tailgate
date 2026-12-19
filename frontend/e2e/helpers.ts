import { expect, type Page } from "@playwright/test";

// What the specs share: how to reach a place and how to play the recorded story through the Home.

export const offline = (page: Page) =>
  page.route("**/api/**", (route) => route.abort());

// The placeholder the owner retired. A person reads the text, the names and the titles on the
// page, so none of them may say it, hidden screen-reader text included.
export async function expectNoTbd(page: Page, where: string) {
  const seen = await page.evaluate(() => {
    const found = [document.body.innerText];
    document.querySelectorAll("[title],[aria-label]").forEach((node) => {
      for (const name of ["title", "aria-label"]) {
        const value = node.getAttribute(name);
        if (value) found.push(value);
      }
    });
    return found.join("\n");
  });
  expect(seen, `${where}: the text TBD is on the page`).not.toMatch(/\bTBD\b/);
}

// The Lab's Data drawer, open and at rest: it slides in, and a check must not meet it mid-move.
export async function openData(page: Page) {
  await page.getByRole("button", { name: "Data", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Data" });
  await expect(drawer).toBeVisible();
  await expect
    .poll(() =>
      drawer.evaluate((element) => getComputedStyle(element).transform),
    )
    .toBe("none");
  return drawer;
}

// The Lab as it is now, once for each benchmark it lists (once when it lists none): the page, then
// its Data drawer open. `check` is the spec's own audit, so every state is held to the same rules,
// and none may scroll sideways.
export async function crawlLab(
  page: Page,
  state: string,
  check: (page: Page, name: string) => Promise<void>,
) {
  const chips = page
    .getByRole("radiogroup", { name: "Benchmark" })
    .getByRole("radio");
  const listed = await chips.count();
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  for (let index = 0; index < Math.max(listed, 1); index++) {
    let name = state;
    if (listed) {
      await chips.nth(index).click();
      name = `${state}, ${await chips.nth(index).locator(".chip-tag").innerText()}`;
    }
    await check(page, name);
    expect(await fits(), `${name} fits`).toBe(true);
    const drawer = await openData(page);
    await check(page, `${name}, the Data drawer`);
    expect(await fits(), `${name}, the Data drawer fits`).toBe(true);
    expect(
      await drawer.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
      `${name}, the Data drawer does not scroll sideways`,
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
  }
}

// A place in the dock: its long name is the button's accessible name.
export const place = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

// The lamps are the way to the system status and its "Try again". The badges beside them must
// never push them off the screen: the button's whole box has to sit inside the viewport.
export async function expectLampsOnScreen(page: Page, where: string) {
  const box = await page
    .getByRole("button", { name: /^System status/ })
    .boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box, `${where}: the lamps are on the page`).not.toBeNull();
  if (!box) return;
  expect(box.x, `${where}: the lamps start on screen`).toBeGreaterThanOrEqual(
    0,
  );
  expect(
    box.x + box.width,
    `${where}: the lamps end on screen`,
  ).toBeLessThanOrEqual(width);
}

// The Home's launch bar: choose the recording and launch it. Without a backend this is the
// default, so checking it again changes nothing.
export async function playRecorded(page: Page) {
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
}

// The same through the recorded real-model run, when the build ships one.
export async function playRealRecording(page: Page) {
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await page.getByRole("radio", { name: "Recorded real model" }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
}

// The status the Arena announces, read from the live region next to the scene.
export const HERO_STATUS = "[data-testid=arena-hero] [role=status]";
export const status = (page: Page) => page.locator(HERO_STATUS);
