import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import injections from "../../../../tests/fixtures/case_injections.json";
import { ApiError, api } from "../../api";
import { CASE_DEFAULTS } from "../../lib/cases";
import { providersHealth } from "../../testing/health";
import type {
  AssumptionOffer,
  CaseAnalysis,
  Connection,
  Decision,
  Health,
} from "../../types";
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

describe("the assumptions on the card", () => {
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
