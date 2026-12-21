import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Captures what a visitor sees on each of the seven screens, for the simulated newcomer reviews of
// Phase 9 (docs/CLARITY_TEST.md): a screenshot and the visible text of every screen, at the two
// sizes a visitor uses. "before" is the interface as it stood before Phase 9 (serve a checkout of
// that commit and point TAILGATE_URL at it; it plays the ticket-booking record); "after" is the
// Plain view of this checkout (it plays the flash-sale record). It also writes the ground truth of
// each example, read from the committed record it plays, so that a reviewer's account of "what
// happened" can be compared with the facts.
//
//   TAILGATE_URL   the app, with a backend of its own that has no model or memory key (default
//                  http://127.0.0.1:5183). Nothing here starts a real-model run.
//   STATE          before | after
//   STEPS          only these steps: home, example, vault, lab, case (none: only the ground truth)
//   OUT            the folder to write (default results/demo/phase9-check/clarity/materials)
//   LIVE_SITE      where the real health and bank of the public site are read for the Vault
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const base = (process.env.TAILGATE_URL ?? "http://127.0.0.1:5183").replace(
  /\/$/,
  "",
);
const state = process.env.STATE ?? "after";
const plain = state === "after";
const out = resolve(
  process.env.OUT ?? `${repo}/results/demo/phase9-check/clarity/materials`,
);
const LIVE_SITE =
  process.env.LIVE_SITE ??
  "https://tailgate-live.centralindia.cloudapp.azure.com";
const SIZES = [
  { name: "laptop", width: 1280, height: 720 },
  { name: "phone", width: 390, height: 844 },
];
const CASE_TEXT =
  "A hospital bed reservation system where two nurses can assign the last free bed at the same moment, and a transfer can be cancelled while an admission is being confirmed.";

const problems = [];
const browser = await chromium.launch();

async function open(size, { freshVisit = false, route } = {}) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
  });
  await context.addInitScript(
    ({ view, fresh }) => {
      try {
        localStorage.setItem("tailgate.view", view);
        if (!fresh) localStorage.setItem("tailgate.tour", "done");
      } catch {
        // A page without storage keeps its defaults.
      }
    },
    { view: plain ? "plain" : "technical", fresh: freshVisit },
  );
  const page = await context.newPage();
  page.on("pageerror", (error) =>
    problems.push(`page error: ${error.message}`),
  );
  if (route) await route(page);
  await page.goto(base);
  await page.evaluate(() => document.fonts.ready);
  await page
    .getByRole("button", {
      name: /^(System status: Backend connected|Status: Server ready)/,
    })
    .waitFor({ timeout: 30_000 });
  return { context, page };
}

// A screen as a visitor has it: the picture, and the text that is on it and below it.
async function shoot(page, size, name) {
  const dir = `${out}/${state}/${size.name}`;
  await mkdir(dir, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${dir}/${name}.png` });
  const text = await page.evaluate(() => {
    const names = [];
    for (const element of document.querySelectorAll("[aria-label], [title]")) {
      if (!element.checkVisibility()) continue;
      for (const attribute of ["aria-label", "title"]) {
        const value = element.getAttribute(attribute);
        if (value && !names.includes(value)) names.push(value);
      }
    }
    return {
      text: document.body.innerText,
      names,
    };
  });
  await writeFile(
    `${dir}/${name}.txt`,
    `${text.text.trim()}\n\n--- names and tooltips on this screen ---\n${text.names.join("\n")}\n`,
  );
  console.log(`  ${state}/${size.name}/${name}`);
}

const place = async (page, name) => {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: new RegExp(`${name}\\)?$`) })
    .click();
  await page.waitForTimeout(1300);
};

async function liveFixtures() {
  const [health, bank] = await Promise.all(
    ["/api/health", "/api/memory/bank"].map(async (path) => {
      const response = await fetch(`${LIVE_SITE}${path}`, {
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`${path} ${response.status}`);
      return response.json();
    }),
  );
  return { health, bank };
}

// The steps to take (home, example, vault, lab, case); all of them unless STEPS names some. The Plain
// ("after") captures of all of them are one visitor's path through one browser unless STEPS is set.
const steps = process.env.STEPS?.split(",");
const wanted = (name) => !steps || steps.includes(name);

// What the public site tells its visitors about itself, which the Plain captures use on every screen so
// that no two screens disagree about the AI or Memory (the private server that serves the pages has
// neither a model key nor a Memory key).
const publicFixtures =
  plain && !process.env.STEPS ? await liveFixtures() : null;
const publicRoutes = async (page) => {
  await page.route("**/api/health", (request) =>
    request.fulfill({ json: publicFixtures.health }),
  );
  await page.route("**/api/memory/bank", (request) =>
    request.fulfill({ json: publicFixtures.bank }),
  );
};

// A visitor's path through the finished interface in one browser, so that each screen is what they
// would see after the one before it: the first visit, the example, its result, the Results, Memory and
// evidence pages, and then their own situation.
async function visitorPath(size) {
  const { context, page } = await open(size, {
    freshVisit: true,
    route: publicRoutes,
  });
  await page.getByTestId("tour-invite").waitFor({ timeout: 10_000 });
  await shoot(page, size, "01-home-first-visit");
  await page.getByRole("button", { name: "No thanks" }).click();
  await shoot(page, size, "01-home");

  await page.getByRole("button", { name: /Watch an example/ }).click();
  await page.waitForTimeout(22_000);
  await shoot(page, size, "02-example-in-progress");
  await page
    .getByRole("button", { name: /^Skip to (result|the end)/ })
    .click({ timeout: 5000 })
    .catch(() => undefined);
  await page.waitForTimeout(2500);
  await shoot(page, size, "03-result");
  const more = page.getByRole("button", { name: "Read the whole result" });
  if (await more.count()) {
    await more.click();
    await shoot(page, size, "03-result-whole");
  }
  await place(page, "Battle Room");
  await shoot(page, size, "04-battle-room");
  await place(page, "Memory Vault");
  await page.waitForTimeout(2500);
  await shoot(page, size, "05-vault");
  await place(page, "Intelligence Lab");
  await page
    .locator('.lab:not([data-evidence="loading"])')
    .waitFor({ timeout: 30_000 });
  await shoot(page, size, "06-lab");

  await place(page, "Decision Studio");
  await page
    .getByRole("radiogroup", { name: "Choose a situation" })
    .getByRole("radio", { name: /^Your own situation/ })
    .click();
  await page.waitForTimeout(800);
  await shoot(page, size, "07-case-box");
  await page.getByRole("radio", { name: /^Fixed script/ }).check();
  await page.getByRole("textbox").first().fill(CASE_TEXT);
  await page.getByRole("button", { name: /^Read my case/ }).click();
  const check = page.getByRole("button", { name: /^Check / }).first();
  const skipQuestions = page.getByRole("button", {
    name: "Skip the questions",
  });
  await check.or(skipQuestions).first().waitFor({ timeout: 30_000 });
  if (await skipQuestions.count()) {
    await shoot(page, size, "07-case-questions");
    await skipQuestions.click();
  }
  await check.waitFor({ timeout: 30_000 });
  await shoot(page, size, "07-case-card");
  await context.close();
}

for (const size of SIZES) {
  console.log(`${state} ${size.name}`);

  if (publicFixtures) {
    try {
      await visitorPath(size);
    } catch (error) {
      problems.push(`${size.name} path: ${error.message.split("\n")[0]}`);
    }
    continue;
  }

  // 1. The Home, as a first visit has it, and then with the tour out of the way.
  if (wanted("home"))
    try {
      const { context, page } = await open(size, { freshVisit: plain });
      if (plain) {
        await page.getByTestId("tour").waitFor({ timeout: 10_000 });
        await shoot(page, size, "01-home-first-visit");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
      }
      await shoot(page, size, "01-home");
      await context.close();
    } catch (error) {
      problems.push(`${size.name} home: ${error.message.split("\n")[0]}`);
    }

  // 2 and 3. The example, a moment into it and at its end, and then the result.
  if (wanted("example"))
    try {
      const { context, page } = await open(size);
      if (plain) {
        await page.getByRole("button", { name: /Watch an example/ }).click();
      } else {
        await page
          .getByRole("radio", { name: "Recording", exact: true })
          .check();
        await page
          .getByRole("radio", { name: "Scripted", exact: true })
          .check();
        await page.getByRole("button", { name: /^Launch/ }).click();
      }
      await page.waitForTimeout(22_000);
      await shoot(page, size, "02-example-in-progress");
      await page
        .getByRole("button", { name: /^Skip to (result|the end)/ })
        .click({ timeout: 5000 })
        .catch(() => undefined);
      await page.waitForTimeout(2500);
      await shoot(page, size, "03-result");
      if (plain) {
        const more = page.getByRole("button", {
          name: "Read the whole result",
        });
        if (await more.count()) {
          await more.click();
          await shoot(page, size, "03-result-whole");
        }
      }
      await place(page, "Battle Room");
      await shoot(page, size, "04-battle-room");
      await context.close();
    } catch (error) {
      problems.push(`${size.name} example: ${error.message.split("\n")[0]}`);
    }

  // 5. The Vault, with what the public site's notebook really holds.
  if (wanted("vault"))
    try {
      const fixtures = await liveFixtures();
      const { context, page } = await open(size, {
        route: async (target) => {
          await target.route("**/api/health", (request) =>
            request.fulfill({ json: fixtures.health }),
          );
          await target.route("**/api/memory/bank", (request) =>
            request.fulfill({ json: fixtures.bank }),
          );
        },
      });
      await place(page, "Memory Vault");
      await page.waitForTimeout(2500);
      await shoot(page, size, "05-vault");
      await context.close();
    } catch (error) {
      problems.push(`${size.name} vault: ${error.message.split("\n")[0]}`);
    }

  // 6. The Lab, with the committed benchmark evidence.
  if (wanted("lab"))
    try {
      const { context, page } = await open(size);
      await place(page, "Intelligence Lab");
      await page
        .locator('.lab:not([data-evidence="loading"])')
        .waitFor({ timeout: 30_000 });
      await shoot(page, size, "06-lab");
      await context.close();
    } catch (error) {
      problems.push(`${size.name} lab: ${error.message.split("\n")[0]}`);
    }

  // 7. Your own case: the box, and the card that reads it.
  if (wanted("case"))
    try {
      const { context, page } = await open(size);
      await page
        .getByRole("radiogroup", { name: /^Choose a (world|situation)$/ })
        .getByRole("radio", { name: /^Your own (case|situation)/ })
        .click();
      await page.waitForTimeout(800);
      await shoot(page, size, "07-case-box");
      if (!plain)
        await page
          .getByRole("radio", { name: "Scripted", exact: true })
          .check();
      await page.getByRole("textbox").first().fill(CASE_TEXT);
      await page
        .getByRole("button", { name: /^(Analyze my case|Read my case)/ })
        .click();
      const check = page
        .getByRole("button", {
          name: /^(Check my case|Start the run|Run the closest simulator anyway|Launch|Run it)/,
        })
        .first();
      const skipQuestions = page.getByRole("button", {
        name: "Skip the questions",
      });
      await check.or(skipQuestions).first().waitFor({ timeout: 30_000 });
      if (await skipQuestions.count()) {
        await shoot(page, size, "07-case-questions");
        await skipQuestions.click();
      }
      await check.waitFor({ timeout: 30_000 });
      await shoot(page, size, "07-case-card");
      await context.close();
    } catch (error) {
      problems.push(`${size.name} case: ${error.message.split("\n")[0]}`);
    }
}

await browser.close();

// The ground truth of the example: what the committed record it plays says happened. Read from the
// record, never written by hand, so that a reviewer's account can be held against it.
async function groundTruth(story, example) {
  const record = JSON.parse(
    await readFile(`${repo}/results/story/${story}.json`, "utf8"),
  );
  const rounds = new Map();
  const round = (number) => {
    if (!rounds.has(number)) rounds.set(number, { round: number });
    return rounds.get(number);
  };
  for (const event of record.events) {
    const number = event.data?.round;
    if (event.kind === "test_result")
      Object.assign(round(number), {
        triedTest: event.data.result.test_id,
        planHeld: event.data.result.passed,
        whatTheRefereeFound: event.data.result.violations,
        measured: event.data.result.evidence,
      });
    if (event.kind === "revision")
      round(number).planAfterTheFixHasProtections =
        event.data.plan.countermeasures;
    if (event.kind === "regression")
      round(number).checkedAgain = event.data.results.map((test) => ({
        test: test.test_id,
        held: test.passed,
      }));
  }
  const recalled = record.events.find((event) => event.kind === "recalled");
  const facts = {
    source: `results/story/${story}.json (the recorded run ${example} plays)`,
    status: record.status,
    whoPlayed: `${record.source} agents (a recording, nothing was computed live)`,
    memoryWasOn: record.request.memory,
    lessonsFoundInTheNotebookAtTheStart: recalled?.data?.lessons?.length ?? 0,
    decision: record.request.decision,
    rounds: [...rounds.values()],
    endedEarlyBecauseEverythingHeld: record.events.some(
      (event) => event.kind === "converged",
    ),
    finalCheck: (record.final_regression ?? []).map((test) => ({
      test: test.test_id,
      held: test.passed,
    })),
    lessonsSaved: (record.retained ?? []).length,
  };
  await mkdir(out, { recursive: true });
  await writeFile(
    `${out}/ground-truth-${state === "before" ? "before" : "after"}.json`,
    `${JSON.stringify(facts, null, 2)}\n`,
  );
}

if (state === "before") await groundTruth("ticketing", "the old example");
else await groundTruth("ecommerce", "the Watch-an-example button");

if (problems.length) {
  console.log("\nProblems:");
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exit(1);
}
