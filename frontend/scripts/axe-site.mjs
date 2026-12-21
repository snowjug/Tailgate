import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// Runs axe (WCAG 2.0 and 2.1, levels A and AA) over the five places of a Tailgate page at four
// widths, by reading them only: it starts no run and sends nothing but page loads. The same script
// measures the public site before and after a change, so the two records are comparable.
//   AXE_URL=https://tailgate-live.centralindia.cloudapp.azure.com/ AXE_OUT=results/demo/phase9-check/axe-before.json \
//     node scripts/axe-site.mjs
const url = process.env.AXE_URL ?? "http://127.0.0.1:5183/";
const out = resolve(process.env.AXE_OUT ?? "/tmp/axe.json");
const PLACES = [
  "Decision Studio",
  "Simulation Arena",
  "Battle Room",
  "Memory Vault",
  "Intelligence Lab",
];
const SIZES = [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
];

const browser = await chromium.launch();
const records = [];
for (const size of SIZES) {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  // A tour that opens by itself is dismissed, as a visitor would, before the places are read.
  await page.keyboard.press("Escape");
  for (const place of PLACES) {
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: new RegExp(`${place}\\)?$`) })
      .click();
    await page.waitForTimeout(1800);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    records.push({
      width: size.width,
      place,
      violations: results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.length,
        example: violation.nodes[0]?.target.join(" ") ?? "",
      })),
      passes: results.passes.length,
      sidewaysScroll: await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
    });
    console.log(
      `${size.width} ${place}: ${results.violations.length} violation(s), ${results.passes.length} passed rules`,
    );
  }
  await context.close();
}
await browser.close();

const counted = records.flatMap((record) => record.violations);
const summary = {
  generated: new Date().toISOString(),
  url,
  tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
  pagesRead: records.length,
  violations: counted.length,
  serious: counted.filter((item) =>
    ["serious", "critical"].includes(item.impact),
  ).length,
  records,
};
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(summary, null, 1)}\n`);
console.log(
  `wrote ${out}: ${summary.violations} violation(s), ${summary.serious} serious or critical`,
);
