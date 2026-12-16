import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const screenshots = new URL("docs/screenshots/", root);
const evidence = new URL("results/demo/", root);
await mkdir(screenshots, { recursive: true });
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1060 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("http://127.0.0.1:5173");
  await page.getByText("Backend connected", { exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const capture = async (name) =>
    page.screenshot({
      path: fileURLToPath(new URL(name, screenshots)),
      fullPage: true,
    });
  await capture("decision-studio.png");
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/runs") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Enter the arena" }).click();
  const response = await submitted;
  if (response.status() !== 202) throw new Error("Run submission failed");
  const queued = await response.json();
  await page.getByRole("heading", { name: "Report ready" }).waitFor();
  const recordResponse = await page.request.get(
    `http://127.0.0.1:5173/api/runs/${queued.id}`,
  );
  const record = await recordResponse.json();
  if (
    record.status !== "completed" ||
    record.source !== "scripted" ||
    record.errors.length ||
    !record.final_regression.every((result) => result.executed && result.passed)
  )
    throw new Error("Live scripted run did not satisfy executable checks");
  await writeFile(
    new URL("live-run.json", evidence),
    JSON.stringify(record, null, 2) + "\n",
  );
  await page.locator(".react-flow__node").last().waitFor({ state: "visible" });
  await capture("simulation-arena.png");
  await page.getByRole("button", { name: "Battle Room", exact: true }).click();
  await page.locator(".evidence").first().locator("summary").click();
  await capture("battle-room.png");
  await page.getByRole("button", { name: "Recorded demo" }).click();
  await page.getByLabel("Replay scenario").selectOption("ticketing");
  await page.getByRole("heading", { name: "Report ready" }).waitFor();
  await page.getByRole("button", { name: "Memory Vault", exact: true }).click();
  await page.locator(".memory-card").first().waitFor();
  await capture("memory-vault.png");
  await page
    .getByRole("button", { name: "Intelligence Lab", exact: true })
    .click();
  if ((await page.getByText("TBD", { exact: true }).count()) !== 14) {
    throw new Error("Unmeasured benchmark cells must remain TBD");
  }
  await capture("intelligence-lab.png");
  await page
    .getByRole("button", { name: "Decision Studio", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  if (
    !(await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ))
  ) {
    throw new Error("Mobile layout overflows");
  }
  await capture("mobile-studio.png");
  if (errors.length) throw new Error(errors.join("\n"));
  await writeFile(
    new URL("browser-check.json", evidence),
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        source: "live-browser-against-local-api",
        provider: "scripted",
        run_id: record.id,
        run_status: record.status,
        executed_final_checks: record.final_regression.length,
        final_checks_passed: record.final_regression.filter((r) => r.passed)
          .length,
        unmeasured_cells_tbd: true,
        mobile_no_horizontal_overflow: true,
        page_errors: errors,
        screenshots: [
          "decision-studio",
          "simulation-arena",
          "battle-room",
          "memory-vault",
          "intelligence-lab",
          "mobile-studio",
        ],
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Live UI/API flow and recorded replay verified; screenshots captured.",
  );
} finally {
  await browser.close();
}
