import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bannedPatterns } from "../../scripts/plain-language.mjs";
import { ApiError } from "../api";
import { KEYWORD_LINES, KIND_COPY, KNOB_COPY, lostLine } from "../copy/cases";
import { longestSentence } from "../copy/readability";
import type {
  AssumptionOffer,
  CaseAnalysis,
  CaseContext,
  Health,
  TestResult,
} from "../types";
import { caseContext } from "../testing/cases";
import {
  CASE_DEFAULTS,
  LEVELS,
  assumedWords,
  assumptionPhrase,
  assumptionSource,
  assumptionsProblem,
  assumptionsToSend,
  caseBlock,
  caseLimits,
  casePrivacy,
  confidenceWords,
  costLine,
  decisionForCase,
  expiresInMinutes,
  fallbackLine,
  fallbackReason,
  fitOf,
  keywordLine,
  kindName,
  kindsOf,
  knobOf,
  numberWords,
  offersOf,
  problemKind,
  readAssumption,
  situationOf,
  situationsOf,
  sourceLine,
  suggestedValues,
  testTitle,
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
const python = (file: string) =>
  readFileSync(resolve(process.cwd(), "..", file), "utf8");
const quoted = (text: string) =>
  [...text.matchAll(/"([^"\n]+)"/g)].map((m) => m[1]);

describe("your own case in Plain words", () => {
  it("says why the gate cannot be used in everyday words, one line for each reason", () => {
    const reasons = [
      caseBlock(null, "static", "plain"),
      caseBlock(null, "checking", "plain"),
      caseBlock(null, "offline", "plain"),
      caseBlock(health({ cases: undefined }), "ready", "plain"),
      caseBlock(
        health({ cases: { ...CASE_DEFAULTS, available: false } }),
        "ready",
        "plain",
      ),
    ];
    expect(new Set(reasons).size).toBe(5);
    expect(reasons[0]).toBe(
      "Your own situation needs the live site. This page only plays saved copies.",
    );
    expect(bannedIn(reasons)).toEqual([]);
    expect(caseBlock(health(), "ready", "plain")).toBe("");
  });

  it("says how far off the text is with the numbers the server enforces", () => {
    const limits = { ...CASE_DEFAULTS, text_min: 60, text_max: 1200 };
    expect(textProblem("x".repeat(12), limits, "plain")).toBe(
      "Add at least 48 more characters.",
    );
    expect(textProblem("x".repeat(59), limits, "plain")).toBe(
      "Add at least 1 more character.",
    );
    expect(textProblem("x".repeat(1210), limits, "plain")).toBe(
      "10 characters are over the limit. Please shorten your text.",
    );
    expect(textProblem("x".repeat(1201), limits, "plain")).toBe(
      "1 character is over the limit. Please shorten your text.",
    );
    expect(textProblem("x".repeat(60), limits, "plain")).toBe("");
    expect(textProblem("x".repeat(12), limits)).toBe(
      "48 more characters, at least 60.",
    );
  });

  it("says where the text goes, for how long, and that Memory never keeps it", () => {
    const kept = health({ limits: { retention_days: 14 } as Health["limits"] });
    expect(casePrivacy(kept, "gemini", "plain")).toBe(
      "Your text is sent to an AI service run by Google, and kept for 14 days. Memory keeps only lessons the Referee proved, never your text.",
    );
    expect(casePrivacy(kept, "groq", "plain")).toBe(
      "Your text is sent to an AI service, and kept for 14 days. Memory keeps only lessons the Referee proved, never your text.",
    );
    expect(casePrivacy(kept, "scripted", "plain")).toBe(
      "Your text stays on this server and is kept for 14 days. Memory keeps only lessons the Referee proved, never your text.",
    );
    expect(casePrivacy(health(), "scripted", "plain")).toBe(
      "Your text stays on this server. Memory keeps only lessons the Referee proved, never your text.",
    );
    expect(
      bannedIn(
        (["gemini", "groq", "scripted"] as const).map((provider) =>
          casePrivacy(kept, provider, "plain"),
        ),
      ),
    ).toEqual([]);
  });

  it("counts what the run costs in AI requests and says comparing costs twice as much", () => {
    const limits = { real_run_requests: 10 } as Health["limits"];
    expect(costLine(health({ limits }), "gemini", 1, "plain")).toBe(
      "Reading your case used 1 AI request. The run uses up to about 10 more. Comparing uses twice as many.",
    );
    expect(costLine(health({ limits }), "gemini", 2, "plain")).toMatch(
      /used 2 AI requests/,
    );
    expect(costLine(health(), "scripted", 0, "plain")).toBe(
      "A fixed script plays, so no AI requests are used. Comparing runs your case twice.",
    );
  });

  it("names who read the case without a model's name", () => {
    expect(sourceLine("model", "gemini-3.5-flash-lite", "plain")).toBe(
      "An AI read your case. Its words are labelled as its own.",
    );
    expect(sourceLine("model", "gemini-3.5-flash-lite")).toContain(
      "gemini-3.5-flash-lite",
    );
    for (const source of ["model", "scripted", "fallback"] as const)
      expect(
        bannedIn([sourceLine(source, "gemini-3.5-flash-lite", "plain")]),
      ).toEqual([]);
  });

  it("reads how close a match from the plan and from what the analysis named", () => {
    const reading = analysis({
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
      plan: {
        ...analysis().plan,
        covers: ["concurrent-allocation"],
        untestable: ["capacity-overload"],
        analyst_fit: "strong",
        fit: "partial",
      },
    });
    expect(fitOf(reading, "plain")).toMatchObject({
      fit: "partial",
      word: "A partial match",
      covered: 1,
      named: 2,
      loweredFrom: "a close match",
    });
    expect(fitOf(reading, "technical")).toMatchObject({
      word: "partial",
      loweredFrom: "strong",
    });
    const kept = analysis({
      plan: { ...analysis().plan, analyst_fit: "partial" },
    });
    expect(fitOf(kept, "plain").loweredFrom).toBe("");
  });

  it("names the situations of a plan by their plain titles and rules, or by the data's own sentence", () => {
    expect(
      situationOf({ id: "TK-DUP-ALLOCATION", description: "Two customers." }),
    ).toEqual({
      id: "TK-DUP-ALLOCATION",
      title: "TK-DUP-ALLOCATION",
      rule: "Two customers.",
    });
    expect(
      situationOf(
        { id: "TK-DUP-ALLOCATION", description: "Two customers." },
        "plain",
      ),
    ).toEqual({
      id: "TK-DUP-ALLOCATION",
      title: "Two people book the last seat",
      rule: "Exactly one customer should get the seat.",
    });
    expect(
      situationOf(
        { id: "ZZ-NEW-TEST", description: "a new kind of check." },
        "plain",
      ),
    ).toEqual({ id: "ZZ-NEW-TEST", title: "A new kind of check.", rule: "" });
    expect(
      situationsOf(
        [{ id: "TK-DUP-ALLOCATION", failure_class: "race", description: "x" }],
        "plain",
      ).map((item) => item.title),
    ).toEqual(["Two people book the last seat"]);
  });

  it("names each kind of problem and the situations that test it", () => {
    const rows = kindsOf(
      {
        classes: [
          {
            failure_class: "concurrent-allocation",
            reason: "r",
            confidence: "high",
          },
          {
            failure_class: "capacity-overload",
            reason: "r",
            confidence: "low",
          },
        ],
        plan: {
          ...analysis().plan,
          tests: [
            {
              id: "TK-DUP-ALLOCATION",
              failure_class: "concurrent-allocation",
              description: "d",
            },
          ],
        },
      },
      "plain",
    );
    expect(rows.map((row) => row.name)).toEqual([
      "Two people claim the same thing at once",
      "Too much demand at once",
    ]);
    expect(rows[0].tests.map((test) => test.title)).toEqual([
      "Two people book the last seat",
    ]);
    expect(rows[1].tests).toEqual([]);
    expect(kindName("concurrent-allocation")).toBe("Concurrent allocation");
    expect(kindName("a-new-class", "plain")).toBe("A new class");
    expect(confidenceWords("high", "plain")).toBe("The AI is very sure");
    expect(confidenceWords("high")).toBe("high");
  });

  it("says each number in everyday words and falls back to the server's words for one it does not know", () => {
    expect(
      knobOf(
        offer({
          knob: "concurrency",
          label: "Concurrent actors",
          default: null,
          default_words:
            "2 to 4, drawn from the seed (2 to 3 for the allocation workers of a payment)",
          minimum: 2,
          maximum: 100,
        }),
      ),
    ).toEqual({
      label: "How many act at once",
      unit: "at once",
      meaning:
        "How many customers, releases or workers go for the same thing at the same moment.",
      placeholder: "2 to 4",
      ownNumber:
        "The practice world picks its own number each time, from 2 to 4.",
    });
    expect(knobOf(offer({ knob: "workers" }))).toMatchObject({
      label: "Payment workers",
      placeholder: "1,000",
      ownNumber: "The practice world's own number is 1,000.",
    });
    const strange = knobOf(
      offer({
        knob: "new_knob",
        label: "A new number",
        meaning: "What it does.",
        default: null,
        default_words: "drawn from the seed",
      }),
    );
    expect(strange).toMatchObject({
      label: "A new number",
      unit: "",
      meaning: "What it does.",
      ownNumber: "The practice world picks its own number each time.",
    });
    for (const text of Object.values(KNOB_COPY).flatMap((k) => [
      k.label,
      k.unit,
      k.meaning,
      k.phrase("3"),
    ]))
      expect(bannedIn([text]), text).toEqual([]);
  });

  it("names the numbers a result was run with, in everyday words in Plain and as the server said in Technical", () => {
    const context: CaseContext = caseContext({
      assumptions: [
        {
          knob: "concurrency",
          label: "Concurrent actors",
          value: 12,
          phrase: "12 at once",
          source: "visitor",
        },
        {
          knob: "load_multiplier",
          label: "Load",
          value: 3,
          phrase: "3x load",
          source: "visitor",
        },
      ],
    });
    const result = {
      assumptions: { concurrency: 12, load_multiplier: 3, odd_knob: 5 },
    } as unknown as TestResult;
    expect(assumedWords(result, context, "technical")).toEqual([
      "12 at once",
      "3x load",
      "odd_knob 5",
    ]);
    expect(assumedWords(result, context, "plain")).toEqual([
      "12 at once",
      "3 times the usual rush",
      "odd knob 5",
    ]);
    expect(assumptionPhrase("workers", 800, undefined, "plain")).toBe(
      "800 payment workers",
    );
    expect(assumptionPhrase("workers", 800, "800 workers", "technical")).toBe(
      "800 workers",
    );
  });

  it("says what is wrong with a number without the number's name", () => {
    const whole = offer({ integer: true });
    const read = (text: string, from = whole) => {
      const result = readAssumption(from, text, "plain");
      return result.kind === "problem" ? result.problem : "a value";
    };
    expect(read("800.5")).toBe("Use a whole number, with no decimal point.");
    expect(read("100")).toBe("Use a number from 250 to 4,000.");
    expect(read("abc")).toBe("Write a plain number, like 1000 or 1.5.");
    expect(readAssumption(whole, "800", "plain")).toEqual({
      kind: "value",
      value: 800,
    });
    expect(
      assumptionsProblem(withOffers(whole), { workers: "9" }, "plain"),
    ).toBe("Use a number from 250 to 4,000.");
    expect(assumptionsProblem(withOffers(whole), { workers: "9" })).toBe(
      "Payment workers is 250 to 4,000.",
    );
  });

  it("gives a plain title to the test a number changes, and leaves out one it cannot name", () => {
    const planned = [
      {
        id: "ZZ-NEW-TEST",
        failure_class: "race",
        description: "a new kind of check.",
      },
    ];
    expect(testTitle("TK-DUP-ALLOCATION", [], "plain")).toBe(
      "Two people book the last seat",
    );
    expect(testTitle("ZZ-NEW-TEST", planned, "plain")).toBe(
      "A new kind of check.",
    );
    expect(testTitle("ZZ-OTHER-TEST", planned, "plain")).toBe("");
    expect(testTitle("TK-DUP-ALLOCATION", [], "technical")).toBe(
      "TK-DUP-ALLOCATION",
    );
  });
});

describe("what a refusal of a reading is, and what helps", () => {
  it.each([
    ["the server did not answer", new ApiError(0, "x"), "offline"],
    [
      "an hour's limit",
      new ApiError(429, "x", "case_hourly_limit", 1800),
      "limit",
    ],
    [
      "a day's limit of readings by an AI",
      new ApiError(429, "x", "case_daily_limit", 40000),
      "switch",
    ],
    [
      "an hour's limit of real runs",
      new ApiError(429, "x", "real_hourly_limit"),
      "switch",
    ],
    ["the shared budget", new ApiError(429, "x", "real_budget_used"), "switch"],
    [
      "an AI service that is not offered",
      new ApiError(400, "x", "provider_disabled"),
      "switch",
    ],
    [
      "an AI service that rate limits",
      new ApiError(429, "The Gemini request limit is reached"),
      "switch",
    ],
    [
      "no key for the AI",
      new ApiError(503, "No GEMINI_API_KEY is set"),
      "switch",
    ],
    ["too many requests", new ApiError(429, "x", "rate_limited", 20), "wait"],
    ["a full queue", new ApiError(503, "x", "busy", 30), "wait"],
    ["a restart", new ApiError(503, "x", "unavailable", 5), "wait"],
    ["a reading that ran out", new ApiError(410, "x", "case_gone"), "expired"],
    ["a text the server refuses", new ApiError(422, "x"), "text"],
    [
      "a request that is too large",
      new ApiError(413, "x", "body_too_large"),
      "text",
    ],
    ["a server error", new ApiError(500, "x"), "other"],
    ["something that is not a refusal", new Error("boom"), "other"],
  ])("sorts %s into the one kind of help it needs", (_name, error, kind) => {
    expect(problemKind(error)).toBe(kind);
  });

  it("says whether anything was lost, and leaves out what the page's account already said", () => {
    expect(lostLine("wait", "The line is full.")).toBe(
      "Nothing was lost. Your text is still in the box.",
    );
    expect(lostLine("wait", "The line is full. Nothing was lost.")).toBe(
      "Your text is still in the box.",
    );
    expect(lostLine("limit", "Your text is still in the box.")).toBe(
      "Nothing was lost.",
    );
    expect(
      lostLine("other", "Nothing was lost. Your text is still in the box."),
    ).toBe("");
  });

  it("never says nothing was lost when a reading ran out and its answers are gone", () => {
    for (const said of [
      "",
      "Nothing was lost.",
      "Your text is still in the box.",
    ])
      expect(lostLine("expired", said)).not.toMatch(/nothing was lost/i);
    expect(lostLine("expired", "")).toBe(
      "Your text is still in the box. The old reading ran out, so its questions and answers are gone.",
    );
    expect(lostLine("expired", "Your text is still in the box.")).toBe(
      "The old reading ran out, so its questions and answers are gone.",
    );
  });
});

describe("what the server's own lists say, and what this page says of them", () => {
  it("has plain words for every kind of problem the server can name, and for no other", () => {
    const literal = /FailureClass = Literal\[([^\]]+)\]/.exec(
      python("tailgate/cases/models.py"),
    );
    const named = quoted(literal?.[1] ?? "");
    expect(named.length).toBeGreaterThanOrEqual(6);
    expect(Object.keys(KIND_COPY).sort()).toEqual([...named].sort());
    for (const { name, meaning } of Object.values(KIND_COPY))
      expect(bannedIn([name, meaning]), name).toEqual([]);
  });

  it("has plain words for every number a case may restate, and for no other", () => {
    const ids = [
      ...python("tailgate/verifier/knobs.py").matchAll(/id="([a-z_]+)"/g),
    ].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(KNOB_COPY).sort()).toEqual([...ids].sort());
  });

  it("rewrites each line the fixed keyword list writes in the builders' words, and the list has no other", () => {
    const keywords = python("tailgate/cases/keywords.py");
    for (const line of Object.keys(KEYWORD_LINES))
      expect(keywords, line).toContain(line);
    const block = (name: string) =>
      quoted(
        new RegExp(`${name} = \\[([\\s\\S]*?)\\n\\]`).exec(keywords)?.[1] ?? "",
      );
    const written = [
      ...block("UNKNOWNS"),
      ...block("CANNOT_TEST"),
      ...[...keywords.matchAll(/signal\(\s*"([^"]+)"/g)].map((m) => m[1]),
      ...[...keywords.matchAll(/question="([^"]+)"/g)].map((m) => m[1]),
    ];
    expect(written.length).toBeGreaterThan(20);
    const unmapped = written.filter(
      (line) => bannedIn([line]).length > 0 && !(line in KEYWORD_LINES),
    );
    expect(unmapped).toEqual([]);
    expect(
      keywordLine("Your actual code, configuration and dependencies.", "plain"),
    ).toBe("Your actual code, configuration and dependencies.");
    const mapped = Object.keys(KEYWORD_LINES)[0];
    expect(keywordLine(mapped, "plain")).toBe(KEYWORD_LINES[mapped]);
    expect(keywordLine(mapped, "technical")).toBe(mapped);
    expect(bannedIn(Object.values(KEYWORD_LINES))).toEqual([]);
  });

  it("recognises each reason the server gives for answering with the keyword list", () => {
    const analyst = python("tailgate/agents/analyst.py");
    const note = (name: string) =>
      new RegExp(`${name} = \\(?\\s*"([^"]+)"`).exec(analyst)?.[1] ?? "";
    expect(fallbackReason(note("WAS_INVALID"))).toBe("invalid");
    expect(fallbackReason(note("WAS_PAUSED"))).toBe("paused");
    expect(fallbackReason(note("WAS_SLOW"))).toBe("slow");
    expect(fallbackReason("A reason that is new")).toBe("other");
    for (const reason of ["WAS_INVALID", "WAS_PAUSED", "WAS_SLOW"])
      expect(fallbackLine(note(reason))).toMatch(
        /fixed keyword list read your case instead\.$/,
      );
    expect(bannedIn([fallbackLine("x")])).toEqual([]);
  });

  it("keeps every sentence of the Plain words below 25 words", () => {
    const sentences = [
      ...Object.values(KIND_COPY).flatMap((kind) => [kind.name, kind.meaning]),
      ...Object.values(KNOB_COPY).flatMap((knob) => [knob.label, knob.meaning]),
      ...Object.values(KEYWORD_LINES),
    ];
    for (const text of sentences)
      expect(longestSentence(text).words, text).toBeLessThanOrEqual(25);
  });
});
