import { expect, test, type Page } from "@playwright/test";
import { available } from "../src/testing/manifests";
import { offline, place, playRecorded } from "./helpers";

// Every control a keyboard can reach shows where the focus is. The test walks the Tab order of
// each screen with the keyboard, and at every stop compares the pixels around the control while
// it has the focus with the same pixels once the focus has moved on: a stop that looks the same
// either way has no visible focus, whatever draws it (an outline, a shadow, a ring on a label
// or on a child).

test.use({ viewport: { width: 1280, height: 720 } });

const STOPS = 40;
const MARGIN = 10;
const VIEWPORT = { width: 1280, height: 720 };

interface Stop {
  name: string;
  clip: { x: number; y: number; width: number; height: number };
  wrapped: boolean;
}

// What has the focus now: its name, where it is, and whether the walk has been here before.
async function stopAt(page: Page): Promise<Stop | null> {
  return page.evaluate(
    ({ margin, size }) => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const seen = ((
        window as unknown as { seenStops?: WeakSet<Element> }
      ).seenStops ??= new WeakSet());
      const wrapped = seen.has(element);
      seen.add(element);
      const box = element.getBoundingClientRect();
      const x = Math.max(0, box.x - margin);
      const y = Math.max(0, box.y - margin);
      return {
        name:
          element.getAttribute("aria-label") ??
          element.textContent?.trim().slice(0, 40) ??
          element.tagName,
        clip: {
          x,
          y,
          width: Math.min(size.width - x, box.width + 2 * margin),
          height: Math.min(size.height - y, box.height + 2 * margin),
        },
        wrapped,
      };
    },
    { margin: MARGIN, size: VIEWPORT },
  );
}

// A place change pans the backdrop and cross-fades through a view transition for about a second.
// A picture taken meanwhile shows the transition's still snapshot, which never reacts to focus,
// so the walk starts once every finite animation has ended (the ambient ones loop for good).
const settled = (page: Page) =>
  page.evaluate(async () => {
    for (let attempt = 0; attempt < 80; attempt++) {
      const running = document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === "running" &&
            animation.effect?.getTiming().iterations !== Infinity,
        );
      if (running.length === 0) return;
      await new Promise((done) => setTimeout(done, 100));
    }
  });

// Walks the Tab order from the top of the page; returns how many stops it found and which of
// them look the same with and without the focus.
async function walk(page: Page) {
  await settled(page);
  await page.evaluate(() => {
    (window as unknown as { seenStops?: WeakSet<Element> }).seenStops =
      new WeakSet();
  });
  await page.mouse.click(2, 2);
  const unseen: string[] = [];
  let stops = 0;
  let previous: { stop: Stop; shot: Buffer } | null = null;
  for (let index = 0; index <= STOPS; index++) {
    await page.keyboard.press("Tab");
    const here = await stopAt(page);
    if (previous) {
      const after = await page.screenshot({
        clip: previous.stop.clip,
        animations: "disabled",
      });
      if (after.equals(previous.shot)) unseen.push(previous.stop.name);
    }
    if (!here || here.wrapped) break;
    stops++;
    previous =
      here.clip.width > 0 && here.clip.height > 0
        ? {
            stop: here,
            shot: await page.screenshot({
              clip: here.clip,
              animations: "disabled",
            }),
          }
        : null;
  }
  return { stops, unseen };
}

async function sweep(page: Page, name: string) {
  const { stops, unseen } = await walk(page);
  expect(stops, `${name}: reachable by keyboard`).toBeGreaterThan(5);
  expect(unseen, `${name}: stops with no visible focus`).toEqual([]);
}

test("the sweep can fail: with every focus ring removed it names the stops", async ({
  page,
}) => {
  await offline(page);
  await page.goto("/");
  await page.addStyleTag({
    content:
      ":focus-visible { outline: none !important; box-shadow: none !important; }",
  });
  const { stops, unseen } = await walk(page);
  expect(stops).toBeGreaterThan(5);
  expect(unseen.length).toBeGreaterThan(3);
});

test("keyboard focus is visible on every stop of every screen", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.route("**/api/health", (route) => route.abort());
  await page.route("**/api/memory**", (route) => route.abort());
  await page.route("**/api/runs**", (route) => route.abort());
  await page.route("**/api/evidence", (route) =>
    route.fulfill({ json: available() }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /^System status: Backend offline/ }),
  ).toBeVisible();
  await sweep(page, "Home");

  await playRecorded(page);
  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await sweep(page, "Arena");

  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await sweep(page, "Arena, inspecting");

  await place(page, "Battle Room").click();
  await expect(
    page.getByRole("heading", { name: "Round 1", exact: true }),
  ).toBeVisible();
  await sweep(page, "Battle Room");

  await place(page, "Memory Vault").click();
  await expect(page.getByTestId("lesson-node")).toHaveCount(3);
  await sweep(page, "Memory Vault");

  await place(page, "Intelligence Lab").click();
  await expect(page.getByRole("button", { name: "Data" })).toBeVisible();
  await sweep(page, "Intelligence Lab");
});

test("the same sweep before anything is recorded", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await place(page, "Battle Room").click();
  await sweep(page, "an empty Battle Room");
  await place(page, "Memory Vault").click();
  await sweep(page, "an empty Memory Vault");
});
