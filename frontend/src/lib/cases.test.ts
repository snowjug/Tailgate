import { describe, expect, it } from "vitest";
import type { CaseAnalysis, Health } from "../types";
import {
  CASE_DEFAULTS,
  LEVELS,
  caseBlock,
  caseLimits,
  casePrivacy,
  costLine,
  decisionForCase,
  expiresInMinutes,
  sourceLine,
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
});
