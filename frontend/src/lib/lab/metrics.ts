import type { Outcome } from "../../types";

// The seven registered metrics in the order of the pre-registration, then the exploratory ones.
// One or two words each: the full name is in the tooltip and in the data drawer.
const SHORT: Record<string, string> = {
  known_failure_modes: "Failures",
  failure_detection_rate: "Detection",
  repeated_failed_approaches: "Repeats",
  valid_executable_tests: "Valid tests",
  regression_tests_passed: "Regressions",
  rounds_required: "Rounds",
  cross_domain_transfer: "Transfer",
  redundant_selections: "Redundant",
  distinct_tests_selected: "Distinct",
};

export const REGISTERED = [
  "known_failure_modes",
  "failure_detection_rate",
  "repeated_failed_approaches",
  "valid_executable_tests",
  "regression_tests_passed",
  "rounds_required",
  "cross_domain_transfer",
] as const;

// At most three words; a metric the server adds later falls back to its own label.
export function shortLabel(key: string, serverLabel: string): string {
  return SHORT[key] ?? serverLabel.replace(/\s*\(exploratory\)\s*$/i, "");
}

const RATES = new Set(["failure_detection_rate"]);

const significant = (value: number) => String(Number(value.toPrecision(3)));

// A value the server could not measure is the literal TBD, never a guess.
export function formatValue(key: string, value: number | null): string {
  if (value === null) return "TBD";
  return RATES.has(key) ? `${significant(value * 100)}%` : significant(value);
}

// A difference of two rates is in percentage points, not a relative change.
export function formatSigned(key: string, value: number | null): string {
  if (value === null) return "TBD";
  const size = Math.abs(value);
  const text = RATES.has(key)
    ? `${significant(size * 100)} pp`
    : significant(size);
  if (value === 0) return text;
  return `${value > 0 ? "+" : "−"}${text}`;
}

export function formatP(value: number | null): string {
  return value === null ? "TBD" : String(Number(value.toPrecision(3)));
}

export const OUTCOME_WORD: Record<Outcome, string> = {
  better: "Better",
  equal: "Equal",
  worse: "Worse",
  unmeasurable: "TBD",
};
