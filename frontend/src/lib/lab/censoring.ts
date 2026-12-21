import { LAB } from "../../copy/lab";
import { fill } from "../../copy/template";
import { getView, type ViewMode } from "../../copy/view";
import type { Analysis } from "../../types";
import { significant } from "./significant";

// A repetition with no number did not finish. That is a measured outcome, not a missing value: the
// run ended and what happened is known. It is said in counts and words, never averaged and never
// imputed. tailgate/censoring.py writes the same sentences, and both are tested against the
// published values.
type Values = readonly (number | null)[];

export const finishedOf = (values: Values): number[] =>
  values.filter((value): value is number => value !== null);

// The middle of the numbers that exist; two middle ones are averaged.
export function medianOf(numbers: readonly number[]): number | null {
  if (numbers.length === 0) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

// "3 of 5 finished"
export const finishedCount = (values: Values) =>
  `${finishedOf(values).length} of ${values.length} finished`;

// "0 of 5 finished", or "3 of 5 finished, median 3" over the repetitions that did. The Plain view
// says "the middle one was 3".
export function finishedShort(
  values: Values,
  view: ViewMode = getView(),
): string {
  const median = medianOf(finishedOf(values));
  return median === null
    ? finishedCount(values)
    : `${finishedCount(values)}, ${fill(LAB[view].censoring.middle, { middle: significant(median) })}`;
}

export const hasCensored = (values: Values) =>
  values.some((value) => value === null);

export const anyCensored = (analysis: Analysis) =>
  [...analysis.metrics, ...analysis.exploratory].some(
    (row) => hasCensored(row.off.values) || hasCensored(row.on.values),
  );

// The metric key: said once here, and shown wherever a dash stands for a repetition.
export const CENSORING_KEY = LAB.technical.censoring.key;

export const censoringKey = (view: ViewMode = getView()): string =>
  LAB[view].censoring.key;
