import { describe, expect, it } from "vitest";
import type { AssumptionOffer, CaseAnalysis, Health } from "../types";
import {
  CASE_DEFAULTS,
  LEVELS,
  assumptionSource,
  assumptionsProblem,
  assumptionsToSend,
  caseBlock,
  caseLimits,
  casePrivacy,
  costLine,
  decisionForCase,
  expiresInMinutes,
  numberWords,
  offersOf,
  readAssumption,
  sourceLine,
  suggestedValues,
  textProblem,
} from "./cases";

const health = (extra: Partial<Health> = {}): Health => ({
  status: "ok",
  real_model_configured: true,
  memory_configured: true,
  cases: { ...CASE_DEFAULTS },
  ...extra,
});

const analysis = (extra: Partial<CaseAnalysis> = {}): CaseAnalysis => ({
  id: "a".repeat(32),
  expires_at: "2026-12-19T19:00:00+00:00",
  provider: "scripted",
  source: "scripted",
  model: "scripted",
  note: "",
  requests: 0,
  restatement: "A hospital wants to assign beds without double booking.",
  questions: [],
  classes: [],
  unknowns: [],
  cannot_test: [],
  plan: {
    world: "ticketing",
    world_reason: "Beds behave like seats.",
    fit: "partial",
    analyst_fit: "strong",
    fit_note: "",
    tests: [],
    covers: [],
    untestable: [],
    closest_only: false,
  },
  ...extra,
});

describe("the three evidence levels", () => {
  it("are named once: PROVED, MAPPED and HYPOTHETICAL, each with what it means", () => {
    expect(Object.values(LEVELS).map((level) => level.word)).toEqual([
      "PROVED",
      "MAPPED",
      "HYPOTHETICAL",
    ]);
    expect(LEVELS.hypothetical.meaning).toMatch(/never stored in memory/);
    expect(LEVELS.mapped.meaning).toMatch(/not how your system behaves/);
  });
});

describe("whether the gate of your own case can be used", () => {
  it("is open on a server that says it can read cases", () => {
    expect(caseBlock(health(), "ready")).toBe("");
  });

  it("says why it is not, in one line each", () => {
    expect(caseBlock(null, "static")).toBe(
      "Needs the live site: the replay has no model to read it.",
    );
    expect(caseBlock(null, "checking")).toBe("Checking the backend…");
    expect(caseBlock(null, "offline")).toBe(
      "Needs the backend, which is not reached.",
    );
    expect(caseBlock(health({ cases: undefined }), "ready")).toBe(
      "This server predates your own case.",
    );
    expect(
      caseBlock(
        health({ cases: { ...CASE_DEFAULTS, available: false } }),
        "ready",
      ),
    ).toBe("Closed on this server for now.");
  });

  it("takes the limits from the server and falls back to the ones it enforces", () => {
    expect(caseLimits(null)).toEqual(CASE_DEFAULTS);
    expect(
      caseLimits(health({ cases: { ...CASE_DEFAULTS, text_min: 60 } }))
        .text_min,
    ).toBe(60);
  });
});

describe("the text of a case", () => {
  it("must be 40 to 4000 characters, and says how far off it is", () => {
    expect(textProblem("x".repeat(12), CASE_DEFAULTS)).toBe(
      "28 more characters, at least 40.",
    );
    expect(textProblem("x".repeat(40), CASE_DEFAULTS)).toBe("");
    expect(textProblem("x".repeat(4000), CASE_DEFAULTS)).toBe("");
    expect(textProblem("x".repeat(4010), CASE_DEFAULTS)).toBe(
      "10 characters too many, at most 4000.",
    );
    expect(textProblem(`  ${"x".repeat(38)}  `, CASE_DEFAULTS)).toBe(
      "2 more characters, at least 40.",
    );
  });
});

describe("where the case goes, said next to Analyze", () => {
  it("says it is sent to Gemini and kept, and that Hindsight never gets the text", () => {
    const line = casePrivacy(
      health({
        limits: { retention_days: 14 } as Health["limits"],
      }),
      "gemini",
    );
    expect(line).toBe(
      "The case is sent to Google Gemini and kept 14 days, and Hindsight stores only verified lessons, never the text.",
    );
  });

  it("keeps a scripted case on this server, and says for how long when the server says", () => {
    expect(casePrivacy(health(), "scripted")).toBe(
      "The case stays on this server, and Hindsight stores only verified lessons, never the text.",
    );
    expect(
      casePrivacy(
        health({ limits: { retention_days: 14 } as Health["limits"] }),
        "scripted",
      ),
    ).toBe(
      "The case stays on this server and is kept 14 days, and Hindsight stores only verified lessons, never the text.",
    );
  });
});

describe("what the card says about who read it and what it costs", () => {
  it("labels the three authors differently", () => {
    expect(sourceLine("scripted", "scripted")).toMatch(/^SCRIPTED/);
    expect(sourceLine("fallback", "keyword table")).toMatch(
      /^KEYWORD FALLBACK/,
    );
    expect(sourceLine("model", "gemini-3.5-flash-lite")).toBe(
      "Read by gemini-3.5-flash-lite; the model's words are labelled as its own",
    );
  });

  it("counts the reading and the run in the server's measured unit, and Both double", () => {
    const limits = { real_run_requests: 10 } as Health["limits"];
    expect(costLine(health({ limits }), "gemini", 1)).toBe(
      "Reading your case took 1 request. The run takes up to about 10 more; Both costs double.",
    );
    expect(costLine(health({ limits }), "gemini", 2)).toMatch(
      /took 2 requests/,
    );
    expect(costLine(health(), "scripted", 0)).toMatch(/^No model requests/);
  });

  it("counts the minutes an analysis has left", () => {
    const at = Date.parse("2026-12-19T18:20:00+00:00");
    expect(expiresInMinutes(analysis(), at)).toBe(40);
    expect(expiresInMinutes(analysis(), at + 3 * 3_600_000)).toBe(0);
  });
});

describe("the decision handed to the run session", () => {
  it("names the analysis and the answers, and sends no world, tests or provider of its own", () => {
    const decision = decisionForCase(
      analysis(),
      [{ id: "q1", answer: "About 5 times" }],
      true,
    );
    expect(decision.case).toEqual({
      analysis_id: "a".repeat(32),
      answers: [{ id: "q1", answer: "About 5 times" }],
    });
    expect(decision).toMatchObject({
      domain: "ticketing",
      provider: "scripted",
      memory: true,
    });
    expect("swarm" in decision).toBe(false);
  });

  it("skips the Swarm narration for a real model, as the Home does", () => {
    expect(
      decisionForCase(analysis({ provider: "gemini" }), [], false).swarm,
    ).toBe(false);
  });

  it("carries the assumptions only when there are some, so a case without them is what it was", () => {
    expect(decisionForCase(analysis(), [], false).case).toEqual({
      analysis_id: "a".repeat(32),
      answers: [],
    });
    expect(decisionForCase(analysis(), [], false, {}).case).not.toHaveProperty(
      "assumptions",
    );
    expect(
      decisionForCase(analysis(), [], false, { load_multiplier: 3 }).case,
    ).toEqual({
      analysis_id: "a".repeat(32),
      answers: [],
      assumptions: { load_multiplier: 3 },
    });
  });
});

const offer = (extra: Partial<AssumptionOffer> = {}): AssumptionOffer => ({
  knob: "workers",
  label: "Payment workers",
  meaning: "How many payments the processor serves at once.",
  default: 1000,
  default_words: "1,000",
  minimum: 250,
  maximum: 4000,
  integer: true,
  applies_to: ["EC-LOAD-TIMEOUT"],
  suggested: null,
  reason: "",
  ...extra,
});
const load = offer({
  knob: "load_multiplier",
  label: "Load",
  default: 1,
  default_words: "1",
  minimum: 0.5,
  maximum: 5,
  integer: false,
});
const withOffers = (...offers: AssumptionOffer[]) =>
  analysis({ assumptions: offers });

describe("the assumptions a visitor may change", () => {
  it("are read as plain numbers, and what is wrong is said in the server's own words", () => {
    expect(readAssumption(offer(), "")).toEqual({ kind: "default" });
    expect(readAssumption(offer(), "  800 ")).toEqual({
      kind: "value",
      value: 800,
    });
    expect(readAssumption(load, "2.5")).toEqual({ kind: "value", value: 2.5 });
    const problem = (text: string, from = offer()) => {
      const read = readAssumption(from, text);
      return read.kind === "problem" ? read.problem : "a value";
    };
    expect(problem("100")).toBe("Payment workers is 250 to 4,000.");
    expect(problem("4001")).toBe("Payment workers is 250 to 4,000.");
    expect(problem("800.5")).toBe("Payment workers must be a whole number.");
    expect(problem("0.4", load)).toBe("Load is 0.5 to 5.");
    for (const text of ["abc", "1,000", "-5", "1e3", "5x", "NaN", "٣"])
      expect(problem(text)).toBe("Write a plain number, like 1000 or 1.5.");
  });

  it("start empty, or with what the analyst proposed", () => {
    expect(suggestedValues(withOffers(offer(), load))).toEqual({});
    expect(
      suggestedValues(withOffers(offer(), { ...load, suggested: 3 })),
    ).toEqual({ load_multiplier: "3" });
    expect(suggestedValues(analysis())).toEqual({});
  });

  it("say where a value came from: the default, the analyst's number left as it was, or the visitor's", () => {
    const proposed = {
      ...load,
      suggested: 3,
      reason: "The case says thirty thousand.",
    };
    expect(assumptionSource(proposed, "")).toBe("default");
    expect(assumptionSource(proposed, "3")).toBe("suggested");
    expect(assumptionSource(proposed, "3.0")).toBe("suggested");
    expect(assumptionSource(proposed, "4")).toBe("visitor");
    expect(assumptionSource(offer(), "800")).toBe("visitor");
    expect(assumptionSource(proposed, "9")).toBe("visitor");
  });

  it("send only the boxes that hold a number in range, and block a start while one is wrong", () => {
    const given = withOffers(offer(), load);
    expect(assumptionsToSend(given, {})).toEqual({});
    expect(
      assumptionsToSend(given, { workers: "800", load_multiplier: "" }),
    ).toEqual({ workers: 800 });
    expect(assumptionsToSend(given, { load_multiplier: "9" })).toEqual({});
    expect(assumptionsProblem(given, { workers: "800" })).toBe("");
    expect(assumptionsProblem(given, { load_multiplier: "9" })).toBe(
      "Load is 0.5 to 5.",
    );
    expect(assumptionsProblem(analysis(), { workers: "oops" })).toBe("");
  });

  it("write numbers as the server does", () => {
    expect([0.5, 3, 1.5, 1000, 4000].map(numberWords)).toEqual([
      "0.5",
      "3",
      "1.5",
      "1,000",
      "4,000",
    ]);
    expect(offersOf(analysis())).toEqual([]);
  });
});
