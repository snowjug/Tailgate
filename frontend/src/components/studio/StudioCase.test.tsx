import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../../scripts/plain-language.mjs";
import injections from "../../../../tests/fixtures/case_injections.json";
import { ApiError, api } from "../../api";
import { KEYWORD_LINES, PROBLEM_COPY } from "../../copy/cases";
import { MEMORY_WORDS } from "../../copy/home";
import { longestSentence } from "../../copy/readability";
import { setView } from "../../copy/view";
import { CASE_DEFAULTS } from "../../lib/cases";
import { describeError } from "../../lib/errors";
import { blocksOf, visibleStrings } from "../../testing/caseScan";
import { providersHealth } from "../../testing/health";
import type {
  AssumptionOffer,
  CaseAnalysis,
  Connection,
  Decision,
  Health,
  RealProvider,
} from "../../types";
import { CaseFlow } from "./CaseFlow";
import type { Agents } from "./CaseComposer";
import { Studio } from "./Studio";

const CASE =
  "A hospital bed reservation system where two nurses can assign the last free bed at the same moment.";

const live = (): Health => ({
  ...providersHealth({ gemini: 12 }),
  public_mode: true,
  limits: { retention_days: 14, real_run_requests: 10 } as Health["limits"],
  cases: { ...CASE_DEFAULTS },
});

function analysis(extra: Partial<CaseAnalysis> = {}): CaseAnalysis {
  return {
    id: "a".repeat(32),
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    provider: "gemini",
    source: "model",
    model: "gemini-3.5-flash-lite",
    note: "",
    requests: 1,
    restatement: "A hospital wants to assign beds without double booking.",
    questions: [
      {
        id: "q1",
        question: "How many nurses assign beds at once?",
        suggestions: ["Two", "A few", "Many", "Not sure"],
      },
      {
        id: "q2",
        question:
          "Can a transfer be cancelled while an admission is confirmed?",
        suggestions: ["Yes", "Rarely", "Not sure"],
      },
    ],
    classes: [
      {
        failure_class: "concurrent-allocation",
        reason: "Two nurses can take the same bed.",
        confidence: "high",
      },
      {
        failure_class: "capacity-overload",
        reason: "Admissions spike at night.",
        confidence: "low",
      },
    ],
    unknowns: ["How many beds there are."],
    cannot_test: ["Clinical safety."],
    plan: {
      world: "ticketing",
      world_reason: "Beds behave like seats.",
      fit: "partial",
      analyst_fit: "strong",
      fit_note:
        "The analyst called the fit strong, but 1 of 2 failure classes…",
      tests: [
        {
          id: "TK-DUP-ALLOCATION",
          failure_class: "concurrent-allocation",
          description:
            "Two customers concurrently attempt to book the same available seat.",
        },
      ],
      covers: ["concurrent-allocation"],
      untestable: ["capacity-overload"],
      closest_only: false,
    },
    ...extra,
  };
}

function renderStudio(
  health: Health | null = live(),
  connection: Connection = health ? "ready" : "static",
) {
  const handlers = {
    onLaunch: vi.fn(),
    onLaunchPair: vi.fn(),
    onRecorded: vi.fn(),
    onLiveStory: vi.fn(),
  };
  render(
    <Studio
      health={health}
      connection={connection}
      busy={false}
      onRetryConnection={() => undefined}
      liveUrl=""
      {...handlers}
    />,
  );
  return handlers;
}

const gate = () => screen.getByRole("radio", { name: /^Your own case/ });
const box = () => screen.getByLabelText(/Describe your system/);
const analyze = () =>
  screen.getByRole("button", { name: /Analyze my case|Reading/ });
// The flow of the case is its own chunk, so the text box arrives a moment after the gate is chosen.
const open = async () => {
  fireEvent.click(gate());
  await screen.findByLabelText(/Describe your system/);
};
const write = async (text = CASE) => {
  await open();
  fireEvent.change(box(), { target: { value: text } });
};
const read = async (reading = analysis()) => {
  const spy = vi.spyOn(api, "analyzeCase").mockResolvedValue(reading);
  renderStudio();
  await write();
  fireEvent.click(analyze());
  await screen.findByRole("region", {
    name: /A few questions|Your case, before/,
  });
  return spy;
};

afterEach(() => vi.restoreAllMocks());

describe("the gate of your own case", () => {
  it("is the sixth gate; choosing it swaps Launch for a text box and Analyze my case", async () => {
    renderStudio();
    expect(
      within(
        screen.getByRole("radiogroup", { name: "Choose a world" }),
      ).getAllByRole("radio"),
    ).toHaveLength(6);
    expect(screen.getByRole("button", { name: /^Launch/ })).toBeInTheDocument();
    await open();
    expect(gate()).toBeChecked();
    expect(screen.queryByRole("button", { name: /^Launch/ })).toBeNull();
    expect(analyze()).toBeDisabled();
    expect(box()).toHaveValue("");
  });

  it("asks for 40 to 4000 characters and says how far off the text is", async () => {
    renderStudio();
    await open();
    fireEvent.change(box(), { target: { value: "x".repeat(12) } });
    expect(
      screen.getByText(/28 more characters, at least 40/),
    ).toBeInTheDocument();
    expect(analyze()).toBeDisabled();
    fireEvent.change(box(), { target: { value: CASE } });
    expect(analyze()).toBeEnabled();
    fireEvent.change(box(), { target: { value: "y".repeat(4010) } });
    expect(
      screen.getByText(/10 characters too many, at most 4000/),
    ).toBeInTheDocument();
    expect(analyze()).toBeDisabled();
  });

  it("says where the case goes before anything is sent", async () => {
    renderStudio();
    await open();
    expect(
      screen.getByText(
        "The case is sent to Google Gemini and kept 14 days, and Hindsight stores only verified lessons, never the text.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Scripted" }));
    expect(
      screen.getByText(
        "The case stays on this server and is kept 14 days, and Hindsight stores only verified lessons, never the text.",
      ),
    ).toBeInTheDocument();
  });

  it("is disabled in the replay with one line saying why, and does not open", () => {
    renderStudio(null, "static");
    const closed = gate();
    expect(closed).toHaveAttribute("aria-disabled", "true");
    expect(closed).toHaveAccessibleDescription(
      /Needs the live site: the replay has no model to read it\./,
    );
    fireEvent.click(closed);
    expect(closed).not.toBeChecked();
    expect(screen.queryByLabelText(/Describe your system/)).toBeNull();
  });

  it("steps over the gate with the arrow keys when it cannot be chosen", () => {
    renderStudio({ ...live(), cases: undefined });
    fireEvent.keyDown(screen.getByRole("radio", { name: /^E-commerce/ }), {
      key: "ArrowLeft",
    });
    expect(screen.getByRole("radio", { name: /^Logistics/ })).toBeChecked();
  });

  it("is reached with the arrow keys when it can be chosen", () => {
    renderStudio();
    fireEvent.keyDown(screen.getByRole("radio", { name: /^E-commerce/ }), {
      key: "ArrowLeft",
    });
    expect(gate()).toBeChecked();
    expect(gate()).toHaveAttribute("tabindex", "0");
  });
});

describe("reading the case", () => {
  it("shows the page's states while it reads and when it cannot", async () => {
    let finish: (value: CaseAnalysis) => void = () => undefined;
    vi.spyOn(api, "analyzeCase").mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderStudio();
    await write();
    fireEvent.click(analyze());
    expect(screen.getByRole("button", { name: /Reading/ })).toBeDisabled();
    expect(screen.getByText("Reading your case…")).toBeInTheDocument();
    finish(analysis());
    expect(
      await screen.findByRole("region", { name: "A few questions" }),
    ).toBeInTheDocument();
  });

  it("explains a refusal in the page's own words and keeps the text", async () => {
    vi.spyOn(api, "analyzeCase").mockRejectedValue(
      new ApiError(429, "SERVER SENTENCE", "case_hourly_limit", 1_800),
    );
    renderStudio();
    await write();
    fireEvent.click(analyze());
    expect(
      await screen.findByText("That is this hour's limit for reading cases"),
    ).toBeInTheDocument();
    expect(screen.getByText(/opens in about 30 minutes/)).toBeInTheDocument();
    expect(screen.queryByText(/SERVER SENTENCE/)).toBeNull();
    expect(box()).toHaveValue(CASE);
    expect(analyze()).toBeEnabled();
  });

  it("sends the cleaned text and the provider the page chose", async () => {
    const spy = await read();
    expect(spy).toHaveBeenCalledWith(CASE, "gemini");
  });
});

describe("the questions", () => {
  it("are optional: chips, a line to write in, Not sure, and a way to skip them all", async () => {
    await read();
    const region = screen.getByRole("region", { name: "A few questions" });
    expect(
      within(region).getByText(/asked once, and every answer is optional/),
    ).toBeInTheDocument();
    expect(
      within(region).getByText(/Nothing is searched on the web/),
    ).toBeInTheDocument();
    const nurses = within(region).getByRole("group", {
      name: "How many nurses assign beds at once?",
    });
    expect(
      within(nurses)
        .getAllByRole("radio")
        .map((r) => r.parentElement?.textContent),
    ).toEqual(["Two", "A few", "Many", "Not sure"]);
    fireEvent.click(within(nurses).getByRole("radio", { name: "Two" }));
    expect(
      within(region).getByRole("button", { name: "Continue with 1 answer" }),
    ).toBeInTheDocument();
  });

  it("go on to the card with the answers, a typed answer winning over a chip", async () => {
    await read();
    const first = screen.getByRole("group", {
      name: "How many nurses assign beds at once?",
    });
    fireEvent.click(within(first).getByRole("radio", { name: "Two" }));
    fireEvent.change(
      screen.getByLabelText(/Your own answer to: How many nurses/),
      { target: { value: "Four at night" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Continue with 1 answer/ }),
    );
    expect(
      await screen.findByRole("region", { name: /Your case, before any run/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 answer will be added to the case.", { exact: false }),
    ).toBeInTheDocument();
  });

  it("can be skipped, and the card then says no answer will be added", async () => {
    await read();
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    expect(screen.getByText(/No answers will be added/)).toBeInTheDocument();
  });

  it("are not shown when the analyst had none", async () => {
    vi.spyOn(api, "analyzeCase").mockResolvedValue(analysis({ questions: [] }));
    renderStudio();
    await write();
    fireEvent.click(analyze());
    expect(
      await screen.findByRole("region", { name: /before any run/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "A few questions" }),
    ).toBeNull();
  });
});

describe("focus", () => {
  // The button that was pressed is unmounted with its screen, so focus is set by an effect.
  const focused = (find: () => HTMLElement) =>
    waitFor(() => expect(find()).toHaveFocus());

  it("goes to the heading of each new screen, and back to the text when it is edited", async () => {
    await read();
    await focused(() =>
      screen.getByRole("heading", { name: "A few questions" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    await focused(() =>
      screen.getByRole("heading", { name: "Your case, as we read it" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit my case" }));
    await focused(box);
  });

  it("does not move into the text when the gate is first chosen, so the arrows keep working", async () => {
    renderStudio();
    await open();
    expect(box()).not.toHaveFocus();
  });

  it("returns to the chosen world's gate when a world is picked instead", async () => {
    await read(analysis({ questions: [] }));
    fireEvent.click(
      screen.getByRole("button", { name: "Pick a world instead" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: /^E-commerce/ })).toHaveFocus(),
    );
  });
});

describe("the card before any run", () => {
  const toCard = async (reading = analysis()) => {
    await read(reading);
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
  };

  it("says what will be proved, what cannot be tested here, who read the case and what it costs", async () => {
    await toCard();
    const card = screen.getByRole("region", { name: /before any run/ });
    expect(within(card).getByText("PROVED")).toBeInTheDocument();
    expect(within(card).getByText("Ticket booking")).toBeInTheDocument();
    expect(within(card).getByText("partial")).toBeInTheDocument();
    expect(
      within(card).getByRole("list", { name: "Tests that will run" }),
    ).toHaveTextContent("TK-DUP-ALLOCATION");
    expect(
      within(card).getByText(/No test of Capacity overload in this world/),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("How many beds there are."),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        /Said in the model’s words; none of it was executed/,
      ),
    ).toBeInTheDocument();
    expect(within(card).getByText("Model-written")).toBeInTheDocument();
    expect(
      within(card).getByText(
        /Reading your case took 1 request\. The run takes up to about 10 more; Both costs double\./,
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("radiogroup", { name: "Memory" }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Start the run" }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Edit my case" }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Pick a world instead" }),
    ).toBeInTheDocument();
  });

  it("offers to run the closest simulator anyway when the fit is weak, and says what that means", async () => {
    await toCard(
      analysis({
        plan: {
          ...analysis().plan,
          fit: "weak",
          closest_only: true,
          tests: [],
          covers: [],
        },
      }),
    );
    expect(
      screen.getByRole("button", { name: "Run the closest simulator anyway" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start the run" })).toBeNull();
    expect(
      screen.getByText(
        /No simulator fits well\. The run attacks the closest world/,
      ),
    ).toBeInTheDocument();
  });

  it("labels the keyword table and the scripted agents as what they are", async () => {
    await toCard(
      analysis({
        source: "fallback",
        model: "keyword table",
        note: "The model could not be reached in time, so the keyword table answered.",
      }),
    );
    expect(screen.getByText("Keyword fallback")).toBeInTheDocument();
    expect(screen.getByText(/the keyword table answered/)).toBeInTheDocument();
    expect(screen.getByText(/Said from the keyword table/)).toBeInTheDocument();
  });

  it("starts the run from the analysis and the answers, Memory On by default", async () => {
    const { onLaunch } = renderStudio();
    vi.spyOn(api, "analyzeCase").mockResolvedValue(analysis());
    await write();
    fireEvent.click(analyze());
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(
      within(
        screen.getByRole("group", {
          name: "How many nurses assign beds at once?",
        }),
      ).getByRole("radio", { name: "Two" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Continue with 1 answer/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Start the run" }));
    const decision = onLaunch.mock.calls[0][0] as Decision;
    expect(decision.case).toEqual({
      analysis_id: "a".repeat(32),
      answers: [{ id: "q1", answer: "Two" }],
    });
    expect(decision).toMatchObject({
      domain: "ticketing",
      provider: "gemini",
      memory: true,
    });
  });

  it("starts a pair after one analysis when Both is chosen", async () => {
    const { onLaunch, onLaunchPair } = renderStudio();
    vi.spyOn(api, "analyzeCase").mockResolvedValue(analysis());
    await write();
    fireEvent.click(analyze());
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    fireEvent.click(screen.getByRole("radio", { name: /^Both/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start the run" }));
    expect(onLaunch).not.toHaveBeenCalled();
    expect((onLaunchPair.mock.calls[0][0] as Decision).case?.analysis_id).toBe(
      "a".repeat(32),
    );
  });

  it("goes back to the text with the text kept, or to a world instead", async () => {
    await toCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit my case" }));
    expect(box()).toHaveValue(CASE);
    expect(analyze()).toBeEnabled();
    fireEvent.click(analyze());
    await waitFor(() =>
      screen.getByRole("region", { name: "A few questions" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Pick a world instead" }),
    );
    expect(screen.getByRole("radio", { name: /^E-commerce/ })).toBeChecked();
    expect(screen.getByRole("button", { name: /^Launch/ })).toBeInTheDocument();
    await open();
    expect(box()).toHaveValue(CASE);
  });

  it("says a reading has expired instead of starting a run that will be refused", async () => {
    const { onLaunch } = renderStudio();
    vi.spyOn(api, "analyzeCase").mockResolvedValue(
      analysis({ expires_at: new Date(Date.now() - 1000).toISOString() }),
    );
    await write();
    fireEvent.click(analyze());
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Start the run" }));
    expect(onLaunch).not.toHaveBeenCalled();
    expect(
      await screen.findByText(
        "That reading of your case is no longer available",
      ),
    ).toBeInTheDocument();
    expect(box()).toHaveValue(CASE);
  });
});

// The numbers a visitor may state for the plan of `analysis()`: one that the server draws from its
// seed, one whole number.
const offers: AssumptionOffer[] = [
  {
    knob: "confirmation_ratio",
    label: "Confirmation time",
    meaning:
      "How long the payment takes to confirm, as a multiple of how long the hold lasts.",
    default: null,
    default_words: "3 to 4, drawn from the seed",
    minimum: 0.1,
    maximum: 10,
    integer: false,
    applies_to: ["TK-PAY-AFTER-EXPIRY"],
    suggested: null,
    reason: "",
  },
  {
    knob: "concurrency",
    label: "Concurrent actors",
    meaning: "How many act on the same resource at the same moment.",
    default: null,
    default_words: "2 to 4, drawn from the seed",
    minimum: 2,
    maximum: 100,
    integer: true,
    applies_to: ["TK-DUP-ALLOCATION"],
    suggested: null,
    reason: "",
  },
];

describe("the assumptions on the card", () => {
  // The card, reached the way a visitor reaches it, with the handlers the Home would pass.
  const toCard = async (reading: CaseAnalysis) => {
    const handlers = renderStudio();
    vi.spyOn(api, "analyzeCase").mockResolvedValue(reading);
    await write();
    fireEvent.click(analyze());
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    return handlers;
  };
  const assumptions = () =>
    screen.getByRole("region", { name: "Assumptions you can change" });
  const field = (label: string) =>
    within(assumptions()).getByRole("textbox", { name: label });
  const type = (label: string, value: string) =>
    fireEvent.change(field(label), { target: { value } });
  const start = () =>
    fireEvent.click(screen.getByRole("button", { name: "Start the run" }));

  it("offers each number with its default, its range and the tests it changes", async () => {
    await toCard(analysis({ assumptions: offers }));
    expect(field("Concurrent actors")).toHaveValue("");
    expect(field("Concurrent actors")).toHaveAttribute(
      "placeholder",
      "default",
    );
    expect(assumptions()).toHaveTextContent(
      "Default 2 to 4, drawn from the seed; range 2 to 100, whole numbers. Changes TK-DUP-ALLOCATION.",
    );
    expect(assumptions()).toHaveTextContent(
      "Default 3 to 4, drawn from the seed; range 0.1 to 10. Changes TK-PAY-AFTER-EXPIRY.",
    );
    expect(within(assumptions()).getAllByText("Default")).toHaveLength(2);
    expect(assumptions()).toHaveTextContent(
      "Leave a box empty to keep the simulator's own default.",
    );
    // An input to a run, never a result: it does not wear the Verifier's level tag.
    expect(within(assumptions()).queryByText("PROVED")).toBeNull();
  });

  it.each([
    ["a server that predates them", analysis()],
    ["an empty offer", analysis({ assumptions: [] })],
  ])(
    "is absent when there is no number to change (%s)",
    async (_name, reading) => {
      const { onLaunch } = await toCard(reading);
      expect(
        screen.queryByRole("region", { name: "Assumptions you can change" }),
      ).toBeNull();
      start();
      expect((onLaunch.mock.calls[0][0] as Decision).case).not.toHaveProperty(
        "assumptions",
      );
    },
  );

  it("starts the run with the numbers typed, and leaves an empty box at its default", async () => {
    const { onLaunch } = await toCard(analysis({ assumptions: offers }));
    type("Concurrent actors", "12");
    expect(within(assumptions()).getByText("Set by you")).toBeInTheDocument();
    start();
    const decision = onLaunch.mock.calls[0][0] as Decision;
    expect(decision.case).toEqual({
      analysis_id: "a".repeat(32),
      answers: [],
      assumptions: { concurrency: 12 },
    });
  });

  it("gives a pair the same numbers", async () => {
    const { onLaunch, onLaunchPair } = await toCard(
      analysis({ assumptions: offers }),
    );
    type("Confirmation time", "1.5");
    fireEvent.click(screen.getByRole("radio", { name: /^Both/ }));
    start();
    expect(onLaunch).not.toHaveBeenCalled();
    expect(
      (onLaunchPair.mock.calls[0][0] as Decision).case?.assumptions,
    ).toEqual({ confirmation_ratio: 1.5 });
  });

  it("starts from the analyst's proposal, says whose it is and why, and a different number is the visitor's", async () => {
    const proposed = offers.map((offer) =>
      offer.knob === "confirmation_ratio"
        ? {
            ...offer,
            suggested: 1.5,
            reason: "The case says the hold lasts 15 minutes and 20 minutes.",
          }
        : offer,
    );
    const { onLaunch } = await toCard(analysis({ assumptions: proposed }));
    expect(field("Confirmation time")).toHaveValue("1.5");
    expect(
      within(assumptions()).getByText("Suggested from your case"),
    ).toBeInTheDocument();
    expect(assumptions()).toHaveTextContent(
      "The analyst proposed 1.5, in its own words: The case says the hold lasts 15 minutes and 20 minutes.",
    );
    type("Confirmation time", "2");
    expect(within(assumptions()).getByText("Set by you")).toBeInTheDocument();
    expect(
      within(assumptions()).queryByText("Suggested from your case"),
    ).toBeNull();
    type("Confirmation time", "1.5");
    start();
    expect((onLaunch.mock.calls[0][0] as Decision).case?.assumptions).toEqual({
      confirmation_ratio: 1.5,
    });
  });

  it("explains a number that cannot be run under its box, does not start, and takes the focus to the box", async () => {
    const { onLaunch } = await toCard(analysis({ assumptions: offers }));
    type("Concurrent actors", "500");
    expect(field("Concurrent actors")).toHaveAttribute("aria-invalid", "true");
    expect(assumptions()).toHaveTextContent("Concurrent actors is 2 to 100.");
    expect(field("Concurrent actors")).toHaveAccessibleDescription(
      /Concurrent actors is 2 to 100\./,
    );
    start();
    expect(onLaunch).not.toHaveBeenCalled();
    expect(field("Concurrent actors")).toHaveFocus();
    type("Concurrent actors", "7.5");
    expect(assumptions()).toHaveTextContent(
      "Concurrent actors must be a whole number.",
    );
    type("Concurrent actors", "1,000");
    expect(assumptions()).toHaveTextContent(
      "Write a plain number, like 1000 or 1.5.",
    );
    type("Concurrent actors", "5");
    expect(field("Concurrent actors")).not.toHaveAttribute("aria-invalid");
    expect(assumptions()).not.toHaveTextContent(
      "Concurrent actors is 2 to 100.",
    );
    start();
    expect((onLaunch.mock.calls[0][0] as Decision).case?.assumptions).toEqual({
      concurrency: 5,
    });
  });

  it("renders what a model wrote as the reason as text and nothing else", async () => {
    const hostile = offers.map((offer) => ({
      ...offer,
      suggested: offer.integer ? 5 : 1.5,
      reason: "<img src=x onerror=alert(1)> and [a link](https://evil.test)",
    }));
    await toCard(analysis({ assumptions: hostile }));
    expect(assumptions().querySelector("img, a")).toBeNull();
    expect(assumptions()).toHaveTextContent("<img src=x onerror=alert(1)>");
  });
});

describe("what the visitor and a model wrote is only ever text", () => {
  it.each(injections.map((item) => [item.name, item.text]))(
    "%s",
    async (_name, text) => {
      const hostile = text.replaceAll("\u0000", "");
      await read(
        analysis({
          restatement: hostile,
          note: hostile,
          classes: [
            { failure_class: "race", reason: hostile, confidence: "low" },
          ],
          unknowns: [hostile],
          cannot_test: [hostile],
          questions: [],
        }),
      );
      const card = screen.getByRole("region", { name: /before any run/ });
      expect(card.querySelector("script, img, iframe, a, style")).toBeNull();
      expect(card.textContent).toContain(hostile.slice(0, 30));
      expect(card.innerHTML).not.toContain("<script");
    },
  );
});

// -- Plain ------------------------------------------------------------------------------------------------

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);
const bannedIn = (texts: string[]) =>
  texts.flatMap((text) =>
    BANNED.filter(({ re }) => re.test(text)).map(
      ({ term }) => `${term}: ${text}`,
    ),
  );

interface FlowOptions {
  health?: Health | null;
  agents?: Agents;
  real?: RealProvider | null;
  realDisabled?: boolean;
}

// The case flow as the Home renders it: the text and the choice of agents live above it.
function renderFlow(options: FlowOptions = {}) {
  const handlers = {
    onStart: vi.fn(),
    onPickWorld: vi.fn(),
    onAgents: vi.fn(),
  };
  function Harness() {
    const [text, setText] = useState("");
    const [agents, setAgents] = useState<Agents>(options.agents ?? "real");
    return (
      <CaseFlow
        health={options.health === undefined ? live() : options.health}
        text={text}
        onText={setText}
        agents={agents}
        onAgents={(value) => {
          handlers.onAgents(value);
          setAgents(value);
        }}
        real={options.real === undefined ? "gemini" : options.real}
        realModels={["gemini-3.5-flash-lite"]}
        realDisabled={options.realDisabled ?? false}
        realTitle="Gemini · gemini-3.5-flash-lite on the deterministic Verifier."
        busy={false}
        onStart={handlers.onStart}
        onPickWorld={handlers.onPickWorld}
      />
    );
  }
  render(<Harness />);
  return handlers;
}

const plainField = () =>
  screen.getByLabelText("Describe your situation and what worries you");
const readButton = () =>
  screen.getByRole("button", { name: /Read my case|Reading/ });
const plainCard = () =>
  screen.getByRole("region", { name: "Your case, before anything runs" });

describe("your own case in Plain words: the text box", () => {
  beforeEach(() => setView("plain", { remember: false }));
  afterEach(() => vi.useRealTimers());

  it("asks in plain words, with an example, the limits the server enforces, and where the text goes", () => {
    renderFlow({
      health: {
        ...live(),
        cases: { ...CASE_DEFAULTS, text_min: 60, text_max: 1200 },
      },
    });
    const form = screen.getByRole("form", { name: "Your own situation" });
    expect(form).toHaveTextContent(
      "Write at least 60 characters. You can write up to 1,200.",
    );
    expect(form).toHaveTextContent(
      "For example: A hospital bed system where two nurses can give the last free bed to two patients at the same moment.",
    );
    expect(form).toHaveTextContent("0 of 1,200 characters");
    expect(
      within(form).getByRole("radiogroup", { name: "Who reads your case?" }),
    ).toBeInTheDocument();
    expect(
      within(form).getByRole("radio", { name: "Fixed script" }),
    ).toBeInTheDocument();
    expect(within(form).getByRole("radio", { name: "Real AI" })).toBeChecked();
    expect(readButton()).toBeDisabled();
    const privacy = form.querySelector("[data-case-privacy]");
    expect(privacy?.textContent).toBe(
      "Your text is sent to an AI service run by Google, and kept for 14 days. Memory keeps only lessons the Referee proved, never your text.",
    );
    fireEvent.click(within(form).getByRole("radio", { name: "Fixed script" }));
    expect(form.querySelector("[data-case-privacy]")?.textContent).toBe(
      "Your text stays on this server and is kept for 14 days. Memory keeps only lessons the Referee proved, never your text.",
    );
  });

  it("says how far off the text is, and keeps the button off until it fits", () => {
    renderFlow({
      health: {
        ...live(),
        cases: { ...CASE_DEFAULTS, text_min: 60, text_max: 1200 },
      },
    });
    fireEvent.change(plainField(), { target: { value: "x".repeat(12) } });
    expect(
      screen.getByText(/Add at least 48 more characters\./),
    ).toBeInTheDocument();
    expect(readButton()).toBeDisabled();
    fireEvent.change(plainField(), {
      target: { value: CASE.padEnd(60, " .") },
    });
    expect(readButton()).toBeEnabled();
    fireEvent.change(plainField(), { target: { value: "y".repeat(1210) } });
    expect(
      screen.getByText(
        /10 characters are over the limit\. Please shorten your text\./,
      ),
    ).toBeInTheDocument();
    expect(readButton()).toBeDisabled();
  });

  it("names no model and no provider where a person reads", () => {
    renderFlow();
    const form = screen.getByRole("form", { name: "Your own situation" });
    const said = visibleStrings(form).join("\n");
    expect(said).not.toMatch(
      /gemini|groq|gpt-oss|flash-lite|Verifier|deterministic/i,
    );
    expect(bannedIn(visibleStrings(form))).toEqual([]);
  });

  it("says a real AI is not set up, and that a fixed script reads the case instead", () => {
    renderFlow({ agents: "scripted", real: null, realDisabled: true });
    const form = screen.getByRole("form", { name: "Your own situation" });
    expect(form).toHaveTextContent(
      "No AI is set up on this server, so a fixed script reads your case.",
    );
    expect(within(form).getByRole("radio", { name: "Real AI" })).toBeDisabled();
  });

  it("says what is happening while a case is read, and when it takes longer than usual", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(api, "analyzeCase").mockReturnValue(new Promise(() => undefined));
    renderFlow();
    fireEvent.change(plainField(), { target: { value: CASE } });
    fireEvent.click(readButton());
    expect(screen.getByRole("status")).toHaveTextContent(
      "The AI is reading your case. This usually takes a few seconds.",
    );
    expect(plainField()).toHaveAttribute("readonly");
    act(() => {
      vi.advanceTimersByTime(8_100);
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "The AI is taking longer than usual. It can take up to a minute, and your text is safe.",
    );
    expect(screen.queryByText(/gemini/i)).toBeNull();
  });

  it("says a fixed script is reading when no AI is", () => {
    vi.spyOn(api, "analyzeCase").mockReturnValue(new Promise(() => undefined));
    renderFlow({ agents: "scripted" });
    fireEvent.change(plainField(), { target: { value: CASE } });
    fireEvent.click(readButton());
    expect(screen.getByRole("status")).toHaveTextContent(
      "Reading your case. This takes a moment.",
    );
  });
});

describe("your own case in Plain words: when a case cannot be read", () => {
  beforeEach(() => setView("plain", { remember: false }));

  const refuse = async (error: unknown) => {
    const spy = vi.spyOn(api, "analyzeCase").mockRejectedValue(error);
    const handlers = renderFlow();
    fireEvent.change(plainField(), { target: { value: CASE } });
    fireEvent.click(readButton());
    const alert = await screen.findByRole("alert");
    return { alert, spy, ...handlers };
  };

  it.each([
    [
      "an hour's limit",
      new ApiError(429, "SERVER SENTENCE", "case_hourly_limit", 1_800),
      "limit",
    ],
    [
      "a day's limit of readings by an AI",
      new ApiError(429, "SERVER SENTENCE", "case_daily_limit", 40_000),
      "switch",
    ],
    [
      "a limit on requests",
      new ApiError(429, "SERVER SENTENCE", "rate_limited", 20),
      "wait",
    ],
    ["a full queue", new ApiError(503, "SERVER SENTENCE", "busy", 30), "wait"],
    [
      "a restart",
      new ApiError(503, "SERVER SENTENCE", "unavailable", 5),
      "wait",
    ],
    ["no server", new ApiError(0, "Failed to fetch"), "offline"],
    ["a text it refuses", new ApiError(422, "SERVER SENTENCE"), "text"],
    ["a failure", new ApiError(500, "SERVER SENTENCE"), "other"],
  ] as const)(
    "after %s: what happened, that nothing was lost, and one button",
    async (_name, error, kind) => {
      const { alert } = await refuse(error);
      const friendly = describeError(error, "run");
      // What happened is the page's own account of the refusal (lib/errors.ts), shown as it is.
      expect(alert).toHaveTextContent(friendly.title);
      expect(alert).toHaveTextContent(friendly.message);
      // Whether anything was lost is said once, by either of the two, and the text is kept.
      const said = alert.textContent ?? "";
      expect(said.match(/nothing was lost/gi)).toHaveLength(1);
      expect(said.match(/still in the box/gi)).toHaveLength(1);
      const buttons = within(alert).getAllByRole("button");
      expect(buttons.map((button) => button.textContent)).toEqual([
        PROBLEM_COPY[kind].action,
      ]);
      // Nothing was lost: the text is in the box and can be read again.
      expect(plainField()).toHaveValue(CASE);
      expect(readButton()).toBeEnabled();
    },
  );

  it("offers a ready-made situation when the hour's limit is reached", async () => {
    const { alert, onPickWorld } = await refuse(
      new ApiError(429, "x", "case_hourly_limit", 1_800),
    );
    fireEvent.click(within(alert).getByRole("button"));
    expect(onPickWorld).toHaveBeenCalledOnce();
  });

  it("reads again with the fixed script when an AI cannot be used", async () => {
    const { alert, spy, onAgents } = await refuse(
      new ApiError(429, "x", "case_daily_limit", 40_000),
    );
    spy.mockResolvedValue(
      analysis({ provider: "scripted", source: "scripted" }),
    );
    fireEvent.click(within(alert).getByRole("button"));
    expect(onAgents).toHaveBeenCalledWith("scripted");
    expect(spy).toHaveBeenLastCalledWith(CASE, "scripted");
    expect(
      await screen.findByRole("region", { name: "A few questions" }),
    ).toBeInTheDocument();
  });

  it("tries again when the server asks for a moment", async () => {
    const { alert, spy } = await refuse(new ApiError(0, "Failed to fetch"));
    spy.mockResolvedValue(analysis());
    fireEvent.click(within(alert).getByRole("button"));
    expect(spy).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByRole("region", { name: "A few questions" }),
    ).toBeInTheDocument();
  });

  it("takes the visitor back into the text when the text is what the server refused", async () => {
    const { alert } = await refuse(new ApiError(422, "x"));
    fireEvent.click(within(alert).getByRole("button"));
    expect(plainField()).toHaveFocus();
  });

  it("scrolls the panel into view, because the bottom bar can hide it on a phone", async () => {
    const scroll = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      value: scroll,
      configurable: true,
      writable: true,
    });
    try {
      const { alert } = await refuse(new ApiError(0, "Failed to fetch"));
      expect(scroll).toHaveBeenCalledOnce();
      expect(scroll.mock.contexts[0]).toBe(alert);
      expect(scroll).toHaveBeenCalledWith(
        expect.objectContaining({ block: "nearest" }),
      );
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("says a reading ran out, that its questions and answers are gone, and reads it again", async () => {
    const spy = vi
      .spyOn(api, "analyzeCase")
      .mockResolvedValue(
        analysis({ expires_at: new Date(Date.now() - 1000).toISOString() }),
      );
    renderFlow();
    fireEvent.change(plainField(), { target: { value: CASE } });
    fireEvent.click(readButton());
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Check my case" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      describeError(new ApiError(410, "x", "case_gone"), "run").title,
    );
    expect(alert).toHaveTextContent(PROBLEM_COPY.expired.gone);
    expect(alert.textContent?.match(/still in the box/gi)).toHaveLength(1);
    expect(alert.textContent).not.toMatch(/nothing was lost/i);
    spy.mockResolvedValue(analysis());
    fireEvent.click(
      within(alert).getByRole("button", { name: "Read my case again" }),
    );
    expect(spy).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByRole("region", { name: "A few questions" }),
    ).toBeInTheDocument();
  });

  it("keeps the old panel in the Technical view: the page's words, and no button", async () => {
    setView("technical", { remember: false });
    vi.spyOn(api, "analyzeCase").mockRejectedValue(
      new ApiError(429, "SERVER SENTENCE", "case_hourly_limit", 1_800),
    );
    renderFlow();
    fireEvent.change(screen.getByLabelText(/Describe your system/), {
      target: { value: CASE },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze my case/ }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "That is this hour's limit for reading cases",
    );
    expect(within(alert).queryByRole("button")).toBeNull();
    expect(alert).not.toHaveTextContent("Nothing was lost");
  });
});

describe("your own case in Plain words: the questions", () => {
  beforeEach(() => setView("plain", { remember: false }));

  const toQuestions = async (reading: CaseAnalysis) => {
    vi.spyOn(api, "analyzeCase").mockResolvedValue(reading);
    renderFlow();
    fireEvent.change(plainField(), { target: { value: CASE } });
    fireEvent.click(readButton());
    return screen.findByRole("region", { name: "A few questions" });
  };

  it("are optional, are asked once, do not change which situations are tried, and say who wrote them", async () => {
    const region = await toQuestions(analysis());
    expect(region).toHaveTextContent(
      "Every question is optional, and we ask them only once. Nothing is looked up on the web.",
    );
    expect(region).toHaveTextContent(
      "Your answers are added to your case and shown in the report. They do not change which situations are tried.",
    );
    const written = region.querySelector("[data-ai-notes]");
    expect(written).toHaveTextContent(
      "An AI read your case and wrote these questions.",
    );
    expect(written).toHaveTextContent("How many nurses assign beds at once?");
    expect(within(region).getByText("Read by an AI")).toBeInTheDocument();
    // The model's name is not said anywhere a person reads.
    expect(visibleStrings(region).join("\n")).not.toMatch(/gemini/i);
    fireEvent.click(within(region).getByRole("radio", { name: "Two" }));
    expect(
      within(region).getByRole("button", { name: "Continue with 1 answer" }),
    ).toBeInTheDocument();
  });

  it("say that a fixed keyword list picked them, and are not marked as an AI's", async () => {
    const region = await toQuestions(
      analysis({
        source: "scripted",
        provider: "scripted",
        model: "keyword table",
      }),
    );
    expect(region).toHaveTextContent(
      "A fixed keyword list picked these questions.",
    );
    expect(region.querySelector("[data-ai-notes]")).toBeNull();
    expect(
      within(region).getByText("Read by a fixed script"),
    ).toBeInTheDocument();
  });

  it("keep their old words in the Technical view", async () => {
    setView("technical", { remember: false });
    vi.spyOn(api, "analyzeCase").mockResolvedValue(analysis());
    renderFlow();
    fireEvent.change(screen.getByLabelText(/Describe your system/), {
      target: { value: CASE },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze my case/ }));
    const region = await screen.findByRole("region", {
      name: "A few questions",
    });
    expect(region).toHaveTextContent(
      "The questions are asked once, and every answer is optional. Nothing is searched on the web.",
    );
    expect(region.querySelector("[data-ai-notes]")).toBeNull();
    expect(within(region).getByText("Model-written")).toBeInTheDocument();
  });
});

describe("your own case in Plain words: the card before any run", () => {
  beforeEach(() => setView("plain", { remember: false }));

  const toCard = async (reading: CaseAnalysis, options: FlowOptions = {}) => {
    vi.spyOn(api, "analyzeCase").mockResolvedValue(reading);
    const handlers = renderFlow(options);
    fireEvent.change(plainField(), { target: { value: CASE } });
    fireEvent.click(readButton());
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    return { card: plainCard(), ...handlers };
  };
  const heading = (card: HTMLElement, name: RegExp | string) =>
    within(card).getByRole("heading", { name });

  it("says what we will check, how close a match the nearest practice world is, and what we cannot check", async () => {
    const { card } = await toCard(analysis());
    expect(heading(card, "Here is how we read your case")).toHaveFocus();
    expect(card).toHaveTextContent("Nothing has run yet.");

    // What we will check: the situations in plain words, each with its rule.
    const check = heading(card, /^What we will check/);
    expect(check).toHaveTextContent("We will test this");
    expect(card).toHaveTextContent(
      "We will try 1 situation on a practice world.",
    );
    expect(
      within(card).getByText("Two people book the last seat"),
    ).toBeInTheDocument();
    expect(card).toHaveTextContent(
      "The rule: Exactly one customer should get the seat.",
    );

    // How close a match: in words, as bars, and with what the level means.
    const match = heading(
      card,
      /^How close a match is the nearest practice world\?/,
    );
    expect(match).toHaveTextContent(
      "We will compare it with a similar situation",
    );
    expect(card).toHaveTextContent(
      "The nearest practice world is Booking tickets.",
    );
    const fit = card.querySelector(".case-fit");
    expect(fit).toHaveAttribute("data-fit", "partial");
    expect(fit).toHaveTextContent(
      "A partial match. The practice world is only partly like your case, or some kinds of problem we found have no test in it.",
    );
    expect(fit?.querySelectorAll('.fit-meter i[data-on="true"]')).toHaveLength(
      2,
    );
    expect(card).toHaveTextContent(
      "1 of the 2 kinds of problem we found has a test here.",
    );
    expect(card).toHaveTextContent(
      "The AI said the match was a close match. We lowered it, because only 1 of 2 kinds of problem has a test here.",
    );
    // A world that is not the case's own speaks in its own words, and the card says so.
    expect(card).toHaveTextContent(
      "The tests use the words of that world, not yours.",
    );
    // Before anything has run, the label's hint speaks in the future.
    expect(card.querySelector('.level[data-level="proved"]')).toHaveAttribute(
      "title",
      "The Referee will run it on a practice world, and the numbers will come from that run.",
    );

    // What we cannot check: never hidden.
    heading(card, "What we cannot check");
    expect(card).toHaveTextContent(
      "We have no test for “Too much demand at once” in this practice world.",
    );
    expect(card).toHaveTextContent("We never touch your real system.");
  });

  it("puts what an AI wrote under a label that says so, and marks it", async () => {
    const { card } = await toCard(analysis());
    const marked = [...card.querySelectorAll("[data-ai-notes]")].map(
      (element) => element.textContent ?? "",
    );
    const all = marked.join("\n");
    for (const words of [
      "A hospital wants to assign beds without double booking.",
      "Two nurses can take the same bed.",
      "Beds behave like seats.",
      "How many beds there are.",
      "Clinical safety.",
    ])
      expect(all, words).toContain(words);
    expect(card).toHaveTextContent("Your case, in the AI's words");
    expect(all).toContain(
      "An AI wrote this. It is a guess, and it was not tested.",
    );
    expect(all).toContain("An AI's guess, not tested.");
    // And what this page says is never inside one.
    for (const own of [
      "We have no test for",
      "We will try 1 situation",
      "A partial match",
      "Check my case",
    ])
      expect(all, own).not.toContain(own);
    expect(
      card.querySelector("blockquote")?.closest("[data-ai-notes]"),
    ).not.toBeNull();
  });

  it("keeps the ids, the model and the simulator in Technical details, closed", async () => {
    const { card } = await toCard(analysis());
    const details = card.querySelector("details[data-technical]");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(details).toHaveTextContent("Technical details");
    expect(details?.textContent).toContain("TK-DUP-ALLOCATION");
    expect(details?.textContent).toContain("gemini-3.5-flash-lite");
    expect(details?.textContent).toContain("a".repeat(32));
    const said = visibleStrings(card).join("\n");
    expect(said).not.toContain("TK-DUP-ALLOCATION");
    expect(said).not.toContain("a".repeat(32));
  });

  it("says what it costs and what Memory is, and offers to compare", async () => {
    const { card } = await toCard(analysis());
    expect(card).toHaveTextContent("No answers will be added to your case.");
    expect(card).toHaveTextContent(
      "Reading your case used 1 AI request. The run uses up to about 10 more. Comparing uses twice as many.",
    );
    expect(heading(card, "Memory")).toBeInTheDocument();
    expect(card).toHaveTextContent(
      "Memory is a notebook of lessons the Referee proved. Turn it on, turn it off, or run both and compare.",
    );
    expect(
      within(card).getByRole("checkbox", {
        name: new RegExp(MEMORY_WORDS.both),
      }),
    ).toBeInTheDocument();
  });

  it("starts the same run as the Technical card does, and a pair when comparing is chosen", async () => {
    const { card, onStart } = await toCard(analysis({ assumptions: offers }));
    fireEvent.change(
      within(card).getByRole("textbox", { name: "How many act at once" }),
      {
        target: { value: "12" },
      },
    );
    fireEvent.click(
      within(card).getByRole("button", { name: "Check my case" }),
    );
    const [decision, pair] = onStart.mock.calls[0] as [Decision, boolean];
    expect(pair).toBe(false);
    expect(decision.case).toEqual({
      analysis_id: "a".repeat(32),
      answers: [],
      assumptions: { concurrency: 12 },
    });
    expect(decision).toMatchObject({
      domain: "ticketing",
      provider: "gemini",
      memory: true,
    });
    fireEvent.click(
      within(card).getByRole("checkbox", {
        name: new RegExp(MEMORY_WORDS.both),
      }),
    );
    fireEvent.click(
      within(card).getByRole("button", { name: "Check my case" }),
    );
    expect(onStart.mock.calls[1][1]).toBe(true);
  });

  it("offers to check it in the nearest practice world anyway when the match is loose, and says what that means", async () => {
    const { card } = await toCard(
      analysis({
        plan: {
          ...analysis().plan,
          fit: "weak",
          analyst_fit: "weak",
          closest_only: true,
          tests: [],
          covers: [],
        },
      }),
    );
    expect(
      within(card).getByRole("button", {
        name: "Check it in the nearest practice world anyway",
      }),
    ).toBeInTheDocument();
    expect(
      within(card).queryByRole("button", { name: "Check my case" }),
    ).toBeNull();
    expect(card).toHaveTextContent("No practice world fits well.");
    expect(card).toHaveTextContent("A loose match.");
    expect(card.querySelectorAll('.fit-meter i[data-on="true"]')).toHaveLength(
      1,
    );
    expect(card).toHaveTextContent(
      "None of the kinds of problem we found has a test in this practice world, so every test of the world runs.",
    );
    expect(card).toHaveTextContent("No situation was picked for this case.");
  });

  it("says a fixed keyword list read the case, in its own labels and without an AI's", async () => {
    const written = [...Object.keys(KEYWORD_LINES)][0];
    const { card } = await toCard(
      analysis({
        source: "scripted",
        provider: "scripted",
        model: "keyword table",
        restatement: "In your words: A hospital bed reservation system…",
        unknowns: ["How your providers and services behave under stress."],
        cannot_test: [
          "Your actual code, configuration and dependencies.",
          written,
        ],
      }),
      { agents: "scripted" },
    );
    expect(card.querySelector("[data-ai-notes]")).toBeNull();
    expect(card).toHaveTextContent("Your case, in your own words");
    expect(card).toHaveTextContent(
      "From the fixed keyword list. Nothing here is an AI's guess.",
    );
    expect(card).toHaveTextContent(KEYWORD_LINES[written]);
    expect(card).not.toHaveTextContent("failure classes of the catalog");
    expect(
      within(card).getByText("Read by a fixed script"),
    ).toBeInTheDocument();
    expect(card).toHaveTextContent(
      "A fixed script plays, so no AI requests are used.",
    );
  });

  it("says why a fixed keyword list answered when an AI could not", async () => {
    const { card } = await toCard(
      analysis({
        source: "fallback",
        model: "keyword table",
        note: "The model could not be reached in time, so the keyword table answered.",
      }),
    );
    expect(card).toHaveTextContent(
      "The AI could not be reached in time, so a fixed keyword list read your case instead.",
    );
    // The server's own sentence is for the experts, in Technical details.
    expect(visibleStrings(card).join("\n")).not.toContain(
      "the keyword table answered",
    );
    expect(card.querySelector("details[data-technical]")).toHaveTextContent(
      "the keyword table answered",
    );
    expect(
      within(card).getByText("Fixed script, not an AI"),
    ).toBeInTheDocument();
  });

  it("goes back to the text, or to a ready-made situation, from two plain buttons", async () => {
    const { card, onPickWorld } = await toCard(analysis());
    fireEvent.click(
      within(card).getByRole("button", {
        name: "Pick a ready-made situation instead",
      }),
    );
    expect(onPickWorld).toHaveBeenCalledOnce();
    fireEvent.click(
      within(card).getByRole("button", { name: "Change my text" }),
    );
    expect(plainField()).toHaveValue(CASE);
    await waitFor(() => expect(plainField()).toHaveFocus());
  });

  it("changes its words with the view, keeps what was typed, and does not take the focus", async () => {
    const { card } = await toCard(analysis({ assumptions: offers }));
    fireEvent.change(
      within(card).getByRole("textbox", { name: "How many act at once" }),
      {
        target: { value: "12" },
      },
    );
    act(() => setView("technical", { remember: false }));
    const technical = screen.getByRole("region", { name: /before any run/ });
    const title = within(technical).getByRole("heading", {
      name: "Your case, as we read it",
    });
    expect(title).not.toHaveFocus();
    expect(
      within(technical).getByRole("textbox", { name: "Concurrent actors" }),
    ).toHaveValue("12");
    expect(within(technical).getByText("PROVED")).toBeInTheDocument();
    act(() => setView("plain", { remember: false }));
    expect(
      within(plainCard()).getByRole("textbox", {
        name: "How many act at once",
      }),
    ).toHaveValue("12");
  });
});

describe("your own case in Plain words: the numbers we assumed", () => {
  beforeEach(() => setView("plain", { remember: false }));

  const toNumbers = async (reading: CaseAnalysis) => {
    vi.spyOn(api, "analyzeCase").mockResolvedValue(reading);
    const handlers = renderFlow();
    fireEvent.change(plainField(), { target: { value: CASE } });
    fireEvent.click(readButton());
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    return {
      numbers: within(plainCard()).getByRole("region", {
        name: "The numbers we assumed",
      }),
      ...handlers,
    };
  };
  const box = (numbers: HTMLElement, name: string) =>
    within(numbers).getByRole("textbox", { name });

  it("names each number in everyday words, with what it is counted in, its range and the situations it changes", async () => {
    const { numbers } = await toNumbers(analysis({ assumptions: offers }));
    const actors = box(numbers, "How many act at once");
    expect(actors).toHaveValue("");
    expect(actors).toHaveAttribute("placeholder", "2 to 4");
    expect(numbers).toHaveTextContent("at once");
    expect(numbers).toHaveTextContent(
      "The practice world picks its own number each time, from 2 to 4. Allowed: 2 to 100, whole numbers only. Used by: Two people book the last seat.",
    );
    expect(box(numbers, "How late a payment confirms")).toBeInTheDocument();
    expect(numbers).toHaveTextContent("times as long as the hold lasts");
    expect(
      within(numbers).getAllByText("The practice world's own number"),
    ).toHaveLength(2);
    expect(numbers).toHaveTextContent(
      "They are your assumptions, not measurements of your system.",
    );
    expect(actors).toHaveAccessibleDescription(/Allowed: 2 to 100/);
  });

  it("says whose a number is: the practice world's, the AI's from the text, or the visitor's", async () => {
    const proposed = offers.map((offer) =>
      offer.knob === "confirmation_ratio"
        ? {
            ...offer,
            suggested: 1.5,
            reason: "The case says the hold lasts 15 minutes and 20 minutes.",
          }
        : offer,
    );
    const { numbers } = await toNumbers(analysis({ assumptions: proposed }));
    const late = box(numbers, "How late a payment confirms");
    expect(late).toHaveValue("1.5");
    expect(
      within(numbers).getByText("Suggested by the AI from your text"),
    ).toBeInTheDocument();
    const reason = numbers.querySelector("[data-ai-notes]");
    expect(reason).toHaveTextContent(
      "An AI's guess, not tested. The AI suggested 1.5. Why the AI suggested it: The case says the hold lasts 15 minutes and 20 minutes.",
    );
    fireEvent.change(late, { target: { value: "2" } });
    expect(within(numbers).getByText("Set by you")).toBeInTheDocument();
    expect(
      within(numbers).queryByText("Suggested by the AI from your text"),
    ).toBeNull();
  });

  it("says in plain words what is wrong with a number, does not start, and takes the visitor to the box", async () => {
    const { numbers, onStart } = await toNumbers(
      analysis({ assumptions: offers }),
    );
    const actors = box(numbers, "How many act at once");
    fireEvent.change(actors, { target: { value: "500" } });
    expect(actors).toHaveAttribute("aria-invalid", "true");
    expect(numbers).toHaveTextContent("Use a number from 2 to 100.");
    expect(actors).toHaveAccessibleDescription(/Use a number from 2 to 100\./);
    fireEvent.click(screen.getByRole("button", { name: "Check my case" }));
    expect(onStart).not.toHaveBeenCalled();
    expect(actors).toHaveFocus();
    fireEvent.change(actors, { target: { value: "7.5" } });
    expect(numbers).toHaveTextContent(
      "Use a whole number, with no decimal point.",
    );
    fireEvent.change(actors, { target: { value: "1,000" } });
    expect(numbers).toHaveTextContent(
      "Write a plain number, like 1000 or 1.5.",
    );
  });

  it("says a number it has no words for in the server's own words", async () => {
    const strange: AssumptionOffer = {
      knob: "new_knob",
      label: "A new number",
      meaning: "What the new number does.",
      default: 5,
      default_words: "5",
      minimum: 1,
      maximum: 9,
      integer: true,
      applies_to: ["TK-DUP-ALLOCATION"],
      suggested: null,
      reason: "",
    };
    const { numbers } = await toNumbers(analysis({ assumptions: [strange] }));
    expect(box(numbers, "A new number")).toHaveAttribute("placeholder", "5");
    expect(numbers).toHaveTextContent(
      "What the new number does. The practice world's own number is 5. Allowed: 1 to 9, whole numbers only.",
    );
  });
});

describe("what the Plain words of your own case never say", () => {
  beforeEach(() => setView("plain", { remember: false }));

  // Each screen is opened with realistic data and read the way a person reads it: its text and its
  // names, outside Technical details and outside the words an AI wrote.
  const screens: [string, () => Promise<HTMLElement>][] = [
    [
      "the text box",
      async () => {
        renderFlow();
        fireEvent.change(plainField(), { target: { value: "too short" } });
        return screen.getByRole("form", { name: "Your own situation" });
      },
    ],
    [
      "the text box without an AI",
      async () => {
        renderFlow({ agents: "scripted", real: null, realDisabled: true });
        return screen.getByRole("form", { name: "Your own situation" });
      },
    ],
    [
      "the questions",
      async () => {
        vi.spyOn(api, "analyzeCase").mockResolvedValue(analysis());
        renderFlow();
        fireEvent.change(plainField(), { target: { value: CASE } });
        fireEvent.click(readButton());
        return screen.findByRole("region", { name: "A few questions" });
      },
    ],
    ...(
      [
        [
          "the card of an AI's reading, with numbers to state",
          analysis({ assumptions: offers }),
        ],
        [
          "the card of a loose match",
          analysis({
            plan: {
              ...analysis().plan,
              fit: "weak",
              closest_only: true,
              tests: [],
              covers: [],
            },
          }),
        ],
        [
          "the card of a fixed keyword list's reading",
          analysis({
            source: "scripted",
            provider: "scripted",
            model: "keyword table",
            unknowns: ["How your providers and services behave under stress."],
            cannot_test: [Object.keys(KEYWORD_LINES)[0]],
          }),
        ],
        [
          "the card of a keyword list that answered for an AI",
          analysis({
            source: "fallback",
            model: "keyword table",
            note: "The model's request limit was reached just now, so the keyword table answered.",
          }),
        ],
      ] as [string, CaseAnalysis][]
    ).map(([name, reading]): [string, () => Promise<HTMLElement>] => [
      name,
      async () => {
        vi.spyOn(api, "analyzeCase").mockResolvedValue(reading);
        renderFlow();
        fireEvent.change(plainField(), { target: { value: CASE } });
        fireEvent.click(readButton());
        await screen.findByRole("region", { name: "A few questions" });
        fireEvent.click(
          screen.getByRole("button", { name: "Skip the questions" }),
        );
        return plainCard();
      },
    ]),
  ];

  it.each(screens)(
    "has none of the builders' words, and no sentence over 25 words: %s",
    async (_name, open) => {
      const shown = await open();
      // It reads a whole screen, so a screen that is empty cannot pass.
      expect(visibleStrings(shown).length).toBeGreaterThan(5);
      expect(bannedIn(visibleStrings(shown))).toEqual([]);
      const long = blocksOf(shown).filter(
        (text) => longestSentence(text).words > 25,
      );
      expect(long).toEqual([]);
    },
  );

  it("can fail: the Technical view says the words it must not", async () => {
    setView("technical", { remember: false });
    vi.spyOn(api, "analyzeCase").mockResolvedValue(analysis());
    renderFlow();
    fireEvent.change(screen.getByLabelText(/Describe your system/), {
      target: { value: CASE },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze my case/ }));
    await screen.findByRole("region", { name: "A few questions" });
    fireEvent.click(screen.getByRole("button", { name: "Skip the questions" }));
    expect(
      bannedIn(
        visibleStrings(screen.getByRole("region", { name: /before any run/ })),
      ).length,
    ).toBeGreaterThan(0);
  });
});
