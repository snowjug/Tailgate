import { LAB, MEASURES } from "../../copy/lab";
import { getView, type ViewMode } from "../../copy/view";
import type { Arm, Direction, Outcome } from "../../types";
import { finishedShort } from "./censoring";
import { significant } from "./significant";

// The seven registered metrics in the order of the pre-registration. The exploratory ones follow
// them in what the server publishes.
export const REGISTERED = [
  "known_failure_modes",
  "failure_detection_rate",
  "repeated_failed_approaches",
  "valid_executable_tests",
  "regression_tests_passed",
  "rounds_required",
  "cross_domain_transfer",
] as const;

// Technical: one or two words, the full name is in the tooltip and in the data drawer. Plain: a name
// a stranger understands. A metric the server adds later falls back to its own label.
export function shortLabel(
  key: string,
  serverLabel: string,
  view: ViewMode = getView(),
): string {
  const copy = MEASURES[key];
  const named =
    copy && (view === "plain" ? copy.plain.name : copy.technical.short);
  return named ?? serverLabel.replace(/\s*\(exploratory\)\s*$/i, "");
}

const RATES = new Set(["failure_detection_rate"]);

// A repetition that has no number is a dash, never a guess.
export const NO_VALUE = "—";

// What a screen reader says for the dash: only Rounds required has repetitions that did not finish.
export const noValueWord = (key: string) =>
  key === "rounds_required" ? "did not finish" : "no value";

export function formatValue(key: string, value: number | null): string {
  if (value === null) return NO_VALUE;
  return RATES.has(key) ? `${significant(value * 100)}%` : significant(value);
}

// A difference of two rates is in percentage points, not a relative change.
export function formatSigned(
  key: string,
  value: number | null,
  view: ViewMode = getView(),
): string {
  if (value === null) return NO_VALUE;
  const size = Math.abs(value);
  const text = RATES.has(key)
    ? `${significant(size * 100)} ${LAB[view].data.unit.points}`
    : significant(size);
  if (value === 0) return text;
  return `${value > 0 ? "+" : "−"}${text}`;
}

// The sign test has no p-value when no pair could be compared.
export function formatP(value: number | null): string {
  return value === null ? "undefined" : significant(value);
}

// An arm's mean; a mean is taken only when every repetition has a value, so an arm with a
// repetition that did not finish is said as how many did.
export function formatArm(
  key: string,
  arm: Arm,
  view: ViewMode = getView(),
): string {
  return arm.mean === null
    ? finishedShort(arm.values, view)
    : formatValue(key, arm.mean);
}

export const outcomeWord = (
  outcome: Outcome,
  view: ViewMode = getView(),
): string => LAB[view].outcome[outcome].word;

// "More is better." in Plain, "Higher is better." in Technical.
export const directionSentence = (
  direction: Direction,
  view: ViewMode = getView(),
): string => LAB[view].direction[direction].sentence;

// The lower-case form without the full stop, for a heading's small print.
export const directionNote = (
  direction: Direction,
  view: ViewMode = getView(),
): string => LAB[view].direction[direction].note;
