import { chromium } from "@playwright/test";

// Counts the words a person can see at 1280x720, in a real browser, on the default view of each
// place, and fails when a place is over its budget or shows a paragraph. A word is counted when its
// text is rendered (not hidden, not screen-reader-only) and inside the viewport. Needs the app on
// TAILGATE_URL (default http://127.0.0.1:5173) with the backend behind it, for the Lab's evidence.
//   node scripts/word-count.mjs                 the Plain view, the default
//   VIEW=technical node scripts/word-count.mjs  the builders' view, with its own, smaller budgets
const base = process.env.TAILGATE_URL ?? "http://127.0.0.1:5173";
const view = process.env.VIEW === "technical" ? "technical" : "plain";

// Plain explains, so it says more. Each budget that is higher than the Technical one has its reason
// beside it (Phase 9: "layered detail, never a wall of text": what is in view first is the
// sentence a stranger needs, and the rest is one press away).
const BUDGETS = {
  technical: {
    Studio: 100,
    // Phase 9 raised this from 50: a finished run ends in the result card in both views, with the
    // builders' names in it (the verdict, what broke first, what was learned, what to do next).
    // Measured: 114 words.
    Arena: 125,
    "Battle Room": 220,
    Vault: 90,
    Lab: 80,
  },
  plain: {
    // What the product is in one sentence, three reasons to trust it, the four steps of a run beside
    // the picture of it, and the one thing to press with what it costs and how long it takes. The
    // Technical Home had a headline and the pictures of six worlds. Measured: 201 words.
    Studio: 220,
    // The story's caption and what is going on now, the story so far, and the labels of the picture
    // itself in everyday words. Measured: 142 words.
    Arena: 155,
    // The result card (verdict, what broke first, what was learned, what to do next) and the first
    // round's small story. Under the Technical budget of 220 plus a card's worth. Measured: 232 words.
    "Battle Room": 255,
    // What the app has learned in two sentences, the totals with what they mean, and the first
    // lessons as sentences. Measured: 136 words.
    Vault: 150,
    // The short answer first, with how it was measured, and the seven measures in words, where the
    // Technical Lab showed a verdict and numbers. Measured: 194 words.
    Lab: 215,
  },
};
const BUDGET = BUDGETS[view];
// A run of this many visible words in one <p> reads as a paragraph. Plain's sentences are held to
// 25 words each (src/copy/copy.gate.test.ts), so a paragraph there is more than two of them.
const PARAGRAPH = view === "plain" ? 45 : 25;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
});
await context.addInitScript((chosen) => {
  try {
    localStorage.setItem("tailgate.view", chosen);
    localStorage.setItem("tailgate.tour", "done");
  } catch {
    // A page without storage keeps its defaults.
  }
}, view);
const page = await context.newPage();
page.on("pageerror", (error) => console.log(`page error: ${error.message}`));
await page.goto(base);
await page.getByRole("button", { name: /^(System status|Status:)/ }).waitFor();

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

// A place of the dock, by the product's name for it (the Plain view puts what it is for first).
const dock = (name) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: new RegExp(`${name}\\)?$`) })
    .click();

const results = [];
async function count(place, prepare) {
  if (prepare) await prepare();
  await page.waitForTimeout(2500);
  const seen = await measure();
  results.push({ place, ...seen });
}

await count("Studio");
if (view === "plain") {
  await page.getByRole("button", { name: /Watch an example/ }).click();
  await page.getByRole("button", { name: /^Skip to the end/ }).click();
} else {
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
  await page.getByRole("button", { name: "Skip to result" }).click();
}
await count("Arena", async () => {});
await count("Battle Room", () => dock("Battle Room"));
await count("Vault", () => dock("Memory Vault"));
await count("Lab", async () => {
  await dock("Intelligence Lab");
  await page.locator('.lab[data-evidence="available"]').waitFor();
});
await browser.close();

let failed = false;
console.log(`The ${view} view`);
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
