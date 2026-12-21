import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../../scripts/plain-language.mjs";
import { setView } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import { lessonWords } from "../../lib/lessons";
import { deriveRun, type RunView } from "../../lib/runView";
import type { RunSession } from "../../session/useRunSession";
import { baselineRecord } from "../../testing/records";
import type { Experience, RunRecord } from "../../types";
import { ChangesSheet } from "./ChangesSheet";
import { MemoryBlockLazy } from "./lazy";
import { MemoryBlock } from "./MemoryBlock";
import { MemoryState } from "./MemoryState";
import { PairCompare } from "./PairCompare";
import { PairTabs } from "./PairTabs";

// Reduced motion, and no backend: nothing here may depend on either.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => vi.unstubAllGlobals());

const viewOf = (record: RunRecord, memory: boolean): RunView => {
  const view = deriveRun(
    { ...record, request: { ...record.request, memory } },
    record.events.length,
  );
  if (!view) throw new Error("no view");
  return view;
};
const record = () => baselineRecord("ticketing");
const off = () => viewOf(record(), false);
const on = () => viewOf(record(), true);

describe("MemoryState", () => {
  it("says it in words, and says a replay was recorded that way", () => {
    const { rerender } = render(<MemoryState view={on()} origin="live" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Memory ON, recalled 3, stored 4",
    );
    expect(screen.getByTestId("memory-state")).toHaveAttribute(
      "data-memory",
      "on",
    );
    rerender(<MemoryState view={off()} origin="recorded" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Recorded with Memory OFF, nothing recalled",
    );
    expect(screen.getByTestId("memory-state")).toHaveAttribute(
      "data-memory",
      "off",
    );
  });
});

describe("PairCompare", () => {
  it("lays the two runs side by side, says there is no difference, and what it is", () => {
    const onLab = vi.fn();
    render(<PairCompare off={off()} on={on()} onLab={onLab} />);
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Memory OFF", "Memory ON"]);
    const row = (label: string) =>
      within(
        within(table).getByRole("rowheader", { name: label }).closest("tr")!,
      )
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(row("Failures proven")).toEqual(["4", "4"]);
    expect(row("Final checks passed")).toEqual(["5 of 5", "5 of 5"]);
    expect(row("Lessons recalled")).toEqual(["0", "3"]);
    expect(row("Lessons stored")).toEqual(["0", "4"]);
    expect(row("Countermeasures only in this plan")).toEqual(["none", "none"]);
    expect(screen.getByRole("status")).toHaveTextContent(/^No difference: /);
    expect(
      screen.getByText("One pair of runs, not a benchmark"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "The benchmarks are in the Lab" }),
    );
    expect(onLab).toHaveBeenCalledTimes(1);
  });

  it("says when Memory ON did worse, with both numbers", () => {
    const worse: RunView = {
      ...on(),
      finalRegression: on().finalRegression.map((result, index) =>
        index === 0 ? { ...result, passed: false } : result,
      ),
    };
    render(<PairCompare off={off()} on={worse} onLab={() => undefined} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Memory ON did worse here: 1 check still failing against 0 without memory.",
    );
    const checks = screen
      .getByRole("rowheader", { name: "Final checks passed" })
      .closest("tr")!;
    expect(checks).toHaveAttribute("data-same", "false");
  });

  it("waits for the run that is still going, and says where each one is", () => {
    render(
      <PairCompare
        off={off()}
        on={{ ...on(), phase: "running" }}
        onLab={() => undefined}
      />,
    );
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Both runs have to finish to be compared.",
    );
    expect(
      screen.getByText("Memory OFF: finished. Memory ON: running."),
    ).toBeInTheDocument();
  });
});

function fakeRun(views: (RunView | null)[], active: number, pair: boolean) {
  const select = vi.fn();
  const run = {
    view: views[active],
    views,
    session: {
      origin: "live",
      pair,
      active,
      chapters: views.map((view, index) => ({
        key: index === 0 ? "off" : "on",
        label: index === 0 ? "Memory OFF" : "Memory ON",
        record: view ? record() : null,
      })),
    },
    select,
  } as unknown as RunSession;
  return { run, select };
}

describe("PairTabs", () => {
  it("switches between the two runs", () => {
    const { run, select } = fakeRun([off(), on()], 1, true);
    render(<PairTabs run={run} />);
    const [first, second] = screen.getAllByRole("button");
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(second).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(first);
    expect(select).toHaveBeenCalledWith(0);
  });
});

describe("MemoryBlock", () => {
  it("shows a lesson that came back from several observations once, with how many", () => {
    const base = record();
    const lesson = (id: string, text: string) => ({
      id,
      domain: "ecommerce",
      failure_class: "capacity-overload",
      lesson: text,
      text: "",
      run_id: "r",
      test_id: "EC-LOAD-TIMEOUT",
    });
    const events = base.events.map((event) =>
      event.kind === "recalled"
        ? {
            ...event,
            data: {
              ...event.data,
              lessons: [
                lesson("a", "Bound demand before it reaches the database."),
                lesson("b", "Bound demand before it reaches the database."),
                lesson("c", "Bound demand before it reaches the database."),
                lesson("d", "Queue the overflow."),
              ],
            },
          }
        : event,
    );
    render(
      <MemoryBlock view={viewOf({ ...base, events }, true)} origin="live" />,
    );
    expect(
      screen.getByRole("heading", { name: /Recalled before round 1/ }),
    ).toHaveTextContent("Recalled before round 1 · 4 · 2 different");
    expect(
      screen.getAllByText("Bound demand before it reaches the database."),
    ).toHaveLength(1);
    expect(
      screen.getByTitle("3 stored observations of this lesson"),
    ).toHaveTextContent("×3");
    expect(
      screen.queryByTitle("1 stored observations of this lesson"),
    ).toBeNull();
    expect(screen.getByText("Queue the overflow.")).toBeInTheDocument();
  });
});

describe("ChangesSheet", () => {
  it("shows nothing until it is opened, then the pair, the memory block and every round", () => {
    const { run } = fakeRun([off(), on()], 1, true);
    const { rerender } = render(
      <ChangesSheet
        run={run}
        open={false}
        onClose={() => undefined}
        onLab={() => undefined}
      />,
    );
    expect(screen.queryByTestId("pair-compare")).toBeNull();
    expect(screen.queryByTestId("memory-block")).toBeNull();
    rerender(
      <ChangesSheet
        run={run}
        open
        onClose={() => undefined}
        onLab={() => undefined}
      />,
    );
    const sheet = screen.getByRole("dialog", { name: "What changed" });
    expect(within(sheet).getByTestId("pair-compare")).toBeInTheDocument();
    expect(within(sheet).getByTestId("memory-block")).toBeInTheDocument();
    expect(
      within(sheet)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent)
        .filter((text) => text?.startsWith("Round")),
    ).toEqual(["Round 1", "Round 2", "Round 3"]);
  });

  it("has no pair comparison for a single run, and closes", () => {
    const onClose = vi.fn();
    const { run } = fakeRun([on()], 0, false);
    render(
      <ChangesSheet run={run} open onClose={onClose} onLab={() => undefined} />,
    );
    expect(screen.queryByTestId("pair-compare")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// ---- The Plain view ----

const plainView = () => setView("plain", { remember: false });
// What the copy says about a kind of lesson and a world: the tests below are about how the block
// uses these words, not about the words, which other files own.
const said = (failureClass: string) => {
  const found = lessonWords(failureClass, "plain");
  if (!found) throw new Error(`no words for ${failureClass}`);
  return found;
};
const worldTitle = (domain: string) => wordsFor("plain").world(domain).title;
const provedMeta = (domain: string, runs: number) =>
  `From the situation “${worldTitle(domain)}”. The Referee proved this problem in ${runs} earlier ${runs === 1 ? "run" : "runs"}.`;
const wide = (matches: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matches && /min-width:\s*1100px/.test(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

const recalledOf = (base: RunRecord): Experience[] =>
  base.events.find((event) => event.kind === "recalled")?.data
    .lessons as Experience[];
const withFixes = (
  base: RunRecord,
  fixes: Record<string, string[]>,
): RunRecord => ({
  ...base,
  events: base.events.map((event) =>
    event.kind === "recalled"
      ? { ...event, data: { ...event.data, fixes } }
      : event,
  ),
});
const withLessons = (
  base: RunRecord,
  lessons: Experience[],
  fixes: Record<string, string[]> = {},
): RunRecord => ({
  ...base,
  events: base.events.map((event) =>
    event.kind === "recalled"
      ? { ...event, data: { ...event.data, lessons, fixes } }
      : event,
  ),
});
// The number of recalled lessons whose fix shares a protection with the plan, counted straight
// from the data the test built, not from the code under test.
const matchedByData = (
  lessons: Experience[],
  fixes: Record<string, string[]>,
  plan: string[],
): number =>
  new Set(
    lessons
      .filter((lesson) =>
        (fixes[lesson.id] ?? []).some((id) => plan.includes(id)),
      )
      .map((lesson) => lesson.id),
  ).size;
const plan = () => on().finalPlan?.countermeasures ?? [];

// The lessons of the curated notebook as the live site holds them: 18 of them, in 7 groups of
// the same sentence from the same world, each proved by a different earlier run.
const NOTEBOOK: [string, string, string, string, number][] = [
  [
    "ticketing",
    "async-payment-after-reservation-expiry",
    "Asynchronous payment completion must be coordinated with the lifecycle of the reserved resource.",
    "TK-PAY-AFTER-EXPIRY",
    3,
  ],
  [
    "ticketing",
    "concurrent-allocation",
    "Resource ownership must be updated atomically under concurrency.",
    "TK-DUP-ALLOCATION",
    3,
  ],
  [
    "ecommerce",
    "async-payment-after-reservation-expiry",
    "Asynchronous payment completion must be coordinated with the lifecycle of the reserved resource.",
    "EC-RESERVATION-EXPIRY",
    3,
  ],
  [
    "ecommerce",
    "capacity-overload",
    "Bound demand admission to sustainable processing capacity.",
    "EC-LOAD-TIMEOUT",
    3,
  ],
  [
    "ticketing",
    "payment-without-resource",
    "A payment without its promised resource needs automatic compensation.",
    "TK-PAID-NO-SEAT",
    2,
  ],
  [
    "ticketing",
    "duplicate-event",
    "Repeated deliveries must not repeat business effects or resource allocations.",
    "TK-REPEATED-CALLBACK",
    2,
  ],
  [
    "ecommerce",
    "duplicate-event",
    "Repeated deliveries must not repeat business effects or resource allocations.",
    "EC-DUPLICATE-CALLBACK",
    2,
  ],
];
const notebook = (): Experience[] =>
  NOTEBOOK.flatMap(([domain, failure_class, lesson, test_id, count], group) =>
    Array.from({ length: count }, (_, index) => ({
      id: `doc-${group}-${index}`,
      domain,
      failure_class,
      lesson,
      text: lesson,
      run_id: `run-${group}-${index}`,
      test_id,
    })),
  );

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

// Everything a person can read or hear in a piece of the page: its text and its names, leaving out
// what is marked as technical or as an AI's own words.
function visibleText(root: Element): string[] {
  const skip = "[data-technical], [data-ai-notes], script, style";
  const found: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest(skip)) continue;
    const text = node.textContent?.replace(/\s+/g, " ").trim();
    if (text) found.push(text);
  }
  for (const element of root.querySelectorAll(
    "[title], [aria-label], [alt], [placeholder]",
  )) {
    if (element.closest(skip)) continue;
    for (const name of ["title", "aria-label", "alt", "placeholder"]) {
      const value = element.getAttribute(name);
      if (value) found.push(value);
    }
  }
  return found;
}
const bannedIn = (strings: string[]) =>
  strings.flatMap((text) =>
    BANNED.filter(({ re }) => re.test(text)).map(
      ({ term }) => `"${text.slice(0, 80)}" has ${term}`,
    ),
  );

describe("the Technical view of the Memory block", () => {
  it("keeps the matches in the Verifier's words, with the ids, and has no summary or expander", () => {
    expect(plan()).toContain("dedupe_events");
    const lessons = recalledOf(record());
    const block = viewOf(
      withFixes(record(), { [lessons[2].id]: ["dedupe_events"] }),
      true,
    );
    render(<MemoryBlock view={block} origin="live" />);
    const matches = Array.from(
      screen.getByTestId("memory-block").querySelectorAll(".lesson-match"),
    ).map((item) => [item.getAttribute("data-match"), item.textContent]);
    expect(matches).toEqual([
      ["none", "No test of this failure class ran in this run."],
      [
        "class",
        "The Verifier ran TK-PAY-AFTER-EXPIRY, a test of the same failure class.",
      ],
      [
        "plan",
        "Matches the plan: its fix and this run's plan both include dedupe_events.",
      ],
    ]);
    expect(
      screen.getAllByText("stored with a verified fix", { exact: false }),
    ).toHaveLength(4);
    expect(screen.queryByTestId("memory-summary")).toBeNull();
    expect(
      screen.getByTestId("memory-block").querySelector("details"),
    ).toBeNull();
  });

  it("says Memory was off in the builders' words", () => {
    render(<MemoryBlock view={off()} origin="live" />);
    expect(screen.getByTestId("memory-block")).toHaveTextContent(
      "Memory was off for this run: nothing recalled, nothing stored.",
    );
  });
});

describe("MemoryState, in Plain", () => {
  it("says what Memory found and saved in one sentence, and that a replay was recorded", () => {
    plainView();
    const { rerender } = render(<MemoryState view={on()} origin="live" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      /^Memory found 3 earlier lessons and saved 4 new ones\.$/,
    );
    rerender(<MemoryState view={on()} origin="recorded" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      /^Recorded: Memory found 3 earlier lessons and saved 4 new ones\.$/,
    );
    rerender(<MemoryState view={off()} origin="live" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      /^Memory was off, so nothing was looked up or saved\.$/,
    );
    expect(screen.getByTestId("memory-state")).toHaveAttribute(
      "data-memory",
      "off",
    );
  });

  it("changes its words when the view changes, with no reload", () => {
    render(<MemoryState view={on()} origin="live" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Memory ON, recalled 3, stored 4",
    );
    act(() => plainView());
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Memory found 3 earlier lessons and saved 4 new ones.",
    );
  });

  it("says the site only lets visitors read the notebook, when that is why nothing was saved", () => {
    plainView();
    const finished = viewOf(record(), true);
    const readOnly: RunView = {
      ...finished,
      retained: [],
      readOnly: true,
      readOnlyReason: null,
    };
    render(<MemoryState view={readOnly} origin="live" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Memory was on, but this site only lets visitors read the shared notebook, so nothing new was saved.",
    );
  });
});

describe("MemoryBlock, in Plain", () => {
  it("opens with one sentence that counts the lessons that matched this plan, and what matched", () => {
    plainView();
    const lessons = recalledOf(record());
    const fixes = { [lessons[2].id]: ["dedupe_events", "idempotency_keys"] };
    render(
      <MemoryBlock
        view={viewOf(withFixes(record(), fixes), true)}
        origin="live"
      />,
    );
    const block = screen.getByTestId("memory-block");
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      "Memory helped here: 1 earlier lesson matched this plan.",
    );
    expect(block).toHaveTextContent(
      "“Matched” means the lesson and this plan share a protection. It does not show that the lesson changed the result.",
    );
    // What matched comes first, then the lessons whose kind of situation was tried, then the rest.
    const items = Array.from(
      block.querySelectorAll(".memory-plain > div:first-child > ul > li"),
    );
    expect(
      items.map((item) => item.querySelector(".lesson-title")?.textContent),
    ).toEqual([
      said("duplicate-event").sentence,
      said("async-payment-after-reservation-expiry").sentence,
      said("capacity-overload").sentence,
    ]);
    const words = wordsFor("plain");
    expect(items[0].querySelector(".lesson-meta")).toHaveTextContent(
      provedMeta("ecommerce", 1),
    );
    expect(items[0].querySelector(".lesson-match")).toHaveAttribute(
      "data-match",
      "plan",
    );
    expect(items[0].querySelector(".lesson-match")).toHaveTextContent(
      `This run's plan includes the same protections:${words.counter("dedupe_events").name}${words.counter("idempotency_keys").name}`,
    );
    expect(items[1].querySelector(".lesson-match")).toHaveTextContent(
      `The Referee tried the same kind of situation:${words.test("TK-PAY-AFTER-EXPIRY").title}`,
    );
    expect(items[2].querySelector(".lesson-match")).toHaveTextContent(
      "No situation of this kind was tried in this run.",
    );
  });

  it("counts what matched from the data, for two different runs", () => {
    plainView();
    const lessons = recalledOf(record());
    const first = { [lessons[2].id]: ["dedupe_events"] };
    const second = {
      [lessons[0].id]: ["idempotency_keys"],
      [lessons[2].id]: ["dedupe_events"],
    };
    const { rerender } = render(
      <MemoryBlock
        view={viewOf(withFixes(record(), first), true)}
        origin="live"
      />,
    );
    expect(matchedByData(lessons, first, plan())).toBe(1);
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      "Memory helped here: 1 earlier lesson matched this plan.",
    );
    rerender(
      <MemoryBlock
        view={viewOf(withFixes(record(), second), true)}
        origin="live"
      />,
    );
    expect(matchedByData(lessons, second, plan())).toBe(2);
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      "Memory helped here: 2 earlier lessons matched this plan.",
    );
  });

  it("never says Memory helped when no lesson's fix shares a protection with the plan", () => {
    plainView();
    const lessons = recalledOf(record());
    // A fix with protections that the plan does not have is not a match. With no fix recorded at
    // all (an older record) it cannot be said that nothing matched either.
    const elsewhere = {
      [lessons[2].id]: ["not_in_this_plan", "neither_is_this"],
    };
    const cases: [Record<string, string[]>, string][] = [
      [
        {},
        "Memory had 3 earlier lessons, but this run's record does not say whether any of them match the plan.",
      ],
      [
        elsewhere,
        "Memory had 3 earlier lessons, but none of them matched this plan.",
      ],
    ];
    for (const [fixes, sentence] of cases) {
      const { unmount } = render(
        <MemoryBlock
          view={viewOf(withFixes(record(), fixes), true)}
          origin="live"
        />,
      );
      expect(matchedByData(lessons, fixes, plan())).toBe(0);
      expect(screen.getByTestId("memory-block")).not.toHaveTextContent(
        /Memory helped here/,
      );
      expect(screen.getByTestId("memory-summary")).toHaveTextContent(sentence);
      expect(
        screen.getByTestId("memory-block").querySelector(".memory-note"),
      ).toBeNull();
      unmount();
    }
  });

  it("says it as it is for one lesson, and while the run is still going", () => {
    plainView();
    const lessons = recalledOf(record());
    const elsewhere = { [lessons[0].id]: ["not_in_this_plan"] };
    const one = viewOf(
      withLessons(record(), lessons.slice(0, 1), elsewhere),
      true,
    );
    const { rerender } = render(<MemoryBlock view={one} origin="live" />);
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      "Memory had 1 earlier lesson, but it did not match this plan.",
    );
    rerender(
      <MemoryBlock
        view={viewOf(withLessons(record(), lessons.slice(0, 1)), true)}
        origin="live"
      />,
    );
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      "Memory had 1 earlier lesson, but this run's record does not say whether it matches the plan.",
    );
    const fixes = { [lessons[2].id]: ["dedupe_events"] };
    const running: RunView = {
      ...viewOf(withFixes(record(), fixes), true),
      phase: "running",
      retained: [],
    };
    rerender(<MemoryBlock view={running} origin="live" />);
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      "So far, 1 earlier lesson matches this plan.",
    );
    expect(screen.getByTestId("memory-block")).not.toHaveTextContent(
      /Memory helped here/,
    );
    expect(screen.getByTestId("memory-block")).toHaveTextContent(
      "Lessons the Referee proves are saved when the run ends.",
    );
  });

  it("opens the lessons by themselves on a wide screen and keeps them closed on a narrow one", () => {
    plainView();
    const queries: string[] = [];
    vi.stubGlobal("matchMedia", (query: string) => {
      queries.push(query);
      return {
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
    });
    const { unmount } = render(<MemoryBlock view={on()} origin="live" />);
    expect(queries).toContain("(min-width: 1100px)");
    const details = () =>
      screen
        .getByTestId("memory-block")
        .querySelector<HTMLDetailsElement>("details.memory-details")!;
    expect(details().open).toBe(true);
    expect(screen.getByText("Earlier lessons Memory found")).toBeVisible();
    unmount();

    wide(false);
    render(<MemoryBlock view={on()} origin="live" />);
    expect(details().open).toBe(false);
    expect(screen.getByText("Earlier lessons Memory found")).not.toBeVisible();
    // The sentence and the chip are there either way, and the lessons are one tap away.
    expect(screen.getByTestId("memory-summary")).toBeVisible();
    expect(screen.getByTestId("memory-state")).toBeVisible();
    expect(screen.getByText("See each lesson")).toBeVisible();
    act(() => {
      details().open = true;
    });
    expect(screen.getByText("Earlier lessons Memory found")).toBeVisible();
  });

  it("follows the screen when it is resized across the line", () => {
    plainView();
    let listener: () => void = () => undefined;
    let matches = false;
    vi.stubGlobal("matchMedia", (query: string) => ({
      get matches() {
        return matches;
      },
      media: query,
      addEventListener: (_: string, callback: () => void) => {
        listener = callback;
      },
      removeEventListener: () => undefined,
    }));
    render(<MemoryBlock view={on()} origin="live" />);
    const details = screen
      .getByTestId("memory-block")
      .querySelector<HTMLDetailsElement>("details.memory-details")!;
    expect(details.open).toBe(false);
    matches = true;
    act(() => listener());
    expect(details.open).toBe(true);
  });

  it("names each lesson from its situation, says how many earlier runs proved it, and counts the different ones", () => {
    plainView();
    const lessons = notebook();
    expect(lessons).toHaveLength(18);
    render(
      <MemoryBlock
        view={viewOf(withLessons(record(), lessons), true)}
        origin="live"
      />,
    );
    const block = screen.getByTestId("memory-block");
    expect(block).toHaveTextContent(
      "18 lessons found; the same few were saved more than once, so 7 different ones.",
    );
    const items = Array.from(
      block.querySelectorAll(".memory-plain > div:first-child > ul > li"),
    );
    expect(items).toHaveLength(7);
    // The lessons whose kind of situation was tried come first; the capacity one was not tried.
    expect(
      items.map((item) => item.querySelector(".lesson-meta")?.textContent),
    ).toEqual([
      provedMeta("ticketing", 3),
      provedMeta("ticketing", 3),
      provedMeta("ecommerce", 3),
      provedMeta("ticketing", 2),
      provedMeta("ticketing", 2),
      provedMeta("ecommerce", 2),
      provedMeta("ecommerce", 3),
    ]);
    expect(
      items.map((item) =>
        item.querySelector(".lesson-match")?.getAttribute("data-match"),
      ),
    ).toEqual(["class", "class", "class", "class", "class", "class", "none"]);
  });

  it("counts earlier runs, not stored copies: the same run twice is one run, and an unknown run is not counted", () => {
    plainView();
    const [first] = notebook();
    const sameRun = [
      first,
      { ...first, id: "again" },
      { ...first, id: "third", run_id: "another" },
    ];
    const { rerender } = render(
      <MemoryBlock
        view={viewOf(withLessons(record(), sameRun), true)}
        origin="live"
      />,
    );
    const meta = () =>
      screen
        .getByTestId("memory-block")
        .querySelector(".memory-plain .lesson-meta");
    expect(meta()).toHaveTextContent("proved this problem in 2 earlier runs.");
    const unknown = [first, { ...first, id: "no-run", run_id: "" }];
    rerender(
      <MemoryBlock
        view={viewOf(withLessons(record(), unknown), true)}
        origin="live"
      />,
    );
    expect(meta()).toHaveTextContent(
      `From the situation “${worldTitle("ticketing")}”.`,
    );
    expect(meta()).not.toHaveTextContent(/proved this problem/);
  });

  it("lists what was saved with its plain title, and whether a fix was checked", () => {
    plainView();
    const finished = viewOf(record(), true);
    const unfixed: RunView = {
      ...finished,
      finalRegression: finished.finalRegression.map((result) =>
        result.test_id === "TK-DUP-ALLOCATION"
          ? { ...result, passed: false }
          : result,
      ),
    };
    render(<MemoryBlock view={unfixed} origin="live" />);
    const block = screen.getByTestId("memory-block");
    expect(block).toHaveTextContent(
      "4 new lessons were saved when the run ended.",
    );
    const saved = Array.from(
      block.querySelectorAll(".memory-plain > div:last-child > ul > li"),
    ).map((item) => [
      item.querySelector(".lesson-title")?.textContent,
      item.querySelector(".lesson-meta")?.textContent,
    ]);
    expect(saved).toEqual([
      [
        `Saved: ${said("async-payment-after-reservation-expiry").title}`,
        "Saved with a fix that was checked.",
      ],
      [`Saved: ${said("concurrent-allocation").title}`, "Saved without a fix."],
      [
        `Saved: ${said("duplicate-event").title}`,
        "Saved with a fix that was checked.",
      ],
      [
        `Saved: ${said("payment-without-resource").title}`,
        "Saved with a fix that was checked.",
      ],
    ]);
  });

  it("says Memory was off, and shows no lessons", () => {
    plainView();
    render(<MemoryBlock view={off()} origin="live" />);
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      /^Memory was off, so nothing was looked up or saved\.$/,
    );
    expect(
      screen.getByTestId("memory-block").querySelector("details"),
    ).toBeNull();
  });

  it("says nothing was found and why, and shows what was saved", () => {
    plainView();
    render(
      <MemoryBlock
        view={viewOf(baselineRecord("ecommerce"), true)}
        origin="recorded"
      />,
    );
    expect(screen.getByTestId("memory-summary")).toHaveTextContent(
      "Memory found no earlier lessons: its notebook had nothing for this situation.",
    );
    const block = screen.getByTestId("memory-block");
    expect(block).toHaveTextContent(
      "3 new lessons were saved when the run ended.",
    );
    expect(
      within(block).queryByText("Earlier lessons Memory found"),
    ).toBeNull();
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Recorded: Memory found no earlier lessons and saved 3 new ones.",
    );
  });

  it("says why nothing new was saved, in each case the record shows", () => {
    plainView();
    const base = viewOf(record(), true);
    const nothing: RunView = { ...base, retained: [] };
    const cases: [string, RunView][] = [
      [
        "this site does not save lessons for visitors without a notebook of their own",
        { ...nothing, readOnly: true, readOnlyReason: null },
      ],
      [
        "you changed the numbers, and Memory only saves a lesson the Referee can prove with the standard numbers",
        { ...nothing, readOnly: true, readOnlyReason: "assumptions" },
      ],
      [
        "Memory's notebook did not answer, and the run recorded the problem",
        { ...nothing, errors: ["memory retain: the notebook did not answer"] },
      ],
    ];
    for (const [why, view] of cases) {
      const { unmount } = render(<MemoryBlock view={view} origin="live" />);
      expect(screen.getByTestId("memory-block")).toHaveTextContent(
        `Nothing new was saved: ${why}.`,
      );
      unmount();
    }
  });

  it("keeps the ids and what an AI wrote inside the technical details, labelled", () => {
    plainView();
    const lessons = recalledOf(record());
    const fixes = { [lessons[2].id]: ["dedupe_events"] };
    render(
      <MemoryBlock
        view={viewOf(withFixes(record(), fixes), true)}
        origin="live"
      />,
    );
    const block = screen.getByTestId("memory-block");
    const technical = block.querySelector<HTMLElement>(
      "details[data-technical='true']",
    )!;
    expect(technical).toHaveTextContent("Technical details");
    expect(technical).toHaveTextContent(
      "An AI wrote this. The lesson sentences below are its guesses, and they were not tested.",
    );
    expect(technical.querySelector("[data-ai-notes='true']")).not.toBeNull();
    for (const text of [
      "Bound demand admission to sustainable processing capacity.",
      "Matches the plan: its fix and this run's plan both include",
      "dedupe_events",
      "TK-PAY-AFTER-EXPIRY",
      "TK-PAID-NO-SEAT",
      "Recalled before round 1",
      "stored with a verified fix",
    ])
      expect(technical).toHaveTextContent(text);
    // None of it is on the page for someone who does not open the details.
    const shown = visibleText(block).join(" | ");
    expect(shown).not.toMatch(/Bound demand admission/);
    expect(shown).not.toMatch(
      /dedupe_events|TK-PAY-AFTER-EXPIRY|Recalled before/,
    );
  });

  it("shows a lesson of a kind it has no words for as an AI's own words, labelled", () => {
    plainView();
    const [first] = recalledOf(record());
    const strange: Experience = {
      ...first,
      id: "strange",
      failure_class: "a-brand-new-kind",
      lesson: "Never trust the clock of another machine.",
    };
    render(
      <MemoryBlock
        view={viewOf(withLessons(record(), [strange]), true)}
        origin="live"
      />,
    );
    const block = screen.getByTestId("memory-block");
    expect(block).toHaveTextContent(
      "A lesson Memory kept from an earlier run.",
    );
    const note = block.querySelector<HTMLElement>(
      ".memory-plain [data-ai-notes='true']",
    )!;
    expect(note).toHaveTextContent(
      "An AI wrote this: “Never trust the clock of another machine.” It is a guess, and it was not tested.",
    );
    expect(visibleText(block).join(" | ")).not.toMatch(/Never trust the clock/);
  });
});

describe("the Memory block while its code loads", () => {
  it("holds its place with a skeleton, says so to a screen reader, and then shows the block", async () => {
    plainView();
    const session = {
      origin: "recorded",
      active: 0,
      pair: false,
      chapters: [],
    };
    const run = { view: on(), views: [on()], session } as unknown as RunSession;
    render(<MemoryBlockLazy run={run} />);
    const skeleton = screen.getByTestId("memory-skeleton");
    expect(skeleton).toHaveAttribute("aria-busy", "true");
    expect(within(skeleton).getByRole("status")).toHaveTextContent(
      "Getting what Memory did in this run.",
    );
    expect(await screen.findByTestId("memory-block")).toBeInTheDocument();
    expect(screen.queryByTestId("memory-skeleton")).toBeNull();
  });
});

describe("PairCompare, in Plain", () => {
  const trimmed = (view: RunView): RunView => ({
    ...view,
    finalPlan: view.finalPlan && {
      ...view.finalPlan,
      countermeasures: view.finalPlan.countermeasures.slice(1),
    },
  });
  const rowOf = (label: string) =>
    within(
      within(screen.getByRole("table"))
        .getByRole("rowheader", { name: label })
        .closest("tr")!,
    )
      .getAllByRole("cell")
      .map((cell) => cell.textContent);

  it("answers in one sentence that says it is one comparison, and puts a plain label by every number", () => {
    plainView();
    const onLab = vi.fn();
    render(<PairCompare off={off()} on={on()} onLab={onLab} />);
    expect(
      screen.getByRole("heading", { name: "With and without Memory" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("One comparison, not a full test"),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "In this one comparison, there was no difference: the same situations broke, as many ended without breaking the plan, and the rounds and plan matched.",
    );
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Without Memory", "With Memory"]);
    expect(rowOf("Situations that broke the plan")).toEqual(["4", "4"]);
    expect(rowOf("Situations that did not break the plan at the end")).toEqual([
      "5 of 5",
      "5 of 5",
    ]);
    expect(rowOf("Rounds played")).toEqual(["3", "3"]);
    expect(rowOf("AI requests used")).toEqual([
      "none (fixed script)",
      "none (fixed script)",
    ]);
    expect(rowOf("Earlier lessons found")).toEqual(["0", "3"]);
    expect(rowOf("New lessons saved")).toEqual(["0", "4"]);
    expect(rowOf("Protections only in this plan")).toEqual(["none", "none"]);
    fireEvent.click(
      screen.getByRole("button", {
        name: "See how we tested this more carefully",
      }),
    );
    expect(onLab).toHaveBeenCalledTimes(1);
  });

  it("says what is different from the numbers alone, and names the protections only one plan has", () => {
    plainView();
    const worse: RunView = {
      ...on(),
      finalRegression: on().finalRegression.map((result, index) =>
        index === 0 ? { ...result, passed: false } : result,
      ),
    };
    const { rerender } = render(
      <PairCompare off={off()} on={worse} onLab={() => undefined} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "In this one comparison, Memory did worse: 1 situation still broke, against 0 without it.",
    );
    const failing = (view: RunView, count: number): RunView => ({
      ...view,
      finalRegression: view.finalRegression.map((result, index) =>
        index < count ? { ...result, passed: false } : result,
      ),
    });
    rerender(
      <PairCompare off={failing(off(), 2)} on={on()} onLab={() => undefined} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "In this one comparison, fewer situations still broke with Memory: 0 against 2 without it.",
    );
    rerender(
      <PairCompare off={trimmed(off())} on={on()} onLab={() => undefined} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "In this one comparison, no situation broke the plan at the end of either run.",
    );
    const first = on().finalPlan?.countermeasures[0] ?? "";
    expect(rowOf("Protections only in this plan")).toEqual([
      "none",
      wordsFor("plain").counter(first).name,
    ]);
  });

  it("makes no better or worse claim about runs that tried different situations", () => {
    plainView();
    const other: RunView = {
      ...on(),
      rounds: on().rounds.map((round, index) =>
        index === 0
          ? {
              ...round,
              tests: round.tests.map((row) => ({ ...row, testId: "OTHER" })),
            }
          : round,
      ),
    };
    render(<PairCompare off={off()} on={other} onLab={() => undefined} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "In this one comparison, 5 of 5 situations did not break the plan with Memory, and 5 of 5 did not without it.",
    );
    expect(screen.getByRole("status")).not.toHaveTextContent(/worse|fewer/);
    expect(
      screen.getByText(
        "The two runs did not try the same situations, so they cannot be compared fairly.",
      ),
    ).toBeInTheDocument();
  });

  it("waits for the run that is still going, and says where each one is", () => {
    plainView();
    const { rerender } = render(
      <PairCompare
        off={off()}
        on={{ ...on(), phase: "running" }}
        onLab={() => undefined}
      />,
    );
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Both runs have to finish before they can be compared.",
    );
    expect(
      screen.getByText("Without Memory: finished. With Memory: running."),
    ).toBeInTheDocument();
    rerender(
      <PairCompare
        off={off()}
        on={{ ...on(), phase: "failed" }}
        onLab={() => undefined}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "The run with Memory failed, so there is nothing to compare.",
    );
    rerender(
      <PairCompare
        off={{ ...off(), phase: "interrupted" }}
        on={on()}
        onLab={() => undefined}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "The run without Memory stopped early. Carry it on to compare the two.",
    );
  });

  it("explains in a few sentences how the numbers are worked out, in Plain only", () => {
    plainView();
    render(<PairCompare off={off()} on={on()} onLab={() => undefined} />);
    const how = screen
      .getByTestId("pair-compare")
      .querySelector<HTMLElement>("details.pair-how")!;
    expect(how).toHaveTextContent("How is this worked out?");
    expect(how).toHaveTextContent(
      "Two runs are only one example. They do not show that Memory always helps, or why the runs differ.",
    );
    act(() => setView("technical", { remember: false }));
    expect(
      screen.getByTestId("pair-compare").querySelector("details"),
    ).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/^No difference: /);
  });
});

describe("PairTabs, in Plain", () => {
  it("names the two runs for what they are", () => {
    plainView();
    const { run, select } = fakeRun([off(), on()], 1, true);
    render(<PairTabs run={run} />);
    const group = screen.getByRole("group", {
      name: "Choose a run to look at",
    });
    const [first, second] = within(group).getAllByRole("button");
    expect(first).toHaveTextContent("Without Memory");
    expect(second).toHaveTextContent("With Memory");
    expect(second).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(first);
    expect(select).toHaveBeenCalledWith(0);
  });
});

describe("the What changed sheet, in Plain", () => {
  it("shows the comparison and what Memory did in everyday words", () => {
    plainView();
    const { run } = fakeRun([off(), on()], 1, true);
    render(
      <ChangesSheet
        run={run}
        open
        onClose={() => undefined}
        onLab={() => undefined}
      />,
    );
    const sheet = screen.getByRole("dialog");
    expect(
      within(sheet).getByRole("heading", { name: "With and without Memory" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByTestId("memory-summary")).toHaveTextContent(
      /^Memory had 3 earlier lessons, but this run's record does not say whether any of them match the plan\.$/,
    );
    expect(within(sheet).getAllByTestId("memory-state")[0]).toHaveTextContent(
      "Memory found 3 earlier lessons and saved 4 new ones.",
    );
  });
});

describe("what a stranger can read of Memory, in Plain", () => {
  const lessons = () => recalledOf(record());
  const states = (): RunView[] => {
    const fixes = { [lessons()[2].id]: ["dedupe_events", "idempotency_keys"] };
    const matched = viewOf(withFixes(record(), fixes), true);
    const finished = viewOf(record(), true);
    return [
      matched,
      finished,
      off(),
      viewOf(baselineRecord("ecommerce"), true),
      viewOf(withLessons(record(), notebook()), true),
      viewOf(withLessons(record(), lessons().slice(0, 1)), true),
      { ...matched, phase: "running", retained: [] },
      { ...finished, retained: [], readOnly: true, readOnlyReason: null },
      {
        ...finished,
        retained: [],
        readOnly: true,
        readOnlyReason: "assumptions",
      },
      {
        ...finished,
        retained: [],
        errors: ["memory retain: the notebook did not answer"],
      },
      {
        ...finished,
        retained: [],
        finalRegression: finished.finalRegression.map((result) => ({
          ...result,
          passed: false,
        })),
      },
      viewOf(
        withLessons(record(), [
          { ...lessons()[0], id: "x", failure_class: "a-brand-new-kind" },
        ]),
        true,
      ),
    ];
  };

  it("uses none of the builders' language, outside the technical details and an AI's words", () => {
    plainView();
    const seen: string[] = [];
    for (const view of states())
      for (const origin of ["live", "recorded"] as const) {
        const { container, unmount } = render(
          <>
            <MemoryState view={view} origin={origin} />
            <MemoryBlock view={view} origin={origin} />
          </>,
        );
        seen.push(...visibleText(container));
        unmount();
      }
    const failing = (view: RunView, count: number): RunView => ({
      ...view,
      finalRegression: view.finalRegression.map((result, index) =>
        index < count ? { ...result, passed: false } : result,
      ),
    });
    const trimmed = (view: RunView): RunView => ({
      ...view,
      finalPlan: view.finalPlan && {
        ...view.finalPlan,
        countermeasures: view.finalPlan.countermeasures.slice(1),
      },
    });
    const pairs: [RunView | null, RunView | null][] = [
      [off(), on()],
      [failing(off(), 2), on()],
      [off(), failing(on(), 1)],
      [trimmed(off()), on()],
      [off(), { ...on(), phase: "running" }],
      [off(), { ...on(), phase: "failed" }],
      [{ ...off(), phase: "interrupted" }, on()],
      [off(), null],
    ];
    for (const [first, second] of pairs) {
      const { container, unmount } = render(
        <PairCompare off={first} on={second} onLab={() => undefined} />,
      );
      seen.push(...visibleText(container));
      unmount();
    }
    const { run } = fakeRun([off(), on()], 0, true);
    const tabs = render(<PairTabs run={run} />);
    seen.push(...visibleText(tabs.container));
    tabs.unmount();

    // The check must be able to see: it reads a lot of text, and this text is among it.
    expect(seen.length).toBeGreaterThan(150);
    for (const sentence of [
      "Memory helped here: 1 earlier lesson matched this plan.",
      "Memory was off, so nothing was looked up or saved.",
      said("duplicate-event").sentence,
      "In this one comparison, there was no difference: the same situations broke, as many ended without breaking the plan, and the rounds and plan matched.",
      "See how we tested this more carefully",
    ])
      expect(seen).toContain(sentence);
    expect(bannedIn(seen)).toEqual([]);
  });

  it("is caught when it fails: the same block in Technical shows ids and the builders' names", () => {
    const [matched] = states();
    const { container } = render(<MemoryBlock view={matched} origin="live" />);
    expect(bannedIn(visibleText(container)).length).toBeGreaterThan(5);
  });
});
