import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Drives the GitHub Pages replay in a real browser, from the Home to the Lab, and writes what it
// saw: the badge that says which world this is and where it links, every console error or
// warning, every failed request, whether any /api request was made (a replay makes none), the
// recorded run's final status and memory state, each benchmark's verdict, and what "Verify in
// browser" said about the raw records. Used against the published site (the final check) and
// against a local preview of the same build.
//
//   node scripts/pages-check.mjs --base https://snowjug.github.io/Tailgate/ --out ../results/demo/phase6-check/pages
//   --live https://tailgate-live.centralindia.cloudapp.azure.com/   where the REPLAY badge must link
//   --timeout 90                                                     seconds to wait for a step
//   --width 1280 --height 720                                        the viewport (a phone: 360 and 740)
//   --agents scripted|real                                           which recording to play (real: "Recorded real model")
// Exit status 1 when a step failed, the page logged an error or a warning, a request failed, any
// /api request was made, a screen scrolled sideways or hid the lamps, or the placeholder the owner
// retired was on a screen.
const args = new Map();
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  if (!argv[i].startsWith("--")) continue;
  const next = argv[i + 1];
  if (next === undefined || next.startsWith("--"))
    args.set(argv[i].slice(2), "1");
  else {
    args.set(argv[i].slice(2), next);
    i += 1;
  }
}
const base = args.get("base");
if (!base) {
  console.error(
    "--base is required, for example https://snowjug.github.io/Tailgate/",
  );
  process.exit(2);
}
const live =
  args.get("live") ?? "https://tailgate-live.centralindia.cloudapp.azure.com/";
const out = resolve(args.get("out") ?? "/tmp/tailgate-pages-check");
const timeout = Number(args.get("timeout") ?? 90) * 1000;
const real = args.get("agents") === "real";
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const viewport = {
  width: Number(args.get("width") ?? 1280),
  height: Number(args.get("height") ?? 720),
};
const context = await browser.newContext({ viewport });
// The steps below are written in the builders' names: the Technical view, with the first-visit offer
// of a tour out of the way. (The replay in Plain words is held by e2e-static/plain.spec.ts.)
await context.addInitScript(() => {
  try {
    localStorage.setItem("tailgate.view", "technical");
    localStorage.setItem("tailgate.tour", "done");
  } catch {
    // A page without storage keeps its defaults.
  }
});
const page = await context.newPage();
const seen = {
  base,
  live,
  viewport,
  console: [],
  pageErrors: [],
  failedRequests: [],
  apiRequests: [],
  screens: {},
  steps: [],
};
page.on("console", (message) => {
  if (["error", "warning"].includes(message.type()))
    seen.console.push({ type: message.type(), text: message.text() });
});
page.on("pageerror", (error) => seen.pageErrors.push(error.message));
page.on("requestfailed", (request) =>
  seen.failedRequests.push({
    url: request.url(),
    failure: request.failure()?.errorText,
  }),
);
page.on("request", (request) => {
  if (new URL(request.url()).pathname.includes("/api/"))
    seen.apiRequests.push(request.url());
});

const step = async (name, action) => {
  const started = Date.now();
  await action();
  seen.steps.push({ name, ms: Date.now() - started });
};
const shot = (name) =>
  page.screenshot({ path: resolve(out, `${name}.png`), type: "png" });
// What a person reads on a screen: its text, and the names and titles that are announced.
const readable = () =>
  page.evaluate(() => {
    const found = [document.body.innerText];
    document.querySelectorAll("[title],[aria-label]").forEach((node) => {
      for (const name of ["title", "aria-label"]) {
        const value = node.getAttribute(name);
        if (value) found.push(value);
      }
    });
    return found.join("\n");
  });
const placeholder = [];
const audit = async (screen) => {
  if (/\bTBD\b/i.test(await readable())) placeholder.push(screen);
  seen.screens[screen] = await page.evaluate(() => {
    const lamps = document
      .querySelector(".lamps-button")
      ?.getBoundingClientRect();
    return {
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      // The lamps are the way to the system status: their whole box must be on the screen.
      lampsHidden: lamps
        ? lamps.left < 0 || lamps.right > window.innerWidth
        : true,
    };
  });
};
const squash = (text) => text.replace(/\s+/g, " ").trim();
const nav = (name) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true })
    .click();

let failed = "";
try {
  await step("home", async () => {
    await page.goto(base);
    await page.getByTestId("studio").waitFor({ timeout });
    const badge = page.getByRole("link", { name: /^REPLAY/ });
    await badge.waitFor({ timeout });
    seen.world = {
      name: await badge.getAttribute("aria-label"),
      text: squash(await badge.innerText()),
      href: await badge.getAttribute("href"),
      target: await badge.getAttribute("target"),
      rel: await badge.getAttribute("rel"),
    };
    seen.homeNote = squash(
      await page.locator(".replay-note").first().innerText(),
    );
    seen.homeChoices = {};
    for (const name of ["Mode", "Agents", "Memory"])
      seen.homeChoices[name] = await page
        .getByRole("radiogroup", { name, exact: true })
        .evaluate((group) =>
          [...group.querySelectorAll("label")].map((label) => ({
            choice: (label.textContent ?? "").replace(/\s+/g, " ").trim(),
            checked: label.dataset.checked === "true",
            disabled: label.dataset.disabled === "true",
          })),
        );
    await audit("home");
    await shot("1-home");
  });

  await step("play the recording", async () => {
    await page.getByRole("radio", { name: "Recording", exact: true }).check();
    await page
      .getByRole("radio", {
        name: real ? "Recorded real model" : "Scripted",
        exact: true,
      })
      .check();
    await page.getByRole("button", { name: /^Launch/ }).click();
    await page.getByRole("button", { name: "Skip to result" }).click();
    await page
      .getByRole("button", { name: "Replay", exact: true })
      .waitFor({ timeout });
    seen.final = squash(
      await page
        .getByRole("status")
        .filter({ hasText: /Run complete|Run failed/ })
        .first()
        .innerText(),
    );
    seen.memoryState = squash(
      await page.getByTestId("memory-state").first().innerText(),
    );
    await audit("arena");
    await shot("2-arena");
  });

  await step("what changed", async () => {
    await page.getByRole("button", { name: /What changed/ }).click();
    const sheet = page.getByRole("dialog", { name: "What changed" });
    await sheet.getByTestId("memory-block").waitFor({ timeout });
    seen.changes = squash(await sheet.innerText());
    await audit("what changed");
    await shot("3-what-changed");
    await page.keyboard.press("Escape");
  });

  await step("battle room", async () => {
    await nav("Battle Room");
    await page
      .getByRole("heading", { name: "Round 1", exact: true })
      .waitFor({ timeout });
    await audit("battle room");
  });

  await step("vault", async () => {
    await nav("Memory Vault");
    await page.getByTestId("vault-constellation").waitFor({ timeout });
    await audit("vault");
  });

  await step("lab", async () => {
    await nav("Intelligence Lab");
    await page.locator('.lab[data-evidence="available"]').waitFor({ timeout });
    const chips = page
      .getByRole("radiogroup", { name: "Benchmark" })
      .getByRole("radio");
    seen.lab = { chips: [], verdicts: {} };
    const count = await chips.count();
    for (let index = 0; index < count; index += 1) {
      await chips.nth(index).click();
      await page.waitForTimeout(700);
      const name = squash(await chips.nth(index).innerText());
      seen.lab.chips.push(name);
      const lab = squash(await page.locator(".lab").innerText());
      seen.lab.verdicts[name] =
        lab.match(/Memory ON [^.]*?metrics?/)?.[0] ?? null;
      await audit(`lab ${name}`);
    }
    // Back on the newest benchmark, which is the one the Lab opens on.
    await chips.nth(0).click();
    await page.waitForTimeout(700);
    await shot("4-lab");
    await page.getByRole("button", { name: "Data", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Data" });
    await drawer.waitFor({ timeout });
    await page.waitForTimeout(600);
    await drawer.getByRole("button", { name: "Verify in browser" }).click();
    const verdict = drawer
      .getByRole("status")
      .filter({ hasText: /records match|do not match|could not/i })
      .first();
    await verdict.waitFor({ timeout });
    seen.verify = squash(await verdict.innerText());
    await audit("lab data drawer");
    await shot("5-lab-data");
    await page.keyboard.press("Escape");
  });
} catch (error) {
  failed = `${error instanceof Error ? error.message : error}`.split("\n")[0];
  await shot("failed").catch(() => undefined);
}
seen.failed = failed;
seen.placeholder = placeholder;
seen.clean =
  !failed &&
  seen.world?.href === live &&
  seen.console.length === 0 &&
  seen.pageErrors.length === 0 &&
  seen.failedRequests.length === 0 &&
  seen.apiRequests.length === 0 &&
  placeholder.length === 0 &&
  Object.values(seen.screens).every(
    (screen) => !screen.sideways && !screen.lampsHidden,
  );
await writeFile(
  resolve(out, "seen.json"),
  `${JSON.stringify(seen, null, 2)}\n`,
);
await browser.close();
console.log(
  `${seen.clean ? "OK" : "NOT CLEAN"}: ${seen.final ?? failed} | badge ${seen.world?.text ?? "missing"} -> ${seen.world?.href ?? "none"} | console ${seen.console.length}, page errors ${seen.pageErrors.length}, failed requests ${seen.failedRequests.length}, /api requests ${seen.apiRequests.length}, placeholder on ${placeholder.length} screens`,
);
for (const line of seen.console)
  console.log(`  console ${line.type}: ${line.text}`);
for (const line of seen.pageErrors) console.log(`  page error: ${line}`);
for (const line of seen.failedRequests)
  console.log(`  failed: ${line.url} ${line.failure}`);
process.exit(seen.clean ? 0 : 1);
