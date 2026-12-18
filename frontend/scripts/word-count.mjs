import { chromium } from "@playwright/test";

// Counts the words a person can see at 1280x720, in a real browser, on the default view of each
// place, and fails when a place is over its budget or shows a paragraph. A word is counted when its
// text is rendered (not hidden, not screen-reader-only) and inside the viewport. Needs the app on
// TAILGATE_URL (default http://127.0.0.1:5173) with the backend behind it, for the Lab's evidence.
//   node scripts/word-count.mjs
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const BUDGET = {
  Studio: 100,
  Arena: 50,
  "Battle Room": 220,
  Vault: 90,
  Lab: 80,
};
const PARAGRAPH = 25;

const browser = await chromium.launch();
const page = await (
  await browser.newContext({ viewport: { width: 1280, height: 720 } })
).newPage();
page.on("pageerror", (error) => console.log(`page error: ${error.message}`));
await page.goto(base);
await page.getByRole("button", { name: /^System status/ }).waitFor();

// The words in view, and any run of text that reads as a paragraph.
const measure = () =>
  page.evaluate((limit) => {
    const inView = (rect) =>
      rect.width > 0 &&
      rect.height > 0 &&
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < innerWidth &&
      rect.top < innerHeight;
    const words = [];
    const inParagraph = new Map();
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement;
      if (!element || element.closest("script, style, noscript, .sr-only"))
        continue;
      if (
        !element.checkVisibility({
          checkOpacity: true,
          checkVisibilityCSS: true,
        })
      )
        continue;
      for (const match of node.textContent.matchAll(/\S+/g)) {
        if (!/[\p{L}\p{N}]/u.test(match[0])) continue;
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        if (![...range.getClientRects()].some(inView)) continue;
        words.push(match[0]);
        const paragraph = element.closest("p");
        if (paragraph)
          inParagraph.set(paragraph, [
            ...(inParagraph.get(paragraph) ?? []),
            match[0],
          ]);
      }
    }
    // A paragraph is a run of visible words in one <p>; a row of badges in a <p> is not one.
    const paragraphs = [...inParagraph.values()]
      .filter((found) => found.length >= limit)
      .map((found) => found.join(" "));
    return { count: words.length, words, paragraphs };
  }, PARAGRAPH);

const dock = (name) =>
  page.getByRole("button", { name, exact: true }).first().click();

const results = [];
async function count(place, prepare) {
  if (prepare) await prepare();
  await page.waitForTimeout(2500);
  const seen = await measure();
  results.push({ place, ...seen });
}

await count("Studio");
await page.getByRole("radio", { name: "Recording", exact: true }).check();
await page.getByRole("radio", { name: "Scripted", exact: true }).check();
await page.getByRole("button", { name: /^Launch/ }).click();
await page.getByRole("button", { name: "Skip to result" }).click();
await count("Arena", async () => {});
await count("Battle Room", () => dock("Battle Room"));
await count("Vault", () => dock("Memory Vault"));
await count("Lab", async () => {
  await dock("Intelligence Lab");
  await page.locator('.lab[data-evidence="available"]').waitFor();
});
await browser.close();

let failed = false;
for (const { place, count: words, paragraphs } of results) {
  const budget = BUDGET[place];
  const over = words > budget;
  if (over || paragraphs.length) failed = true;
  console.log(
    `${place.padEnd(12)} ${String(words).padStart(4)} words (budget ${budget})${
      over ? "  OVER" : ""
    }${paragraphs.length ? `  PARAGRAPH: "${paragraphs.map((text) => text.slice(0, 70)).join('", "')}…"` : ""}`,
  );
  if (process.env.WORDS === "1")
    console.log(`  ${results.find((r) => r.place === place).words.join(" ")}`);
}
process.exit(failed ? 1 : 0);
