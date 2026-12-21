import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { bannedPatterns } from "../scripts/plain-language.mjs";
import type { Domain, RunRecord } from "../src/types";

// What the specs of the Plain view share: a visitor with nothing stored, a visitor who has chosen
// the Plain view and been through the tour, the five worlds' finished runs served as a backend
// would serve them, and the check that no word of the builders' language is on the page.

const port = Number(process.env.PREVIEW_PORT ?? 4173);
const origin = `http://127.0.0.1:${port}`;

// A first-time visitor: no view chosen, no tour done, nothing in the browser at all.
export const stranger = { cookies: [], origins: [] };

// Someone who has chosen the Plain view and is past the tour.
export const plainState = {
  cookies: [],
  origins: [
    {
      origin,
      localStorage: [
        { name: "tailgate.view", value: "plain" },
        { name: "tailgate.tour", value: "done" },
      ],
    },
  ],
};

const read = (path: string): RunRecord =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as RunRecord;

// One finished run of each world, as the server committed it.
export const WORLD_RECORDS: Record<Domain, RunRecord> = {
  ecommerce: read("../../results/story/ecommerce.json"),
  ticketing: read("../../results/story/ticketing.json"),
  devops: read("../../results/demo/world-devops.json"),
  banking: read("../../results/demo/world-banking.json"),
  logistics: read("../../results/demo/world-logistics.json"),
};

export const HEALTH = {
  status: "ok",
  real_model_configured: false,
  memory_configured: false,
  models: [],
  quota: null,
};

// A server with no AI and no Memory that answers every run with the world's finished record.
export async function serve(page: Page, record: () => RunRecord) {
  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/health", (route) => route.fulfill({ json: HEALTH }));
  await page.route("**/api/runs", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 202, json: record() })
      : route.abort(),
  );
}

const SKIP = /^Skip to (result|the end)/;
export const skipToEnd = (page: Page) =>
  page.getByRole("button", { name: SKIP }).first();

// Everything a stranger can read or hear on the page right now, except what is marked as technical
// or as an AI's notes: the text, and the names, titles and descriptions given to the elements.
export async function readable(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const visible = (element: Element) =>
      element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (walker.nextNode()) {
      const element = walker.currentNode.parentElement;
      if (
        !element ||
        element.closest("script, style, [data-technical], [data-ai-notes]")
      )
        continue;
      if (visible(element)) out.push(walker.currentNode.textContent ?? "");
    }
    for (const name of ["title", "aria-label", "placeholder", "alt"])
      for (const element of document.querySelectorAll(`[${name}]`)) {
        if (
          element.closest("[data-technical], [data-ai-notes]") ||
          !visible(element)
        )
          continue;
        out.push(element.getAttribute(name) ?? "");
      }
    return out.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
  });
}

const BANNED = bannedPatterns(
  readFileSync(
    new URL("../../docs/PLAIN_LANGUAGE.md", import.meta.url),
    "utf8",
  ),
);

// The words of the builders' language found on the page: each with where it was said.
export async function jargonOn(page: Page): Promise<string[]> {
  const found: string[] = [];
  for (const text of await readable(page))
    for (const { term, re } of BANNED)
      if (re.test(text)) found.push(`${term}: "${text.slice(0, 90)}"`);
  return found;
}

export async function expectPlain(page: Page, where: string) {
  expect(
    await jargonOn(page),
    `${where}: words of the builders' language`,
  ).toEqual([]);
}

// The sentences of the run's story, read from the list of "The story so far" (which holds every one).
export async function storyLines(page: Page): Promise<string[]> {
  return page
    .locator(".story-list .story-body > p:not(.story-why)")
    .allInnerTexts();
}
