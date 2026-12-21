import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The screenshots of the Plain view (the default one) for the README and docs/SCREENSHOTS.md, taken
// from a running app in a real browser: what a stranger sees on each screen, at a laptop's size and
// a phone's. Nothing here starts a real-model run: the example and the saved story are recordings,
// and your own case is read by the keyword table (no model): a fixed script is chosen before it is
// written, which is what keeps this true on a server that has a key, the public site included.
//
//   TAILGATE_URL  the app (default http://127.0.0.1:5183, a private server of your own)
//   CAPTURE_OUT   the folder to write (default docs/screenshots)
//   LIVE_SITE     where the public site's health is read for the Forget-my-data picture
const root = new URL("../../", import.meta.url);
const base = (process.env.TAILGATE_URL ?? "http://127.0.0.1:5183").replace(
  /\/$/,
  "",
);
const screenshots = process.env.CAPTURE_OUT
  ? new URL(`${pathToFileURL(resolve(process.env.CAPTURE_OUT)).href}/`)
  : new URL("docs/screenshots/", root);
const LIVE_SITE =
  process.env.LIVE_SITE ??
  "https://tailgate-live.centralindia.cloudapp.azure.com";
await mkdir(fileURLToPath(screenshots), { recursive: true });

const desktop = { width: 1280, height: 720 };
const phone = { width: 390, height: 844 };
const CASE_TEXT =
  "A hospital bed reservation system where two nurses can assign the last free bed at the same moment, and a transfer can be cancelled while an admission is being confirmed.";
const taken = [];
const errors = [];

const browser = await chromium.launch();

async function open(viewport, { tour = false, route } = {}) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(
    ({ showTour }) => {
      try {
        localStorage.setItem("tailgate.view", "plain");
        if (!showTour) localStorage.setItem("tailgate.tour", "done");
      } catch {
        // A page without storage keeps its defaults.
      }
    },
    { showTour: tour },
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  if (route) await route(page);
  await page.goto(base);
  await page
    .getByRole("button", { name: /^Status: Server ready/ })
    .waitFor({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

async function shoot(page, name, { settle = 600, scroll = 0 } = {}) {
  await page.evaluate((top) => window.scrollTo(0, top), scroll);
  await page.waitForTimeout(settle);
  await page.screenshot({
    path: fileURLToPath(new URL(`${name}.png`, screenshots)),
  });
  taken.push(name);
  console.log(`  ${name}`);
}

const place = async (page, name) => {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: new RegExp(`${name}\\)?$`) })
    .click();
  await page.waitForTimeout(1300);
};

const fits = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function exampleThrough(page, mobile) {
  const prefix = mobile ? "plain-mobile" : "plain";
  await page.getByRole("button", { name: /Watch an example/ }).click();
  await page.waitForTimeout(mobile ? 9000 : 11000);
  await shoot(page, `${prefix}-example`);
  if (!mobile) {
    await page
      .locator('.killcam[data-on="true"] .killcam-reading')
      .waitFor({ timeout: 60_000 });
    await shoot(page, "plain-example-closeup", { settle: 1100 });
  }
  await page.getByRole("button", { name: /^Skip to the end/ }).click();
  await page.getByTestId("result-card").waitFor({ timeout: 20_000 });
  await shoot(page, `${prefix}-result`, { settle: 1200 });
  if (!mobile) {
    await page.getByRole("button", { name: "Read the whole result" }).click();
    await shoot(page, "plain-result-open", { settle: 900 });
  }
}

try {
  // The Home, as a first visit has it (the offer of a tour, in the page) and the tour once asked for.
  {
    const { context, page } = await open(desktop, { tour: true });
    await page.getByTestId("tour-invite").waitFor({ timeout: 10_000 });
    await shoot(page, "plain-home", { settle: 700 });
    await page.getByRole("button", { name: "Show me around" }).click();
    await page.getByTestId("tour").waitFor({ timeout: 10_000 });
    await shoot(page, "plain-home-tour", { settle: 900 });
    await context.close();
  }

  // The example, its result and the Results screen of it.
  {
    const { context, page } = await open(desktop);
    await exampleThrough(page, false);
    await place(page, "Battle Room");
    await shoot(page, "plain-results", { settle: 1200 });
    await shoot(page, "plain-results-rounds", { scroll: 640, settle: 900 });
    if (!(await fits(page))) errors.push("the Results screen scrolls sideways");
    await context.close();
  }

  // The saved story (two worlds, Memory on): what the Memory page shows when lessons are used.
  {
    const { context, page } = await open(desktop);
    const options = page.locator("details.options");
    await options.locator("summary").click();
    await page
      .getByRole("radio", { name: /^A saved run(?! of a real)/ })
      .check();
    await page.getByRole("radio", { name: /^A fixed script/ }).check();
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: /^Skip to the end/ }).click();
    await page.waitForTimeout(2500);
    await place(page, "Memory Vault");
    await page.getByTestId("lesson-node").first().waitFor({ timeout: 20_000 });
    await shoot(page, "plain-memory", { settle: 1500 });
    await page.getByTestId("lesson-node").first().click();
    await page.getByTestId("vault-drawer").waitFor();
    await shoot(page, "plain-memory-lesson", { settle: 900 });
    await context.close();
  }

  // The Lab, with the committed benchmark evidence.
  {
    const { context, page } = await open(desktop);
    await place(page, "Intelligence Lab");
    await page
      .locator('.lab:not([data-evidence="loading"])')
      .waitFor({ timeout: 30_000 });
    await shoot(page, "plain-lab", { settle: 1800 });
    await context.close();
  }

  // Your own case: the card that reads it, and the report.
  {
    const { context, page } = await open(desktop);
    // Who plays is chosen while a world is chosen, and stays when your own situation is: a fixed
    // script reads the case and plays the run, so that no AI request is spent on a server that has a key.
    await page.locator("details.options > summary").click();
    await page.getByRole("radio", { name: /^A fixed script/ }).check();
    const learn = page.getByRole("switch", { name: /Learn from earlier runs/ });
    if (await learn.isChecked()) await learn.click();
    await page
      .getByRole("radiogroup", { name: "Choose a situation" })
      .getByRole("radio", { name: /^Your own situation/ })
      .click();
    await page.getByRole("textbox").first().fill(CASE_TEXT);
    await shoot(page, "plain-case-box", { settle: 700 });
    await page.getByRole("button", { name: /^Read my case/ }).click();
    const check = page.getByRole("button", { name: /^Check my case/ }).first();
    const skipQuestions = page.getByRole("button", {
      name: "Skip the questions",
    });
    await check.or(skipQuestions).first().waitFor({ timeout: 30_000 });
    if (await skipQuestions.count()) {
      await shoot(page, "plain-case-questions", { settle: 700 });
      await skipQuestions.click();
    }
    await check.waitFor({ timeout: 30_000 });
    await shoot(page, "plain-case-card", { settle: 900 });
    await check.click();
    await page.waitForTimeout(2200);
    await page.getByRole("button", { name: /^Skip to the end/ }).click();
    await page.getByTestId("result-card").waitFor({ timeout: 30_000 });
    await page
      .getByRole("button", { name: "Case report", exact: true })
      .click();
    await page.getByRole("dialog").waitFor();
    await shoot(page, "plain-case-report", { settle: 1200 });
    await context.close();
  }

  // Forget my data, on a server that has the public site's own health.
  {
    const health = await (
      await fetch(`${LIVE_SITE}/api/health`, {
        signal: AbortSignal.timeout(20_000),
      })
    ).json();
    const { context, page } = await open(desktop, {
      route: async (target) => {
        await target.route("**/api/health", (request) =>
          request.fulfill({ json: health }),
        );
      },
    });
    await page.getByRole("button", { name: "Forget my data" }).click();
    await page.getByRole("dialog", { name: "Forget my data" }).waitFor();
    await shoot(page, "plain-forget-data", { settle: 1000 });
    await context.close();
  }

  // The phone.
  {
    const { context, page } = await open(phone);
    await shoot(page, "plain-mobile-home", { settle: 900 });
    await exampleThrough(page, true);
    await place(page, "Battle Room");
    await shoot(page, "plain-mobile-results", { settle: 1200 });
    if (!(await fits(page))) errors.push("the phone's Results scroll sideways");
    await place(page, "Memory Vault");
    await shoot(page, "plain-mobile-memory", { settle: 1200 });
    await place(page, "Intelligence Lab");
    await page
      .locator('.lab:not([data-evidence="loading"])')
      .waitFor({ timeout: 30_000 });
    await shoot(page, "plain-mobile-lab", { settle: 1800 });
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(`\n${taken.length} pictures in ${fileURLToPath(screenshots)}`);
if (errors.length) {
  console.log("\nProblems:");
  for (const problem of errors) console.log(`  - ${problem}`);
  process.exit(1);
}
