import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../../scripts/plain-language.mjs";
import { ApiError } from "../../api";
import { LAB, MEASURES, PROBLEM } from "../../copy/lab";
import { setView } from "../../copy/view";
import { describeError } from "../../lib/errors";
import { ABOUT_URL } from "../../lib/lab/about";
import { REGISTERED, formatArm } from "../../lib/lab/metrics";
import { reducedMotion, stubApi } from "../../testing/labApi";
import {
  analysis,
  available,
  entry,
  gemini,
  invalid,
  partial,
  racing,
  running as runningFixture,
  trio,
  unavailable,
  verification,
} from "../../testing/manifests";
import { Lab } from "../Lab";
import { Data } from "./Data";
import LabScreen from "./LabScreen";
import { Plots } from "./Plots";
import { Race } from "./Race";

// The Plain view of the Lab ("Does it work?"): a stranger reads it. These tests render it with
// realistic data in each state a visitor can reach, list every string a person can see or hear
// (the text, the names and titles, the tooltips, and the text only read aloud) and fail on any word
// of docs/PLAIN_LANGUAGE.md outside the technical details. The Technical view is held exactly as it
// was by the older tests of this folder, which run in it.

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

interface Seen {
  kind: string;
  text: string;
}

const outside = (node: Element | null) =>
  node !== null &&
  node.closest("[data-technical], [data-ai-notes], script, style") === null;

// What the audit reads: every disclosure that is not technical is opened first, as a person would.
function perceivable(): Seen[] {
  document
    .querySelectorAll<HTMLDetailsElement>("details:not([data-technical])")
    .forEach((details) => {
      details.open = true;
    });
  const seen: Seen[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent?.replace(/\s+/g, " ").trim();
    if (text && outside(walker.currentNode.parentElement))
      seen.push({ kind: "text", text });
  }
  for (const attribute of ["title", "aria-label", "placeholder", "alt"])
    for (const node of document.querySelectorAll(`[${attribute}]`)) {
      const text = node.getAttribute(attribute)?.replace(/\s+/g, " ").trim();
      if (text && outside(node)) seen.push({ kind: attribute, text });
    }
  return seen;
}

// The bubbles a mouse or a keyboard reaches.
function tooltips(): Seen[] {
  const seen: Seen[] = [];
  for (const host of Array.from(document.querySelectorAll(".tip-host"))) {
    fireEvent.mouseEnter(host);
    const bubble = document.querySelector(".tip");
    const walker = document.createTreeWalker(
      bubble ?? document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (bubble && walker.nextNode()) {
      const text = walker.currentNode.textContent?.replace(/\s+/g, " ").trim();
      if (text && outside(walker.currentNode.parentElement))
        seen.push({ kind: "tooltip", text });
    }
    fireEvent.mouseLeave(host);
  }
  return seen;
}

const jargon = (seen: Seen[]) =>
  seen.flatMap(({ kind, text }) =>
    BANNED.filter(({ re }) => re.test(text)).map(
      ({ term }) => `${kind}: "${text.slice(0, 90)}" has ${term}`,
    ),
  );

beforeEach(() => {
  localStorage.clear();
  reducedMotion(true);
  setView("plain", { remember: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const verdictOf = (found = gemini()) => found.analysis!.verdict;
const radios = () => screen.getAllByRole("radio");
const chip = (name: RegExp) => screen.getByRole("radio", { name });

describe("the short answer, first", () => {
  it("asks the question, says how many times it was tested and gives the honest answer in the server's own counts", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    const card = await screen.findByTestId("lab-answer");
    const { better, equal, worse, unmeasurable, total, not_better } =
      verdictOf();
    expect(
      within(card).getByRole("heading", { name: "Does Memory help?" }),
    ).toBeVisible();
    expect(card).toHaveTextContent("We tested it 5 times each way.");
    expect(card).toHaveTextContent(
      `The honest answer: Memory was not better on ${not_better} of the ${total} measures.`,
    );
    expect(card).toHaveTextContent(
      `It did better on ${better}, made no difference on ${equal}, did worse on ${worse}, and could not be compared on ${unmeasurable}.`,
    );
    expect(card).toHaveTextContent(
      "This is a small test. It shows a direction, not a guarantee",
    );
    expect(card).not.toHaveTextContent(
      /\b(proves?|proof|significant\w*|improves?)\b/i,
    );
    expect(card).toHaveTextContent("Showing the third round of tests.");
  });

  it("keeps the server's own sentence word for word under 'How is this worked out?', as a technical detail, and shows it nowhere else", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    const card = await screen.findByTestId("lab-answer");
    const { headline, detail } = verdictOf();
    expect(within(card).getByText("How is this worked out?")).toBeVisible();
    const technical = within(card).getByText(headline);
    expect(technical.closest("[data-technical]")).not.toBeNull();
    expect(technical.closest("[data-technical]")).toHaveTextContent(detail);
    expect(
      jargon(perceivable()).filter((line) => line.includes("metrics")),
    ).toEqual([]);
    expect(perceivable().filter(({ text }) => text.includes(headline))).toEqual(
      [],
    );
  });

  it("explains what is compared in a few plain sentences: the same AI and budget, Memory off and on, and what each word means", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    const card = await screen.findByTestId("lab-answer");
    const how = card.querySelector(".answer-how-body > p") as HTMLElement;
    expect(how).toHaveTextContent(
      "once with Memory off and once with Memory on",
    );
    expect(how).toHaveTextContent("the same AI and budget");
    expect(how).toHaveTextContent(
      /did better, made no difference or did worse/,
    );
    expect(how).toHaveTextContent(
      /could not be compared means some tries never finished/,
    );
    expect(how.textContent!.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(
      3,
    );
  });

  it("says so far, and how many of the planned tries are done, for a test still being measured", async () => {
    stubApi({ evidence: racing() });
    render(<LabScreen />);
    await screen.findByTestId("lab-answer");
    fireEvent.click(chip(/^Second round of tests/));
    const card = screen.getByTestId("lab-answer");
    expect(card).toHaveTextContent(
      "So far we have tested it 3 times each way, out of 5 planned.",
    );
    expect(card).toHaveTextContent("The honest answer so far:");
    expect(card).toHaveTextContent(/these numbers can still change/);
    expect(
      within(card).getByRole("img", {
        name: "Being measured now, 3 of 5 tries",
      }),
    ).toBeVisible();
  });
});

describe("what we measured", () => {
  it("has a row for every registered measure with a plain name, what it counts, which way is better, both numbers and how it went", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    const list = await screen.findByRole("region", {
      name: "What we measured",
    });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(7);
    const { metrics } = gemini().analysis!;
    metrics.forEach((metric, index) => {
      const copy = MEASURES[metric.key].plain;
      const row = rows[index];
      expect(REGISTERED[index]).toBe(metric.key);
      expect(
        within(row).getByRole("heading", { name: copy.name }),
      ).toBeVisible();
      expect(row).toHaveTextContent(copy.what);
      expect(row).toHaveTextContent(
        metric.direction === "higher" ? "More is better." : "Fewer is better.",
      );
      if (copy.note) expect(row).toHaveTextContent(copy.note);
      expect(row).toHaveTextContent(
        `Memory off${formatArm(metric.key, metric.off, "plain")}`,
      );
      expect(row).toHaveTextContent(
        `Memory on${formatArm(metric.key, metric.on, "plain")}`,
      );
      expect(row).toHaveTextContent(LAB.plain.outcome[metric.outcome].word);
      expect(row).toHaveAttribute("data-outcome", metric.outcome);
      // An outcome is words and an icon as well as a colour.
      expect(row.querySelector(".measure-outcome svg")).not.toBeNull();
    });
  });

  it("keeps the builders' names in the technical details under the list, with the sign test", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    const list = await screen.findByRole("region", {
      name: "What we measured",
    });
    const technical = list.querySelector("[data-technical]") as HTMLElement;
    expect(technical).toHaveTextContent("Cross-domain lesson transfer");
    expect(technical).toHaveTextContent("known_failure_modes");
    expect(technical).toHaveTextContent(/Sign test, ties dropped/);
    expect(technical).toHaveTextContent(/p = /);
  });

  it("says a try that never finished in words, not as a number", async () => {
    stubApi({ evidence: available() });
    render(<LabScreen />);
    const list = await screen.findByRole("region", {
      name: "What we measured",
    });
    const rounds = within(list)
      .getByRole("heading", { name: "Rounds needed" })
      .closest("li") as HTMLElement;
    expect(rounds).toHaveTextContent("Memory off0 of 5 finished");
    expect(rounds).toHaveTextContent(
      "Memory on3 of 5 finished, the middle one was 3",
    );
    expect(rounds).toHaveTextContent("Could not be compared");
  });
});

describe("the picker", () => {
  it("names each benchmark by its place in time, keeps the version and the model out of sight, and selects as before", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    await screen.findByTestId("lab-answer");
    expect(screen.getByRole("radiogroup")).toHaveAccessibleName(
      "Choose a round of tests",
    );
    expect(radios().map((node) => node.textContent)).toEqual([
      "Third round of testsFinished",
      "Second round of testsFinished",
      "First round of testsFinished",
    ]);
    expect(radios().map((node) => node.getAttribute("aria-checked"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(screen.queryByText(/^v\d$/)).toBeNull();
    expect(document.body).not.toHaveTextContent(/gemini-3\.5|gpt-oss/);

    fireEvent.click(chip(/^First round of tests/));
    expect(chip(/^First round of tests/)).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByTestId("lab-answer")).toHaveTextContent(
      "Showing the first round of tests.",
    );
    expect(screen.getByTestId("lab-answer")).toHaveTextContent(
      `Memory was not better on ${verdictOf(entry()).not_better} of the 7 measures`,
    );
    fireEvent.keyDown(chip(/^First round of tests/), { key: "ArrowLeft" });
    expect(chip(/^Second round of tests/)).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(chip(/^Second round of tests/)).toHaveFocus();
  });

  it("puts the version, the model and the server's own words in the tooltip, marked as technical", async () => {
    stubApi({
      evidence: racing(
        "waiting 4m24s for Groq quota (15 of 100 daily requests left)",
      ),
    });
    render(<LabScreen />);
    await screen.findByTestId("lab-answer");
    const second = chip(/^Second round of tests/);
    fireEvent.mouseEnter(second.parentElement!);
    const bubble = document.querySelector(".tip") as HTMLElement;
    expect(bubble).toHaveTextContent("Being measured right now.");
    expect(bubble).toHaveTextContent(
      "Waiting for the AI service to allow more requests.",
    );
    const technical = Array.from(
      bubble.querySelectorAll("[data-technical]"),
    ).map((node) => node.textContent);
    expect(technical.join(" ")).toMatch(/v2 · gpt-oss-120b/);
    expect(technical.join(" ")).toMatch(/Groq quota/);
    expect(
      bubble.querySelectorAll(".tip-line:not([data-technical])")[0],
    ).toHaveTextContent("Not finished: 3 of 5 tries done so far.");
    expect(second).toHaveAttribute("data-live", "true");
  });

  it("says in words whether a test is being measured, paused, stopped early or just not finished", async () => {
    const wordsOf = async (evidence: unknown) => {
      stubApi({ evidence: evidence as never });
      const view = render(<LabScreen />);
      await screen.findByTestId("lab-answer");
      const second = chip(/^Second round of tests/);
      const said = [
        second.textContent,
        within(second).getByRole("img").getAttribute("aria-label"),
      ];
      view.unmount();
      return said;
    };
    expect(await wordsOf(racing())).toEqual([
      "Second round of tests3/5Being measured now",
      "Being measured now, 3 of 5 tries",
    ]);
    expect(
      await wordsOf({
        ...racing(),
        running: runningFixture({ status: "paused" }),
      }),
    ).toEqual(["Second round of tests3/5Paused", "Paused, 3 of 5 tries"]);
    expect(await wordsOf({ ...racing(), running: null })).toEqual([
      "Second round of tests3/5Not finished",
      "Not finished, 3 of 5 tries",
    ]);
    expect(
      await wordsOf({
        ...racing(),
        running: null,
        benchmarks: [entry(), { ...partial(2), state: "incomplete" }],
      }),
    ).toEqual([
      "Second round of tests2/5Stopped early",
      "Stopped early, 2 of 5 tries",
    ]);
  });
});

describe("a record that failed its check", () => {
  it("says what happened, that nothing was lost, shows no number and offers one button that takes you to a test that passed", async () => {
    stubApi({ evidence: { ...racing(), benchmarks: [entry(), invalid()] } });
    render(<LabScreen />);
    await screen.findByTestId("lab-answer");
    fireEvent.click(chip(/Failed its check/));
    const card = screen.getByTestId("lab-answer");
    expect(card).toHaveAttribute("data-state", "invalid");
    expect(card).toHaveTextContent("We cannot answer from this record.");
    expect(card).toHaveTextContent("Nothing was lost.");
    // Nothing numeric is said in the open: the server's reason, which has digits, is a technical detail.
    const open = card.cloneNode(true) as HTMLElement;
    open.querySelectorAll("[data-technical]").forEach((node) => node.remove());
    expect(open.textContent).not.toMatch(/\d/);
    expect(document.querySelector(".lab-measured")).toBeNull();
    expect(document.querySelector(".lab-race")).toBeNull();
    // The server's own reason is a technical detail.
    const technical = card.querySelector("[data-technical]") as HTMLElement;
    expect(technical).toHaveTextContent(
      "SHA-256 mismatch for 1-on-ticketing.json",
    );
    expect(
      perceivable()
        .map(({ text }) => text)
        .join(" "),
    ).not.toMatch(/SHA-256/);

    fireEvent.click(
      within(card).getByRole("button", { name: "Look at another test" }),
    );
    expect(chip(/^First round of tests/)).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByTestId("lab-answer")).toHaveAttribute(
      "data-state",
      "answer",
    );
  });

  it("offers to check again when no other test passed", async () => {
    const { fetchMock } = stubApi({
      evidence: { ...racing(), benchmarks: [invalid()], running: null },
    });
    render(<LabScreen />);
    const card = await screen.findByTestId("lab-answer");
    const calls = fetchMock.mock.calls.length;
    fireEvent.click(within(card).getByRole("button", { name: "Check again" }));
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.length).toBeGreaterThan(calls),
    );
  });
});

describe("nothing published yet", () => {
  it("is a designed empty state: what the page is for, that nothing was made up, and where to read about the tests", async () => {
    stubApi({ evidence: unavailable() });
    const { container } = render(<LabScreen />);
    const empty = await screen.findByTestId("lab-empty");
    expect(container.querySelector(".lab")).toHaveAttribute(
      "data-evidence",
      "unavailable",
    );
    expect(
      within(empty).getByRole("heading", { name: "No test results yet." }),
    ).toBeVisible();
    expect(empty).toHaveTextContent(
      "check whether Memory really helps the Planner and the Attacker",
    );
    expect(empty).toHaveTextContent(
      "once with Memory off and once with Memory on",
    );
    expect(empty).toHaveTextContent("No number has been made up");
    const link = within(empty).getByRole("link", {
      name: /Read how the tests work/,
    });
    expect(link).toHaveAttribute("href", ABOUT_URL);
    expect(link).toHaveAttribute("target", "_blank");
    // The server's reason is there for an expert, and not in the open.
    expect(empty.querySelector("[data-technical]")).toHaveTextContent(
      "No validated real-model benchmark is published under results/.",
    );
    expect(document.querySelector(".lab-race, .lab-plots")).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    // Nothing is being measured, so it does not say that something is.
    expect(empty).not.toHaveTextContent(/being measured|paused/);
  });

  it("says that a test is being measured right now, and how many tries are done, when there is not yet a result to show", async () => {
    stubApi({ evidence: unavailable(runningFixture({ pairs_done: 0 })) });
    render(<LabScreen />);
    const empty = await screen.findByTestId("lab-empty");
    expect(empty).toHaveTextContent(
      "A test is being measured right now. 0 of 5 tries are done.",
    );
    fireEvent.click(document.body);
    expect(jargon(perceivable())).toEqual([]);
  });

  it("says a test that is paused is paused", async () => {
    stubApi({
      evidence: unavailable(
        runningFixture({ pairs_done: 1, status: "paused" }),
      ),
    });
    render(<LabScreen />);
    expect(await screen.findByTestId("lab-empty")).toHaveTextContent(
      "A test is paused for now. 1 of 5 tries are done.",
    );
  });
});

describe("when the server does not answer", () => {
  it("says what happened, that nothing was lost, and gives a button to try again that works", async () => {
    const api = { evidence: available(), offline: true };
    const { fetchMock } = stubApi(api);
    const { container } = render(<LabScreen />);
    const problem = await screen.findByRole("alert");
    expect(container.querySelector(".lab")).toHaveAttribute(
      "data-evidence",
      "error",
    );
    expect(problem).toHaveTextContent(PROBLEM.kinds.offline.title);
    expect(problem).toHaveTextContent(PROBLEM.kinds.offline.lost);
    // What the server's own answer was, in words, is a technical detail.
    const said = describeError(new ApiError(0, "x"), "evidence", "plain");
    expect(problem.querySelector("[data-technical]")).toHaveTextContent(
      said.title,
    );
    expect(screen.queryByTestId("lab-answer")).toBeNull();
    expect(container.querySelectorAll(".measure, .mean-value")).toHaveLength(0);
    const calls = fetchMock.mock.calls.length;

    api.offline = false;
    fireEvent.click(within(problem).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("lab-answer")).toBeVisible();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the results it has when a later check fails, and says they were loaded a moment ago", async () => {
    vi.useFakeTimers();
    const api = { evidence: available(), offline: false };
    stubApi(api);
    render(<LabScreen />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId("lab-answer")).toBeVisible();
    api.offline = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    const problem = screen.getByRole("alert");
    expect(problem).toHaveTextContent(PROBLEM.kinds.offline.keptTitle);
    expect(problem).toHaveTextContent(PROBLEM.kinds.offline.kept);
    expect(
      within(problem).getByRole("button", { name: "Try again" }),
    ).toBeVisible();
    expect(screen.getByTestId("lab-answer")).toBeVisible();
  });

  it("puts a problem that is already on the screen into the other words when the words are switched", async () => {
    stubApi({ evidence: available(), offline: true });
    render(<LabScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      PROBLEM.kinds.offline.title,
    );
    act(() => setView("technical", { remember: false }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Can’t reach the backend",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(
      PROBLEM.kinds.offline.title,
    );
    act(() => setView("plain", { remember: false }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      PROBLEM.kinds.offline.title,
    );
  });
});

describe("the first load", () => {
  it("shows the shape of the screen, with plain words for a screen reader, and nothing that looks measured", async () => {
    let release: () => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () =>
              resolve({ ok: true, status: 200, json: async () => available() });
          }),
      ),
    );
    const { container } = render(<LabScreen />);
    const loading = container.querySelector('.lab[data-evidence="loading"]');
    expect(loading).toHaveAttribute("aria-busy", "true");
    expect(
      within(loading as HTMLElement).getByRole("status"),
    ).toHaveTextContent("Loading the test results");
    expect(loading!.querySelector(".skeleton-answer")).not.toBeNull();
    expect(loading!.querySelector(".skeleton-measures")).not.toBeNull();
    expect(jargon(perceivable())).toEqual([]);
    await act(async () => release());
    expect(await screen.findByTestId("lab-answer")).toBeVisible();
  });

  it("is never blank while the code of the screen loads, and then shows the answer", async () => {
    stubApi({ evidence: available() });
    render(<Lab />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByTestId("lab-answer")).toBeVisible();
  });
});

describe("the tiles, the race and the plots in plain words", () => {
  it("names each tile for what it measures, says its outcome in words, and keeps the technical name in the tooltip", async () => {
    stubApi({ evidence: available() });
    render(<LabScreen />);
    const glance = await screen.findByRole("region", { name: "At a glance" });
    const strip = within(glance).getByRole("list", {
      name: "What happened on each measure",
    });
    const tiles = within(strip).getAllByRole("img");
    expect(tiles).toHaveLength(7);
    expect(tiles[0]).toHaveAccessibleName("Weak spots found: Memory did worse");
    expect(tiles[3]).toHaveAccessibleName(
      "Situations tried: Memory did better",
    );
    expect(tiles[5]).toHaveAccessibleName(
      "Rounds needed: Could not be compared",
    );
    expect(within(tiles[0]).getByText("Memory did worse")).toBeVisible();
    expect(within(tiles[5]).getByText("0 of 5 finished")).toBeVisible();
    fireEvent.mouseEnter(tiles[6]);
    const bubble = document.querySelector(".tip") as HTMLElement;
    expect(bubble).toHaveTextContent(
      "Lessons carried over: Memory did better. Memory off: 0. Memory on: 1.",
    );
    expect(bubble.querySelector("[data-technical]")).toHaveTextContent(
      "Technical name: Cross-domain lesson transfer.",
    );
    fireEvent.mouseLeave(tiles[6]);
    // Every number of the tiles is the one the server computed, and the sentence says how to read them.
    expect(glance).toHaveTextContent(
      "The top bar is Memory off and the lower bar is Memory on",
    );
  });

  it("says in words what a try of the race is, with each situation named and its id kept out of sight", () => {
    const { sequences } = analysis();
    const { container } = render(<Race sequences={sequences} />);
    expect(
      screen.getByRole("heading", { name: "Watch one try" }),
    ).toBeVisible();
    expect(container.querySelector(".lab-section-head p")).toHaveTextContent(
      "A tick means the plan held. A cross means it broke.",
    );
    expect(screen.getByRole("group", { name: "Choose a try" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Try 2" })).toBeVisible();
    expect(container.querySelector('[data-lane="off"]')).toHaveAccessibleName(
      "Memory off",
    );
    const first = container.querySelector(
      '[data-lane="on"] .atk',
    ) as HTMLElement;
    expect(first).toHaveTextContent(
      "A payment arrives after the seat was given away",
    );
    expect(first).toHaveAccessibleName(
      "A payment arrives after the seat was given away: the plan broke, matches a lesson",
    );
    expect(first).toHaveAttribute("data-test-id", "TK-PAY-AFTER-EXPIRY");
    expect(container).not.toHaveTextContent(/TK-/);
    // The same numbers as the Technical view, with a word under each.
    const numerals = (lane: string) =>
      ["attacks", "failures", "transferred"].map((stat) =>
        Number(
          container
            .querySelector(
              `[data-lane="${lane}"] [data-stat="${stat}"] .lane-stat-value`,
            )
            ?.getAttribute("data-value"),
        ),
      );
    expect(numerals("off")).toEqual([4, 4, 1]);
    expect(numerals("on")).toEqual([5, 3, 2]);
    expect(
      container.querySelector('[data-lane="on"] .lane-stats'),
    ).toHaveTextContent("5tried3broke it2matched a lesson");
    expect(
      container.querySelector('[data-lane="on"] [data-column="0"] .cell-round'),
    ).toHaveTextContent("Round 1");
  });

  it("says in the plots which side each number is, with the outcome in words, and how to read them", () => {
    const { container } = render(<Plots analysis={analysis()} />);
    expect(
      screen.getByRole("heading", { name: "Every try, compared" }),
    ).toBeVisible();
    expect(container.querySelector(".lab-section-head p")).toHaveTextContent(
      "Each line is one try. It joins the Memory off dot (light blue) to the Memory on dot (purple).",
    );
    expect(container.querySelector(".lab-section-head p")).toHaveTextContent(
      "A hollow dot means that try did not finish.",
    );
    const row = (name: string) =>
      screen.getByRole("group", { name }).closest("li") as HTMLElement;
    const weak = row("Weak spots found");
    expect(weak).toHaveTextContent("More is better");
    expect(weak).toHaveTextContent("Memory off3.8");
    expect(weak).toHaveTextContent("Memory on2.4");
    expect(
      within(weak).getByRole("img", { name: "Memory did worse" }),
    ).toHaveTextContent("Memory did worse");
    expect(row("Same failure again")).toHaveTextContent("Fewer is better");
    expect(screen.getByText("Extra measures")).toBeVisible();
    expect(
      screen.getByRole("group", {
        name: "Situations picked again, an extra measure",
      }),
    ).toBeVisible();
    // The tooltip says it in words, and the sign test's own words are marked technical.
    fireEvent.mouseEnter(
      screen.getByRole("group", { name: "Situations tried" }),
    );
    const bubble = document.querySelector(".tip") as HTMLElement;
    expect(bubble).toHaveTextContent(
      "Memory on scored higher in 3 tries, lower in 1, and the same in 1.",
    );
    expect(bubble).toHaveTextContent(
      "This is a small test, so it shows a direction, not a guarantee.",
    );
    expect(bubble.querySelector("[data-technical]")).not.toBeNull();
    expect(
      Array.from(bubble.querySelectorAll("[data-technical]"))
        .map((node) => node.textContent)
        .join(" "),
    ).toMatch(/Sign test, ties dropped: 4 pairs\.[\s\S]*p = 0\.625/);
  });
});

describe("the Data drawer in plain words", () => {
  const open = () => {
    fireEvent.click(screen.getByRole("button", { name: "Data" }));
    return screen.getByRole("dialog", { name: "Data" });
  };

  it("says in the open how it was run and how to check it, and keeps the model, the settings, the hashes and the commands in the technical details", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={entry()} name="first round of tests" />);
    const dialog = open();
    expect(dialog).toHaveTextContent("First round of tests");
    expect(
      within(dialog).getByRole("heading", { name: "How it was run" }),
    ).toBeVisible();
    expect(dialog).toHaveTextContent("Tries5 of 5 planned");
    expect(dialog).toHaveTextContent("up to 3 rounds, 2 situations each");
    expect(
      within(dialog).getByRole("heading", { name: "Check the record" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("button", { name: "Check in this browser" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("button", { name: "Check on the server" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("heading", { name: "Every try, side by side" }),
    ).toBeVisible();
    const technical = dialog.querySelector("[data-technical]") as HTMLElement;
    expect(technical).toHaveTextContent("openai/gpt-oss-120b");
    expect(technical).toHaveTextContent("make bench-v2");
    expect(technical).toHaveTextContent("0-off-ticketing.json");
    expect(technical).toHaveTextContent("Seeds");
    expect(jargon(perceivable())).toEqual([]);
  });

  it("checks the records in the browser and says the result in words, and a changed record in words too", async () => {
    stubApi({
      evidence: { available: true },
      tamper: { "1-on-ticketing.json": '{"record":"edited"}' },
    });
    render(<Data entry={entry()} name="first round of tests" />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Check in this browser" }),
    );
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(
      "Something does not match: only 14 of 15 records are unchanged.",
    );
    expect(alert).toHaveTextContent(
      "Nothing on your computer was changed. Check again",
    );
    expect(jargon(perceivable())).toEqual([]);
  });

  it("says the server's check in words, and keeps the server's own message in the technical details", async () => {
    stubApi({
      evidence: { available: true },
      verify: { status: 200, body: verification() },
    });
    render(<Data entry={entry()} name="first round of tests" />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Check on the server" }),
    );
    const result = await within(dialog).findByText(
      "The server's check passed: 15 of 15 records match.",
    );
    expect(result.closest("[role=status]")).not.toBeNull();
    expect(
      dialog.querySelector(".verify-rules[data-technical]"),
    ).toHaveTextContent("SHA-256 of every raw record against the manifest");
    expect(jargon(perceivable())).toEqual([]);
  });

  it("says in words that the server could not run the check, and keeps its message in the technical details", async () => {
    stubApi({
      evidence: { available: true },
      verify: { status: 404, body: { detail: "Benchmark evidence not found" } },
    });
    render(<Data entry={entry()} name="first round of tests" />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Check on the server" }),
    );
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(
      "The server could not run the check. Nothing was changed.",
    );
    expect(alert.querySelector("[data-technical]")).toHaveTextContent(
      "Benchmark evidence not found",
    );
    expect(jargon(perceivable())).toEqual([]);
  });

  it("still offers the commands, inside the technical details, when no benchmark has been published", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={null} />);
    const dialog = open();
    expect(dialog.querySelector("[data-technical]")).toHaveTextContent(
      "make bench-v3",
    );
    expect(within(dialog).queryByRole("button", { name: /check/i })).toBeNull();
  });

  it("offers the same commands for a record that failed its check, which has no manifest to show", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={invalid()} />);
    const dialog = open();
    expect(dialog.querySelector("[data-technical]")).toHaveTextContent(
      "make bench-v2",
    );
    expect(within(dialog).queryByRole("button", { name: /check/i })).toBeNull();
    expect(jargon(perceivable())).toEqual([]);
  });
});

describe("no word of the builders' language, in any state, outside the technical details", () => {
  async function lab(evidence: unknown, offline = false) {
    stubApi({
      evidence: evidence as never,
      offline,
      verify: { status: 200, body: verification() },
    });
    render(<LabScreen />);
    await vi.waitFor(() =>
      expect(
        document.querySelector('.lab:not([data-evidence="loading"])'),
      ).not.toBeNull(),
    );
  }

  it("finds every string, so a banned word coming back is caught", async () => {
    setView("technical", { remember: false });
    await lab(available());
    expect(perceivable().length).toBeGreaterThan(50);
    expect(jargon(perceivable()).length).toBeGreaterThan(10);
  });

  it("available: the answer, what we measured, the tiles, the race, the plots and every tooltip", async () => {
    await lab(trio());
    const seen = [...perceivable(), ...tooltips()];
    expect(seen.length).toBeGreaterThan(300);
    expect(jargon(seen)).toEqual([]);
  });

  it("available: each of the three tests, and a different try in the race", async () => {
    await lab(trio());
    for (const name of [/^Second round/, /^First round/, /^Third round/]) {
      fireEvent.click(chip(name));
      expect(jargon([...perceivable(), ...tooltips()])).toEqual([]);
    }
    fireEvent.click(screen.getByRole("button", { name: /^Try 3/ }));
    expect(jargon(perceivable())).toEqual([]);
  });

  it("partial: a test still being measured, with its live tooltip", async () => {
    await lab(
      racing(
        "waiting 4m24s for Groq quota (15 of 100 daily requests left, 15 kept in reserve)",
      ),
    );
    fireEvent.click(chip(/^Second round/));
    expect(screen.getByTestId("lab-answer")).toHaveTextContent("So far");
    expect(jargon([...perceivable(), ...tooltips()])).toEqual([]);
  });

  it("invalid: a record that failed its check, selected, and beside the others", async () => {
    await lab({ ...racing(), benchmarks: [entry(), invalid()] });
    expect(jargon([...perceivable(), ...tooltips()])).toEqual([]);
    fireEvent.click(chip(/Failed its check/));
    expect(jargon([...perceivable(), ...tooltips()])).toEqual([]);
  });

  it("invalid: a record that was not real evidence, which the page refuses by itself", async () => {
    await lab(available({ evidence: "mock-transport" }));
    expect(screen.getByTestId("lab-answer")).toHaveAttribute(
      "data-state",
      "invalid",
    );
    expect(jargon(perceivable())).toEqual([]);
  });

  it("empty: nothing published yet", async () => {
    await lab(unavailable());
    expect(jargon([...perceivable(), ...tooltips()])).toEqual([]);
  });

  it("error: the server does not answer", async () => {
    await lab(available(), true);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(jargon(perceivable())).toEqual([]);
  });

  it("the Data drawer: closed, open, and after each check", async () => {
    await lab(trio());
    fireEvent.click(screen.getByRole("button", { name: "Data" }));
    const dialog = screen.getByRole("dialog", { name: "Data" });
    expect(jargon(perceivable())).toEqual([]);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Check in this browser" }),
    );
    await within(dialog).findByText(/records match what was written down/);
    expect(jargon(perceivable())).toEqual([]);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Check on the server" }),
    );
    await within(dialog).findByText(/The server's check/);
    expect(jargon(perceivable())).toEqual([]);
  });
});

describe("the Technical view is the screen it always was", () => {
  beforeEach(() => setView("technical", { remember: false }));

  it("shows the server's headline word for word as its verdict, in the technical words, with none of the plain cards", async () => {
    stubApi({ evidence: trio() });
    const { container } = render(<LabScreen />);
    const headline = verdictOf().headline;
    expect(await screen.findByText(headline)).toBeVisible();
    expect(screen.getByRole("region", { name: "Verdict" })).toHaveTextContent(
      headline,
    );
    expect(screen.queryByTestId("lab-answer")).toBeNull();
    expect(container.querySelector(".lab-measured")).toBeNull();
    expect(screen.getByRole("radiogroup", { name: "Benchmark" })).toBeVisible();
    expect(radios()[0]).toHaveTextContent("v3");
    expect(container.querySelector("[data-technical]")).toBeNull();
    expect(
      screen.getByText("Same model, same budget: only memory differs."),
    ).toBeVisible();
  });

  it("keeps the error panel with its icon, and no Plain button", async () => {
    stubApi({ evidence: available(), offline: true });
    render(<LabScreen />);
    expect(await screen.findByText("Can’t reach the backend")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toHaveTextContent(
      "",
    );
  });

  it("switches by itself when the words are switched, with no reload", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    await screen.findByText(verdictOf().headline);
    expect(screen.queryByTestId("lab-answer")).toBeNull();
    act(() => setView("plain", { remember: false }));
    expect(await screen.findByTestId("lab-answer")).toBeVisible();
    expect(
      perceivable().some(({ text }) => text.includes(verdictOf().headline)),
    ).toBe(false);
    act(() => setView("technical", { remember: false }));
    expect(await screen.findByText(verdictOf().headline)).toBeVisible();
    expect(screen.queryByTestId("lab-answer")).toBeNull();
  });
});
