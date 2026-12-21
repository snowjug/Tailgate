import { ApiError } from "../api";
import {
  ASSUMPTIONS,
  CONFIDENCE_COPY,
  FALLBACK_COPY,
  FIT_COPY,
  KEYWORD_LINES,
  KIND_COPY,
  KNOB_COPY,
  KNOB_FACTS,
  KNOB_PROBLEMS,
  LEVEL_COPY,
  QUESTIONS,
  SOURCE_COPY,
  costLine as costWords,
  lengthProblem,
  privacyLine,
  type FallbackReason,
  type Level,
  type ProblemKind,
} from "../copy/cases";
import { wordsFor } from "../copy/words";
import { getView, type ViewMode } from "../copy/view";
import type {
  AnalysisSource,
  AssumptionOffer,
  CaseAnalysis,
  CaseClass,
  CaseContext,
  CasePlan,
  CasesHealth,
  CaseTest,
  Confidence,
  Decision,
  Fit,
  Health,
  Provider,
  TestResult,
} from "../types";
import { failureClassLabel, sentence } from "./labels";
import type { FriendlyError } from "./errors";
import { decisionFor } from "./scenarios";

// Your own case. The words of the three evidence levels are named once, in copy/cases.ts, and used
// by the card, the report, its Markdown export and the docs (docs/ARCHITECTURE.md quotes the same
// lines). These are the Technical words: the Plain view asks for its own through `view`.
export const LEVELS = LEVEL_COPY.technical;
export type { Level, ProblemKind };

// What the server says a case may be, with the numbers it enforces as the fallback.
export const CASE_DEFAULTS: CasesHealth = {
  available: true,
  text_min: 40,
  text_max: 4000,
  questions_max: 5,
  answer_max: 160,
  expires_minutes: 60,
};

export function caseLimits(health: Health | null): CasesHealth {
  return health?.cases ?? CASE_DEFAULTS;
}

const BLOCKS: Record<
  ViewMode,
  {
    replay: string;
    checking: string;
    offline: string;
    old: string;
    closed: string;
  }
> = {
  plain: {
    replay:
      "Your own situation needs the live site. This page only plays saved copies.",
    checking: "Checking what the server can do…",
    offline: "Your own situation needs the server.",
    old: "This server cannot read your own situation yet.",
    closed: "Reading your own situation is closed on this server for now.",
  },
  technical: {
    replay: "Needs the live site: the replay has no model to read it.",
    checking: "Checking the backend…",
    offline: "Needs the backend, which is not reached.",
    old: "This server predates your own case.",
    closed: "Closed on this server for now.",
  },
};

// Why the gate cannot be used now, in one line, or "" when it can.
export function caseBlock(
  health: Health | null,
  connection: "checking" | "ready" | "offline" | "static",
  view: ViewMode = getView(),
): string {
  const say = BLOCKS[view];
  if (connection === "static") return say.replay;
  if (connection === "checking") return say.checking;
  if (connection !== "ready" || !health) return say.offline;
  if (!health.cases) return say.old;
  if (!health.cases.available) return say.closed;
  return "";
}

export function textProblem(
  text: string,
  limits: CasesHealth,
  view: ViewMode = getView(),
): string {
  return lengthProblem(
    view,
    text.trim().length,
    limits.text_min,
    limits.text_max,
  );
}

// Where the text goes, said next to Analyze: the case is sent to the model (or stays here for the
// scripted agents), and Hindsight only ever stores what the Verifier proved.
export function casePrivacy(
  health: Health | null,
  provider: Provider,
  view: ViewMode = getView(),
): string {
  return privacyLine(view, provider, health?.limits?.retention_days);
}

export const SKIP_NOTE = QUESTIONS.technical.lead;

export const FIT_WORDS: Record<Fit, string> = {
  strong: FIT_COPY.technical.strong.meaning,
  partial: FIT_COPY.technical.partial.meaning,
  weak: FIT_COPY.technical.weak.meaning,
};

// What running the closest simulator anyway means, said on the card when the fit is weak.
export const WEAK_FIT_NOTE =
  "No simulator fits well. The run attacks the closest world and proves how its failures behave there, not how your system behaves.";

export function sourceLine(
  source: AnalysisSource,
  model: string,
  view: ViewMode = getView(),
): string {
  if (view === "plain") return SOURCE_COPY.plain[source].sentence;
  if (source === "scripted")
    return "SCRIPTED: the keyword table read the case, no model";
  if (source === "fallback")
    return "KEYWORD FALLBACK: no model answer could be used";
  return `Read by ${model}; the model's words are labelled as its own`;
}

// The cost of the run the card offers, in the units the server measured: the most model requests
// any recorded real run spent (`limits.real_run_requests`).
export function costLine(
  health: Health | null,
  provider: Provider,
  readingRequests: number,
  view: ViewMode = getView(),
): string {
  return costWords(
    view,
    provider,
    readingRequests,
    health?.limits?.real_run_requests ?? 10,
  );
}

export function expiresInMinutes(analysis: CaseAnalysis, now: number): number {
  return Math.max(
    0,
    Math.round((Date.parse(analysis.expires_at) - now) / 60_000),
  );
}

// The decision this page hands to the run session. The server builds the real one from the stored
// analysis; this one only labels the chapter while the run is admitted, and is what Retry resends.
export function decisionForCase(
  analysis: CaseAnalysis,
  answers: { id: string; answer: string }[],
  memory: boolean,
  assumptions: Record<string, number> = {},
): Decision {
  return decisionFor(analysis.plan.world, {
    decision: analysis.restatement,
    provider: analysis.provider,
    memory,
    ...(analysis.provider !== "scripted" ? { swarm: false } : {}),
    case: {
      analysis_id: analysis.id,
      answers,
      ...(Object.keys(assumptions).length ? { assumptions } : {}),
    },
  });
}

// "Not sure" is a chip of its own and the same as no answer.
export const NOT_SURE = "Not sure";

// What one question has so far: the chip picked and what was typed. A typed answer wins.
export interface Given {
  chip: string;
  typed: string;
}

export function answerOf(given: Given | undefined): string {
  const typed = given?.typed.trim() ?? "";
  const chip = given?.chip ?? "";
  return typed || (chip === NOT_SURE ? "" : chip);
}

// -- When the case could not be read --------------------------------------------------------------------

// A refusal or a failure as the text box shows it: what the page says about it, and what kind of
// trouble it is.
export interface CaseTrouble {
  error: FriendlyError;
  kind: ProblemKind;
}

// What kind of trouble a refusal or a failure is, so that its panel offers the one thing that helps:
// wait and try again, pick a ready-made situation, use the fixed script, read again, fix the text.
export function problemKind(error: unknown): ProblemKind {
  if (!(error instanceof ApiError)) return "other";
  if (error.status === 0) return "offline";
  switch (error.code) {
    case "case_gone":
      return "expired";
    case "case_hourly_limit":
      return "limit";
    case "case_daily_limit":
    case "real_hourly_limit":
    case "real_daily_limit":
    case "real_budget_used":
    case "provider_disabled":
      return "switch";
    case "rate_limited":
    case "busy":
    case "unavailable":
    case "too_many_attempts":
    case "scripted_hourly_limit":
      return "wait";
    case "body_too_large":
      return "text";
  }
  if (/(GEMINI|GROQ)_API_KEY/.test(error.message) || error.status === 429)
    return "switch";
  if (error.status === 413 || error.status === 422) return "text";
  return "other";
}

// Why the keyword list answered, from the server's sentence (it has three; any other is "other").
export function fallbackReason(note: string): FallbackReason {
  if (/did not pass the checks/.test(note)) return "invalid";
  if (/request limit was reached/.test(note)) return "paused";
  if (/could not be reached in time/.test(note)) return "slow";
  return "other";
}

// The sentence the card says when the keyword list answered instead of an AI.
export const fallbackLine = (note: string): string =>
  FALLBACK_COPY[fallbackReason(note)];

// A line the fixed keyword list wrote, in everyday words when the server's words are the builders'.
export function keywordLine(line: string, view: ViewMode = getView()): string {
  return view === "plain" ? (KEYWORD_LINES[line] ?? line) : line;
}

// -- How close a match, the kinds of problem and the situations to be tried ---------------------------

interface Reading {
  classes: CaseClass[];
  plan: CasePlan;
}

export interface FitReading {
  fit: Fit;
  word: string;
  meaning: string;
  // How many of the kinds of problem named for the case have a test in the world, of how many.
  covered: number;
  named: number;
  // The AI said more than the tests can back, so the match was lowered; its word, or "".
  loweredFrom: string;
}

export function fitOf(source: Reading, view: ViewMode = getView()): FitReading {
  const { plan } = source;
  const lowered = plan.analyst_fit !== plan.fit;
  return {
    fit: plan.fit,
    word: FIT_COPY[view][plan.fit].word,
    meaning: FIT_COPY[view][plan.fit].meaning,
    covered: plan.covers.length,
    named: source.classes.length,
    loweredFrom: lowered
      ? FIT_COPY[view][plan.analyst_fit].word.toLowerCase()
      : "",
  };
}

// The name of a kind of problem: plain words, or the catalog's own label in the Technical view.
export function kindName(
  failureClass: string,
  view: ViewMode = getView(),
): string {
  return view === "plain"
    ? (KIND_COPY[failureClass]?.name ?? failureClassLabel(failureClass))
    : failureClassLabel(failureClass);
}

export const kindMeaning = (failureClass: string): string =>
  KIND_COPY[failureClass]?.meaning ?? "";

export const confidenceWords = (
  confidence: Confidence,
  view: ViewMode = getView(),
): string => (view === "plain" ? CONFIDENCE_COPY[confidence] : confidence);

export interface Situation {
  id: string;
  title: string;
  // The plain rule of the test, or "" when the test is not one the copy knows.
  rule: string;
}

// A test of the catalog in everyday words: its title and rule, or the sentence the data has.
export function situationOf(
  test: { id: string; description?: string },
  view: ViewMode = getView(),
): Situation {
  const copy = wordsFor(view).test(test.id);
  if (view === "technical")
    return { id: test.id, title: test.id, rule: test.description ?? "" };
  return copy.known
    ? { id: test.id, title: copy.title, rule: copy.rule }
    : { id: test.id, title: sentence(test.description ?? ""), rule: "" };
}

export const situationsOf = (
  tests: CaseTest[],
  view: ViewMode = getView(),
): Situation[] => tests.map((test) => situationOf(test, view));

export interface KindRow {
  failureClass: string;
  name: string;
  meaning: string;
  confidence: Confidence;
  // What the AI (or the keyword list) said about it, in its own words.
  reason: string;
  tests: Situation[];
}

// Each kind of problem named for the case, and the tests of the world that cover it.
export function kindsOf(
  source: Reading,
  view: ViewMode = getView(),
): KindRow[] {
  return source.classes.map((hint) => ({
    failureClass: hint.failure_class,
    name: kindName(hint.failure_class, view),
    meaning: kindMeaning(hint.failure_class),
    confidence: hint.confidence,
    reason: hint.reason,
    tests: source.plan.tests
      .filter((test) => test.failure_class === hint.failure_class)
      .map((test) => situationOf(test, view)),
  }));
}

// -- The assumptions a visitor may change ------------------------------------------------------------
// The numbers a simulator was built with (tailgate/verifier/knobs.py) that a case may restate. The
// server offers each one with its default and its range and enforces both; this page only reads what
// was typed, says what is wrong with it, and sends the values that differ from the defaults.

export const ASSUMPTIONS_NOTE = ASSUMPTIONS.technical.note;

// A number as a person writes it, and as the server writes it in its refusals: 3, 1.5, 1,000.
export const numberWords = (value: number): string =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(value);

export const offersOf = (analysis: CaseAnalysis): AssumptionOffer[] =>
  analysis.assumptions ?? [];

// What each box starts with: the analyst's proposal where it made one, nothing otherwise.
export function suggestedValues(
  analysis: CaseAnalysis,
): Record<string, string> {
  const start: Record<string, string> = {};
  for (const offer of offersOf(analysis))
    if (offer.suggested !== null) start[offer.knob] = String(offer.suggested);
  return start;
}

export type AssumptionRead =
  | { kind: "default" }
  | { kind: "value"; value: number }
  | { kind: "problem"; problem: string };

const PLAIN_NUMBER = /^\d+(\.\d+)?$/;

export function readAssumption(
  offer: AssumptionOffer,
  text: string,
  view: ViewMode = getView(),
): AssumptionRead {
  const typed = text.trim();
  const plain = view === "plain";
  if (typed === "") return { kind: "default" };
  if (!PLAIN_NUMBER.test(typed))
    return {
      kind: "problem",
      problem: KNOB_PROBLEMS.notNumber,
    };
  const value = Number(typed);
  if (offer.integer && !Number.isInteger(value))
    return {
      kind: "problem",
      problem: plain
        ? KNOB_PROBLEMS.whole
        : `${offer.label} must be a whole number.`,
    };
  if (value < offer.minimum || value > offer.maximum)
    return {
      kind: "problem",
      problem: plain
        ? KNOB_PROBLEMS.range(
            numberWords(offer.minimum),
            numberWords(offer.maximum),
          )
        : `${offer.label} is ${numberWords(offer.minimum)} to ${numberWords(offer.maximum)}.`,
    };
  return { kind: "value", value };
}

export type AssumptionSource = "default" | "suggested" | "visitor";

export const ASSUMPTION_SOURCE_WORDS: Record<AssumptionSource, string> = {
  default: ASSUMPTIONS.technical.default,
  suggested: ASSUMPTIONS.technical.suggested,
  visitor: ASSUMPTIONS.technical.visitor,
};

// Where the value in a box would come from: nothing typed is the default; the analyst's number left
// as it was is its suggestion; anything else is the visitor's own.
export function assumptionSource(
  offer: AssumptionOffer,
  text: string,
): AssumptionSource {
  const read = readAssumption(offer, text);
  if (read.kind === "default") return "default";
  if (
    read.kind === "value" &&
    offer.suggested !== null &&
    read.value === offer.suggested
  )
    return "suggested";
  return "visitor";
}

// The values a run is started with: each box that holds a number inside its range.
export function assumptionsToSend(
  analysis: CaseAnalysis,
  values: Record<string, string>,
): Record<string, number> {
  const chosen: Record<string, number> = {};
  for (const offer of offersOf(analysis)) {
    const read = readAssumption(offer, values[offer.knob] ?? "");
    if (read.kind === "value") chosen[offer.knob] = read.value;
  }
  return chosen;
}

// The first thing wrong with what was typed, or "" when every box is empty or a number in range.
export function assumptionsProblem(
  analysis: CaseAnalysis,
  values: Record<string, string>,
  view: ViewMode = getView(),
): string {
  for (const offer of offersOf(analysis)) {
    const read = readAssumption(offer, values[offer.knob] ?? "", view);
    if (read.kind === "problem") return read.problem;
  }
  return "";
}

export interface KnobReading {
  label: string;
  unit: string;
  meaning: string;
  // What the empty box says: the practice world's own number, or the range it draws one from.
  placeholder: string;
  // The simulator's own number, in a sentence.
  ownNumber: string;
}

// A number of the practice world in everyday words. A number this copy does not know is said in the
// server's own words, which are the only ones there are for it.
export function knobOf(offer: AssumptionOffer): KnobReading {
  const known = KNOB_COPY[offer.knob];
  const range = /^(\d+(?:\.\d+)?(?: to \d+(?:\.\d+)?)?)\b/.exec(
    offer.default_words,
  )?.[1];
  return {
    label: known?.label ?? offer.label,
    unit: known?.unit ?? "",
    meaning: known?.meaning ?? offer.meaning,
    placeholder:
      offer.default !== null
        ? numberWords(offer.default)
        : (range ?? "its own"),
    ownNumber:
      offer.default !== null
        ? KNOB_FACTS.fixed(numberWords(offer.default))
        : range
          ? KNOB_FACTS.drawn(range)
          : KNOB_FACTS.drawnNoRange,
  };
}

// The title of one of the plan's tests, for the places a number is said to change it. A test that
// is not in the plan and that the copy does not know has no plain title, so it is left out.
export function testTitle(
  id: string,
  tests: CaseTest[],
  view: ViewMode = getView(),
): string {
  if (view === "technical") return id;
  const known = wordsFor("plain").test(id);
  if (known.known) return known.title;
  const planned = tests.find((test) => test.id === id);
  return planned ? sentence(planned.description) : "";
}

// How a result names a number the case set: the phrase the server gave it, or in the Plain view
// the same number in everyday words ("3 times the usual rush").
export function assumptionPhrase(
  knob: string,
  value: number,
  serverPhrase: string | undefined,
  view: ViewMode = getView(),
): string {
  const known = KNOB_COPY[knob];
  if (view === "plain" && known) return known.phrase(numberWords(value));
  return (
    serverPhrase ??
    `${view === "plain" ? knob.replaceAll("_", " ") : knob} ${value}`
  );
}

// The numbers a result was executed under, in the words the server gave each one ("3x load"). A
// result at the defaults has none.
export function assumedWords(
  result: TestResult | null,
  context: CaseContext,
  view: ViewMode = getView(),
): string[] {
  return Object.entries(result?.assumptions ?? {}).map(([knob, value]) =>
    assumptionPhrase(
      knob,
      value,
      context.assumptions?.find(
        (item) => item.knob === knob && item.value === value,
      )?.phrase,
      view,
    ),
  );
}
