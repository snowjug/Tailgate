import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../scripts/plain-language.mjs";
import { LESSON_COPY } from "../copy/vault";
import { setView } from "../copy/view";
import { formatWhen } from "../lib/format";
import { deriveRun } from "../lib/runView";
import { recordedStory as realStory } from "../replay";
import { recordedRun, recordedStory } from "../testing/legacy";
import {
  bankLesson,
  observation,
  reuseRun,
  snapshot,
  withMemoryOps,
} from "../testing/memory";
import type { BankSnapshot, MemoryMode } from "../types";
import { Vault } from "./Vault";

vi.mock("../motion/vault", () => ({
  revealScene: vi.fn(() => () => undefined),
  startPulses: vi.fn(() => () => undefined),
  countTo: vi.fn(() => () => undefined),
  growBars: vi.fn(() => () => undefined),
}));

const story = recordedStory().map((record) =>
  deriveRun(record, record.events.length),
);
const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);
const RAW = "Bound demand admission to sustainable processing capacity.";
const PLAIN_LESSON = LESSON_COPY["capacity-overload"].lesson;

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  setView("plain", { remember: false });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderVault(props: Partial<Parameters<typeof Vault>[0]> = {}) {
  const handlers = {
    onRecorded: vi.fn(),
    onStudio: vi.fn(),
    onOpenStep: vi.fn(),
  };
  const view = render(
    <Vault
      replay={false}
      online
      view={null}
      views={story}
      {...handlers}
      {...props}
    />,
  );
  return { ...view, ...handlers };
}

interface Answer {
  status?: number;
  body: unknown;
}

// What the server answers, by the address asked: the shared bank, or `?scope=own`.
function serve(answers: { curated?: Answer; own?: Answer }) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      asked.push(url);
      const answer = url.includes("scope=own") ? answers.own : answers.curated;
      const status = answer?.status ?? 200;
      return Promise.resolve({
        ok: status < 400,
        status,
        json: async () => answer?.body ?? {},
      });
    }),
  );
  return asked;
}

// Text a person reads or hears: every text node and name outside the technical details and the AI's
// notes, which are allowed to speak in code (the same rule as the browser audit).
function spoken(): string[] {
  const found: string[] = [];
  const exempt = (element: Element | null) =>
    Boolean(element?.closest("[data-technical], [data-ai-notes]"));
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (parent && !exempt(parent) && !parent.closest("script, style"))
      found.push(walker.currentNode.textContent ?? "");
  }
  for (const name of ["title", "aria-label", "placeholder", "alt"])
    for (const element of document.querySelectorAll(`[${name}]`))
      if (!exempt(element)) found.push(element.getAttribute(name) ?? "");
  return found.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const inTechnical = (element: HTMLElement) =>
  Boolean(element.closest("[data-technical]"));

// A bank in which every place that could leak builders' language holds some.
function jargonBank(): BankSnapshot {
  const first = bankLesson({
    facts: [
      {
        id: "f1",
        type: "world",
        text: "Verified countermeasures include idempotency_keys.",
      },
    ],
    observation_ids: ["obs-1"],
  });
  const second = bankLesson({
    document_id: "TK-PAID-NO-SEAT-1",
    domain: "ticketing",
    failure_class: "payment-without-resource",
    test_id: "TK-PAID-NO-SEAT",
    lesson: "A payment without its promised resource needs compensation.",
    seed: 7,
    run_id: "c2161efb09884aa3871b02ef93b2c3c8",
  });
  const text =
    "The Verifier executed EC-LOAD-TIMEOUT with idempotency_keys on seed 42 in run c2161efb09884aa3871b02ef93b2c3c8.";
  return snapshot({
    lessons: [first, second],
    observations: [
      observation({
        text,
        source_document_ids: [first.document_id, second.document_id],
        tags: ["capacity-overload", "ecommerce", "verified"],
      }),
    ],
    reuse: {
      runs_examined: 2,
      by_document: {
        [first.document_id]: [
          reuseRun({
            tests: [
              {
                test_id: "TK-PAY-AFTER-EXPIRY",
                round: 1,
                failed: true,
                fixed: true,
              },
            ],
          }),
          reuseRun({ run_id: "second-run", tests: [] }),
        ],
        [second.document_id]: [],
      },
    },
  });
}

async function openBank(bank: BankSnapshot = jargonBank()) {
  serve({ curated: { body: bank } });
  const view = renderVault();
  await screen.findAllByTestId("lesson-node");
  return view;
}

describe("the Memory screen in plain words", () => {
  it("says what it is: a headline, and what Memory is in two sentences", async () => {
    await openBank();
    expect(
      screen.getByRole("heading", { name: "What the app has learned" }),
    ).toBeInTheDocument();
    const intro = document.querySelector(".v-intro")!.textContent!;
    expect(intro.match(/\./g)).toHaveLength(2);
    expect(intro).toMatch(/notebook/);
    expect(intro).toMatch(/Referee/);
    expect(screen.queryByText("The lesson outlives the scenario.")).toBeNull();
  });

  it("names the three totals in plain words and says what each means", async () => {
    await openBank();
    expect(screen.getByTestId("count-lessons")).toHaveTextContent(
      /^\s*2\s*Lessons$/,
    );
    expect(screen.getByTestId("count-observations")).toHaveTextContent(
      "Guesses an AI made",
    );
    expect(screen.getByTestId("count-reuses")).toHaveTextContent(
      "Times lessons were used",
    );
    const meaning = screen
      .getByText("What do these numbers mean?")
      .closest("details")!;
    expect(meaning).toHaveTextContent(/guesses\. Nobody tested them/);
    expect(meaning).toHaveTextContent(/does not prove the lesson made/);
  });

  it("shows each lesson as its one plain sentence and never the stored text", async () => {
    await openBank();
    const node = screen.getAllByTestId("lesson-node")[0];
    expect(node.getAttribute("aria-label")).toContain(PLAIN_LESSON);
    expect(node.getAttribute("aria-label")).not.toContain(RAW);
    expect(spoken().join("\n")).not.toContain(RAW);
    fireEvent.click(
      screen.getByRole("button", { name: "Show the lessons as a list" }),
    );
    const rows = within(screen.getByTestId("vault-list")).getAllByRole(
      "button",
      {
        name: new RegExp(PLAIN_LESSON),
      },
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(spoken().join("\n")).not.toContain(RAW);
  });

  it("says where a lesson came from and how often it was used, from the bank's own numbers", async () => {
    await openBank();
    fireEvent.click(screen.getAllByTestId("lesson-node")[0]);
    const drawer = screen.getByTestId("vault-drawer");
    expect(within(drawer).getByText("A lesson")).toBeInTheDocument();
    expect(within(drawer).getByText(PLAIN_LESSON)).toBeVisible();
    const facts = Object.fromEntries(
      [...drawer.querySelectorAll(".v-fact")]
        .filter((fact) => !inTechnical(fact as HTMLElement))
        .map((fact) => [
          fact.querySelector("dt")!.textContent,
          fact.querySelector("dd")!.textContent,
        ]),
    );
    expect(facts["Came from"]).toBe("A flash sale");
    expect(facts["Proven by"]).toBe("Too many people pay at once");
    expect(facts["Proven on"]).toBe(formatWhen("2026-12-17T05:35:08+00:00"));
    expect(facts["How often it was used"]).toBe("In 2 later runs");
    // One later run tried the same kind of problem again; the other only looked the lesson up.
    expect(drawer).toHaveTextContent("The plan broke, then was fixed.");
    expect(drawer).toHaveTextContent(
      "Looked up, but this kind of problem did not come up again.",
    );
  });

  it("says a lesson that no later run used was not used, and invents no number", async () => {
    await openBank();
    fireEvent.click(screen.getAllByTestId("lesson-node")[1]);
    const drawer = screen.getByTestId("vault-drawer");
    expect(drawer).toHaveTextContent("Not used yet");
    expect(drawer).toHaveTextContent("No later run has used this lesson yet.");
  });

  it("keeps ids, the seed and the stored sentence inside Technical details", async () => {
    await openBank();
    fireEvent.click(screen.getAllByTestId("lesson-node")[0]);
    const drawer = screen.getByTestId("vault-drawer");
    for (const text of [RAW, "EC-LOAD-TIMEOUT-f323261338", "42"]) {
      const found = within(drawer).getAllByText(text);
      expect(found.length).toBeGreaterThan(0);
      expect(found.every(inTechnical)).toBe(true);
    }
    const details = drawer.querySelector("[data-technical]")!;
    expect(details.querySelector("summary")).toHaveTextContent(
      "Technical details",
    );
  });

  it("shows none of the builders' language outside Technical details", async () => {
    await openBank();
    const every = () => spoken().join("\n");
    const check = () => {
      const text = every();
      const found = BANNED.filter(({ re }) => re.test(text)).map(
        ({ term }) => term,
      );
      expect(found).toEqual([]);
      for (const word of [
        "EC-LOAD-TIMEOUT",
        "TK-PAID-NO-SEAT",
        "idempotency_keys",
        "Hindsight",
        "bank",
        "observation",
        "c2161efb09884aa3871b02ef93b2c3c8",
        "f323261338",
      ])
        expect(text.toLowerCase(), word).not.toContain(word.toLowerCase());
    };
    check();
    for (const node of [
      ...screen.getAllByTestId("lesson-node"),
      document.querySelector<HTMLElement>(".v-chip")!,
      document.querySelector<HTMLElement>(".v-tile")!,
      document.querySelector<HTMLElement>(".v-observation")!,
      screen.getByRole("button", { name: "What am I looking at?" }),
      screen.getByRole("button", { name: "Memory's rule" }),
    ]) {
      fireEvent.click(node);
      check();
      fireEvent.keyDown(screen.getByTestId("vault-drawer"), { key: "Escape" });
    }
    fireEvent.click(
      screen.getByRole("button", { name: "Show the lessons as a list" }),
    );
    check();
  });

  it("draws a recording's lessons as plain sentences too, and says where each came from", () => {
    renderVault({ replay: true });
    const nodes = screen.getAllByTestId("lesson-node");
    expect(nodes).toHaveLength(3);
    const sentences = Object.values(LESSON_COPY).map((entry) => entry.lesson);
    for (const node of nodes)
      expect(
        sentences.some((sentence) =>
          node.getAttribute("aria-label")!.includes(sentence),
        ),
      ).toBe(true);
    const found = BANNED.filter(({ re }) => re.test(spoken().join("\n")));
    expect(found.map(({ term }) => term)).toEqual([]);
    fireEvent.click(nodes[1]);
    const drawer = screen.getByTestId("vault-drawer");
    expect(drawer).toHaveTextContent("Came from");
    expect(drawer).toHaveTextContent("A flash sale");
    // A recording keeps no date for a lesson, so the sheet says nothing about one.
    expect(drawer).not.toHaveTextContent("Proven on");
    expect(drawer).toHaveTextContent("In 1 later run");
  });

  it("can fail: the same bank in the Technical view does speak in builders' language", async () => {
    setView("technical", { remember: false });
    await openBank();
    const text = spoken().join("\n");
    expect(BANNED.some(({ re }) => re.test(text))).toBe(true);
    expect(text).toContain("EC-LOAD-TIMEOUT");
  });

  it("puts what an AI wrote only in blocks that say so", async () => {
    await openBank();
    const ai = "idempotency_keys on seed 42";
    const holders = () =>
      [...document.querySelectorAll("*")].filter(
        (element) =>
          element.children.length === 0 &&
          (element.textContent?.includes(ai) ||
            element.getAttribute("aria-label")?.includes(ai)),
      );
    // On the map a pattern is named, never read out.
    const pattern = document.querySelector<HTMLElement>(".v-observation")!;
    expect(pattern.getAttribute("aria-label")).toBe(
      "A guess an AI made. Press to read it.",
    );
    fireEvent.pointerEnter(pattern);
    const tip = document.querySelector(".v-tip")!;
    expect(tip.getAttribute("data-ai-notes")).toBe("true");
    expect(tip).toHaveTextContent("An AI wrote this. It is a guess");
    fireEvent.pointerLeave(pattern);
    // In the list and in the details it sits in a labelled block.
    fireEvent.click(
      screen.getByRole("button", { name: "Show the lessons as a list" }),
    );
    const block = document.querySelector("details[data-ai-notes]")!;
    expect(block).toHaveTextContent("AI's notes");
    expect(block).toHaveTextContent(
      "An AI wrote this. It is a guess, and it was not tested.",
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^The Verifier executed/ }),
    );
    const drawer = screen.getByTestId("vault-drawer");
    const notes = drawer.querySelector("[data-ai-notes]")!;
    expect(notes).toHaveTextContent("AI's notes");
    expect(notes).toHaveTextContent(ai);
    for (const element of holders())
      expect(
        element.closest("[data-ai-notes], [data-technical]"),
      ).not.toBeNull();
  });
});

describe("what the screen says when there is nothing to show", () => {
  const states = () => document.querySelector(".v-state") as HTMLElement;

  it("says what happened, that nothing was lost, and offers the one next step, when the server cannot be reached", () => {
    const { onRecorded } = renderVault({ online: false });
    expect(screen.getByText("The server cannot be reached")).toBeVisible();
    expect(states()).toHaveTextContent("Nothing was lost");
    fireEvent.click(
      screen.getByRole("button", { name: "Watch the recorded example" }),
    );
    expect(onRecorded).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Backend offline")).toBeNull();
  });

  it("does not claim a live notebook on the page that plays saved copies", () => {
    renderVault({ online: false, staticPage: true });
    expect(screen.getByText("No live notebook on this page")).toBeVisible();
    expect(states()).toHaveTextContent("Nothing was lost");
    expect(
      screen.getByRole("button", { name: "Watch the recorded example" }),
    ).toBeEnabled();
  });

  it("says Memory is not set up, that nothing was lost, and explains the set-up step only inside Technical details", async () => {
    serve({ curated: { body: { available: false, reason: "no key" } } });
    renderVault();
    expect(
      await screen.findByText("Memory is not set up on this server"),
    ).toBeVisible();
    expect(states()).toHaveTextContent("Nothing was lost");
    fireEvent.click(
      screen.getByRole("button", { name: "How to set Memory up" }),
    );
    const drawer = screen.getByTestId("vault-drawer");
    expect(drawer).toHaveTextContent(
      "Only the person who runs this server can add them.",
    );
    const env = within(drawer).getByText(".env.example");
    expect(inTechnical(env)).toBe(true);
    expect(spoken().join(" ")).not.toMatch(/HINDSIGHT_API_KEY/);
  });

  it("says Memory did not answer, that nothing was lost or made up, and tries again when asked", async () => {
    const asked = serve({
      curated: { status: 503, body: { detail: "x", code: "unavailable" } },
    });
    renderVault();
    expect(await screen.findByText("Memory did not answer")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nothing was lost, and nothing was made up.",
    );
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(screen.queryAllByTestId("lesson-node")).toHaveLength(0);
  });

  it("says nothing is saved yet and sends the visitor to a run with Memory on", async () => {
    serve({ curated: { body: snapshot({ lessons: [] }) } });
    const { onStudio } = renderVault();
    expect(
      await screen.findByText("Nothing saved yet: run with Memory on"),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Run with Memory on" }));
    expect(onStudio).toHaveBeenCalledTimes(1);
  });

  it("tells a notebook that does not exist yet apart, and explains why in plain words", async () => {
    serve({
      curated: { body: snapshot({ bank_exists: false, lessons: [] }) },
    });
    renderVault();
    await screen.findByText("Nothing saved yet: run with Memory on");
    fireEvent.click(screen.getByRole("button", { name: "Why is it empty?" }));
    expect(screen.getByTestId("vault-drawer")).toHaveTextContent(
      "The notebook is made by the first run that has Memory on.",
    );
  });

  it("holds the place of the totals and of the map while the notebook is being read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    const { container } = renderVault();
    expect(
      screen.getByRole("status", { name: "Loading what the app has learned" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".v-counters-ghost")).not.toBeNull();
    expect(
      screen.queryByText(
        "No run yet. Start one, and what Memory does in it shows here.",
      ),
    ).not.toBeNull();
  });

  it("says a saved story that has not got far has no lesson yet, with the way to play it", () => {
    const early = deriveRun(recordedStory()[0], 5);
    const { onRecorded } = renderVault({
      replay: true,
      views: [early, null],
    });
    expect(screen.getByText("No lessons yet")).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Play the saved story" }),
    );
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it("says a finished example kept no notebook to show, how many lessons it saved, and how to see them used", () => {
    const saved = story[0]?.retained.length ?? 0;
    expect(saved).toBeGreaterThan(0);
    const { onRecorded } = renderVault({ replay: true, views: [story[0]] });
    expect(
      screen.getByText("This example did not keep its notebook"),
    ).toBeVisible();
    // Three zeros would read as an empty notebook beside a Results page that said lessons were saved.
    expect(screen.queryByTestId("count-lessons")).toBeNull();
    expect(screen.queryByText("What do these numbers mean?")).toBeNull();
    expect(
      screen.getByText(
        new RegExp(
          `Memory saved ${saved} new ${saved === 1 ? "lesson" : "lessons"} as the run went`,
        ),
      ),
    ).toBeVisible();
    expect(screen.queryByText("No lessons yet")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Play the two-part story" }),
    );
    expect(onRecorded).toHaveBeenCalledTimes(1);
    expect(
      spoken().filter((text) => BANNED.some(({ re }) => re.test(text))),
    ).toEqual([]);
  });

  it("keeps the Technical words for the same finished example", () => {
    setView("technical", { remember: false });
    renderVault({ replay: true, views: [story[0]] });
    expect(screen.getByText("No lessons yet")).toBeVisible();
    expect(
      screen.queryByText("This example did not keep its notebook"),
    ).toBeNull();
  });
});

describe("what Memory did in the run on show", () => {
  const memoryOn = (source: "hindsight" | "scripted" = "hindsight") => {
    const record = withMemoryOps(recordedRun("ticketing"), source);
    return deriveRun(record, record.events.length);
  };

  async function waiting(props: Partial<Parameters<typeof Vault>[0]>) {
    serve({ curated: { body: snapshot({ lessons: [] }) } });
    const view = renderVault(props);
    await screen.findByText("Nothing saved yet: run with Memory on");
    return view;
  }

  it("says it in one sentence and keeps the calls in Technical details", async () => {
    await waiting({ view: memoryOn() });
    const line = document.querySelector(".v-ops-line")!;
    expect(line.textContent).toMatch(
      /^In this run, Memory found \d+ lessons? to use\. It saved \d+ new lessons?\.$/,
    );
    const strip = screen.getByTestId("ops-strip");
    expect(inTechnical(strip)).toBe(true);
    expect(strip.closest("details")).not.toBeNull();
    expect(screen.getAllByTestId("op-glyph").length).toBeGreaterThan(0);
  });

  it("opens a call from the technical details as a sheet that is technical as a whole", async () => {
    await waiting({ view: memoryOn() });
    fireEvent.click(screen.getAllByTestId("op-glyph")[3]);
    expect(screen.getByTestId("vault-drawer")).toHaveAttribute(
      "data-technical",
      "true",
    );
  });

  it("says a recording was recorded, and a fixed script is labelled as one", () => {
    renderVault({ view: memoryOn("scripted"), replay: true });
    expect(document.querySelector(".v-ops-line")!.textContent).toMatch(
      /^In this saved run, Memory/,
    );
    expect(screen.getAllByText("Fixed script").length).toBeGreaterThan(0);
  });

  it("says Memory was off, that an old record has no log, and that there is no run yet", async () => {
    const off = deriveRun(recordedRun("ticketing"), 99)!;
    const first = await waiting({
      view: { ...off, request: { ...off.request, memory: false } },
    });
    expect(
      screen.getByText(
        "Memory was off for this run, so nothing was looked up or saved.",
      ),
    ).toBeVisible();
    first.unmount();
    const second = await waiting({
      view: deriveRun(recordedRun("ticketing"), 99),
    });
    expect(
      screen.getByText(
        "This saved run is older. It did not keep a record of what Memory did.",
      ),
    ).toBeVisible();
    second.unmount();
    const third = await waiting({ view: null });
    expect(
      screen.getByText(
        "No run yet. Start one, and what Memory does in it shows here.",
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Watch an example" }));
    expect(third.onRecorded).toHaveBeenCalledTimes(1);
  });

  it("says nothing about a recording's calls being real unless it carries them", async () => {
    const real = realStory().map((record) =>
      deriveRun(record, record.events.length),
    );
    renderVault({ replay: true, view: real[1], views: real });
    fireEvent.click(
      screen.getByRole("button", { name: "What am I looking at?" }),
    );
    expect(screen.getByTestId("vault-drawer")).toHaveTextContent(
      "Its calls to Memory were real when it was recorded",
    );
  });
});

describe("Mine and Curated", () => {
  const visitor = (
    has: boolean,
    lessons = 0,
    mode: MemoryMode = "per-visitor",
  ) => ({
    mode,
    has_bank: has,
    lessons,
    idle_hours: 24,
  });
  const curated = (over: Partial<BankSnapshot> = {}) =>
    snapshot({ scope: "curated", visitor: visitor(true, 1), ...over });
  const own = (over: Partial<BankSnapshot> = {}) =>
    snapshot({
      scope: "own",
      bank: "tg-visit-abc",
      lessons: [
        bankLesson({
          document_id: "TK-DUP-ALLOCATION-1",
          domain: "ticketing",
          failure_class: "concurrent-allocation",
          test_id: "TK-DUP-ALLOCATION",
          lesson:
            "Resource ownership must be updated atomically under concurrency.",
        }),
      ],
      visitor: visitor(true, 1),
      ...over,
    });
  // The shared notebook is back on screen: its line, and its lesson (not the visitor's own).
  const showsCurated = () =>
    waitFor(() => {
      expect(screen.getByTestId("vault-scope")).toHaveTextContent(
        "Showing the shared notebook, which you can only read.",
      );
      expect(
        screen.getAllByTestId("lesson-node")[0].getAttribute("aria-label"),
      ).toContain(PLAIN_LESSON);
    });

  it("is offered only where the server says a visitor can have a notebook of their own", async () => {
    serve({ curated: { body: snapshot({ scope: "curated" }) } });
    const local = renderVault();
    await screen.findAllByTestId("lesson-node");
    expect(screen.queryByRole("button", { name: "Mine" })).toBeNull();
    local.unmount();
    serve({
      curated: {
        body: curated({ visitor: visitor(false, 0, "curated-readonly") }),
      },
    });
    const capped = renderVault();
    await screen.findAllByTestId("lesson-node");
    expect(screen.queryByRole("button", { name: "Mine" })).toBeNull();
    capped.unmount();
    serve({ curated: { body: curated() } });
    renderVault();
    await screen.findAllByTestId("lesson-node");
    expect(screen.getByRole("button", { name: "Mine" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "Shared" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("draws the visitor's own notebook in the same map and says whose it is", async () => {
    const asked = serve({ curated: { body: curated() }, own: { body: own() } });
    renderVault();
    await screen.findAllByTestId("lesson-node");
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    await waitFor(() =>
      expect(screen.getByTestId("vault-scope")).toHaveTextContent(
        "Showing your own notebook, which only you can read.",
      ),
    );
    expect(asked.at(-1)).toBe("/api/memory/bank?scope=own");
    expect(screen.getByTestId("vault-scope")).toHaveTextContent(
      "Your own notebook is deleted after 24 hours without use.",
    );
    const [node] = await screen.findAllByTestId("lesson-node");
    expect(node.getAttribute("aria-label")).toContain(
      LESSON_COPY["concurrent-allocation"].lesson,
    );
    expect(screen.getAllByTestId("lesson-node")).toHaveLength(1);
    // The shared notebook is asked for without a scope, as before.
    fireEvent.click(screen.getByRole("button", { name: "Shared" }));
    await showsCurated();
    expect(asked.at(-1)).toBe("/api/memory/bank");
  });

  it("never keeps the shared notebook's picture while the visitor's own is being read", async () => {
    let release: (() => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const answer = url.includes("scope=own") ? own() : curated();
        const respond = () => ({
          ok: true,
          status: 200,
          json: async () => answer,
        });
        return url.includes("scope=own")
          ? new Promise((done) => {
              release = () => done(respond());
            })
          : Promise.resolve(respond());
      }),
    );
    renderVault();
    await screen.findAllByTestId("lesson-node");
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    expect(screen.queryAllByTestId("lesson-node")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Mine" })).toBeInTheDocument();
    release?.();
    await waitFor(() =>
      expect(screen.getAllByTestId("lesson-node")).toHaveLength(1),
    );
  });

  it("says nothing is saved yet for a visitor who has no notebook, in both views", async () => {
    const empty = own({
      bank: "",
      bank_exists: false,
      lessons: [],
      visitor: visitor(false, 0),
    });
    serve({ curated: { body: curated() }, own: { body: empty } });
    const view = renderVault();
    await screen.findAllByTestId("lesson-node");
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    expect(
      await screen.findByText("Nothing saved yet: run with Memory on"),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Run with Memory on" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Shared" })).toBeInTheDocument();
    view.unmount();
    setView("technical", { remember: false });
    renderVault();
    await screen.findAllByTestId("lesson-node");
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    expect(
      await screen.findByText("Nothing stored in your bank yet"),
    ).toBeVisible();
  });

  it("is never shown the shared notebook as the visitor's own, and offers the way back", async () => {
    const asked = serve({
      curated: { body: curated() },
      // A server that does not know ?scope=own answers with the shared bank.
      own: { body: curated() },
    });
    renderVault();
    await screen.findAllByTestId("lesson-node");
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    expect(
      await screen.findByText("Your own notebook cannot be shown"),
    ).toBeVisible();
    expect(screen.queryAllByTestId("lesson-node")).toHaveLength(0);
    fireEvent.click(
      screen.getByRole("button", { name: "Show the shared notebook" }),
    );
    await showsCurated();
    expect(asked.at(-1)).toBe("/api/memory/bank");
  });

  it("treats a refusal of the own notebook the same way, and keeps the switch", async () => {
    serve({
      curated: { body: curated() },
      own: {
        status: 422,
        body: { detail: "scope=own is for a visitor", code: "invalid_request" },
      },
    });
    renderVault();
    await screen.findAllByTestId("lesson-node");
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    expect(
      await screen.findByText("Your own notebook cannot be shown"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Shared" })).toBeInTheDocument();
  });

  it("keeps the switch when the own notebook cannot be read, and goes back on request", async () => {
    serve({
      curated: { body: curated() },
      own: { status: 503, body: { detail: "x", code: "unavailable" } },
    });
    renderVault();
    await screen.findAllByTestId("lesson-node");
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    expect(await screen.findByText("Memory did not answer")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Shared" }));
    await showsCurated();
  });

  it("offers the same switch in the Technical view, with the words it has always used", async () => {
    setView("technical", { remember: false });
    serve({ curated: { body: curated() }, own: { body: own() } });
    renderVault();
    await screen.findAllByTestId("lesson-node");
    expect(screen.getByRole("group", { name: "Bank" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mine" }));
    await waitFor(() =>
      expect(screen.getByTestId("vault-scope")).toHaveTextContent(
        "Showing your own bank, which only you can read. Your own bank is deleted after 24 hours without use.",
      ),
    );
  });
});
