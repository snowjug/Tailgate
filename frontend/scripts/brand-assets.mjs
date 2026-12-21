import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Draws the pictures a link to the site needs from the brand mark: the icons that a browser tab, a
// phone's home screen and the web manifest ask for, and the 1200 x 630 card that a chat or a social
// feed shows. The card carries the name, the headline and the idea, and no number. Run
//   node scripts/brand-assets.mjs
// after the mark or the words change; the files land in public/ and are committed.
const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, "../public");
await mkdir(publicDir, { recursive: true });

const mark = await readFile(resolve(publicDir, "favicon.svg"), "utf8");
const browser = await chromium.launch();

async function icon(name, size) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
  });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${mark}`,
  );
  await page.screenshot({
    path: resolve(publicDir, name),
    omitBackground: true,
    clip: { x: 0, y: 0, width: size, height: size },
  });
  await page.close();
}

for (const [name, size] of [
  ["favicon-32.png", 32],
  ["apple-touch-icon.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
])
  await icon(name, size);

const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await card.goto(`file://${resolve(here, "brand/og.html")}`);
await card.evaluate(() => document.fonts.ready);
await card.screenshot({ path: resolve(publicDir, "og.png") });
await browser.close();
console.log(
  "wrote favicon-32.png, apple-touch-icon.png, icon-192.png, icon-512.png and og.png",
);
