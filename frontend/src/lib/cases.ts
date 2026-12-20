import type {
  AnalysisSource,
  AssumptionOffer,
  CaseAnalysis,
  CaseContext,
  CasesHealth,
  Decision,
  Fit,
  Health,
  Provider,
  TestResult,
} from "../types";
import { decisionFor } from "./scenarios";

// Your own case. The words of the three evidence levels are named here, once, and used by the
// card, the report, its Markdown export and the docs (docs/ARCHITECTURE.md quotes the same lines).
export const LEVELS = {
  proved: {
    word: "PROVED",
    meaning:
      "The Verifier executed it in a simulator; the numbers come from that execution.",
  },
  mapped: {
    word: "MAPPED",
    meaning:
      "The case's failure class matches one proved in the closest simulator: it shows how that class behaves there, not how your system behaves.",
  },
  hypothetical: {
    word: "HYPOTHETICAL",
    meaning:
      "Model reasoning that was not executed. It carries no numbers and is never stored in memory.",
  },
} as const;

export type Level = keyof typeof LEVELS;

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

// Why the gate cannot be used now, in one line, or "" when it can.
export function caseBlock(
  health: Health | null,
  connection: "checking" | "ready" | "offline" | "static",
): string {
  if (connection === "static")
    return "Needs the live site: the replay has no model to read it.";
  if (connection === "checking") return "Checking the backend…";
  if (connection !== "ready" || !health)
    return "Needs the backend, which is not reached.";
  if (!health.cases) return "This server predates your own case.";
  if (!health.cases.available) return "Closed on this server for now.";
  return "";
}

export function textProblem(text: string, limits: CasesHealth): string {
  const length = text.trim().length;
  if (length < limits.text_min)
    return `${limits.text_min - length} more characters, at least ${limits.text_min}.`;
  if (length > limits.text_max)
    return `${length - limits.text_max} characters too many, at most ${limits.text_max}.`;
  return "";
}

// Where the text goes, said next to Analyze: the case is sent to the model (or stays here for the
// scripted agents), and Hindsight only ever stores what the Verifier proved.
export function casePrivacy(health: Health | null, provider: Provider): string {
  const days = health?.limits?.retention_days;
  const sentTo =
    provider === "scripted"
      ? `The case stays on this server${days ? ` and is kept ${days} days` : ""}`
      : `The case is sent to ${provider === "gemini" ? "Google Gemini" : "Groq"}${days ? ` and kept ${days} days` : ""}`;
  return `${sentTo}, and Hindsight stores only verified lessons, never the text.`;
}

export const SKIP_NOTE =
  "The questions are asked once, and every answer is optional. Nothing is searched on the web.";

export const FIT_WORDS: Record<Fit, string> = {
  strong: "Every failure class named for your case has a test in this world.",
  partial:
    "At least half of the failure classes named for your case have a test here.",
  weak: "Few or none of the failure classes named for your case have a test here.",
};

// What running the closest simulator anyway means, said on the card when the fit is weak.
export const WEAK_FIT_NOTE =
  "No simulator fits well. The run attacks the closest world and proves how its failures behave there, not how your system behaves.";

export function sourceLine(source: AnalysisSource, model: string): string {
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
): string {
  if (provider === "scripted")
    return "No model requests: the scripted agents are free. Both runs it twice.";
  const each = health?.limits?.real_run_requests ?? 10;
  const read = readingRequests
    ? `Reading your case took ${readingRequests} request${readingRequests === 1 ? "" : "s"}. `
    : "";
  return `${read}The run takes up to about ${each} more; Both costs double.`;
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

// -- The assumptions a visitor may change ------------------------------------------------------------
// The numbers a simulator was built with (tailgate/verifier/knobs.py) that a case may restate. The
// server offers each one with its default and its range and enforces both; this page only reads what
// was typed, says what is wrong with it, and sends the values that differ from the defaults.

export const ASSUMPTIONS_NOTE =
  "Each number you state is run as stated, inside the range shown, and the report says so next to the result. Leave a box empty to keep the simulator's own default.";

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
): AssumptionRead {
  const typed = text.trim();
  if (typed === "") return { kind: "default" };
  if (!PLAIN_NUMBER.test(typed))
    return {
      kind: "problem",
      problem: "Write a plain number, like 1000 or 1.5.",
    };
  const value = Number(typed);
  if (offer.integer && !Number.isInteger(value))
    return {
      kind: "problem",
      problem: `${offer.label} must be a whole number.`,
    };
  if (value < offer.minimum || value > offer.maximum)
    return {
      kind: "problem",
      problem: `${offer.label} is ${numberWords(offer.minimum)} to ${numberWords(offer.maximum)}.`,
    };
  return { kind: "value", value };
}

export type AssumptionSource = "default" | "suggested" | "visitor";

export const ASSUMPTION_SOURCE_WORDS: Record<AssumptionSource, string> = {
  default: "Default",
  suggested: "Suggested from your case",
  visitor: "Set by you",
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
): string {
  for (const offer of offersOf(analysis)) {
    const read = readAssumption(offer, values[offer.knob] ?? "");
    if (read.kind === "problem") return read.problem;
  }
  return "";
}

// The numbers a result was executed under, in the words the server gave each one ("3x load"). A
// result at the defaults has none.
export function assumedWords(
  result: TestResult | null,
  context: CaseContext,
): string[] {
  return Object.entries(result?.assumptions ?? {}).map(
    ([knob, value]) =>
      context.assumptions?.find(
        (item) => item.knob === knob && item.value === value,
      )?.phrase ?? `${knob} ${value}`,
  );
}
