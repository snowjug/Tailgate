import { ANSWER, LAB } from "../../copy/lab";
import { fill } from "../../copy/template";
import type { Analysis, BenchmarkEntry, Outcome } from "../../types";
import { isIncomplete } from "../evidence";

export const OUTCOMES: readonly Outcome[] = [
  "better",
  "equal",
  "worse",
  "unmeasurable",
];

export interface Tally {
  better: number;
  equal: number;
  worse: number;
  unmeasurable: number;
  total: number;
  notBetter: number;
}

// How many measures went each way, counted from the outcome the server computed for each one. The
// verdict's own counts are the same numbers; counting the rows keeps the answer and the list under
// it from ever disagreeing.
export function tallyOf(analysis: Analysis): Tally {
  const count = (outcome: Outcome) =>
    analysis.metrics.filter((row) => row.outcome === outcome).length;
  const better = count("better");
  const total = analysis.metrics.length;
  return {
    better,
    equal: count("equal"),
    worse: count("worse"),
    unmeasurable: count("unmeasurable"),
    total,
    notBetter: total - better,
  };
}

// The tries that finished, in both ways: the analysis says, and a record with no analysis yet still
// lists the pairs it holds.
export const pairsOf = (entry: BenchmarkEntry): number | null =>
  entry.analysis?.pairs ?? entry.manifest?.pairs.length ?? null;

// The tries that were planned.
export const plannedOf = (entry: BenchmarkEntry): number | null =>
  entry.analysis?.target ?? entry.manifest?.request.repetitions ?? null;

export interface AnswerCount {
  outcome: Outcome;
  count: number;
  label: string;
}

export interface Answer {
  // "waiting": no try has finished, so there is nothing to answer from.
  state: "answer" | "waiting";
  // A test still being measured, or stopped early, says "so far".
  unfinished: boolean;
  tested: string;
  // "The honest answer: Memory was not better on 5 of the 7 measures."
  honest: string;
  // How many went each way; empty when Memory did better on every measure.
  breakdown: string | null;
  counts: AnswerCount[];
  limit: string;
}

function testedLine(
  entry: BenchmarkEntry,
  pairs: number,
  target: number | null,
): string {
  if (target === null || entry.state === "complete")
    return fill(ANSWER.tested, { pairs });
  return fill(
    entry.state === "incomplete" ? ANSWER.testedStopped : ANSWER.testedSoFar,
    { pairs, target },
  );
}

// What the Plain Lab says first: how many times it was tested, and the honest answer, built only
// from what the server computed for each measure. It says "better" only for the measures that were
// better and gives the other counts beside it; a small test is said to be a small test. Null for a
// record that failed its check: there is nothing to answer from.
export function answerOf(entry: BenchmarkEntry): Answer | null {
  const { analysis, manifest } = entry;
  if (entry.state === "invalid" || !manifest) return null;
  const unfinished = isIncomplete(entry.state);
  const pairs = pairsOf(entry);
  const limit = unfinished ? ANSWER.limitSoFar : ANSWER.limit;
  if (!analysis || !pairs)
    return {
      state: "waiting",
      unfinished,
      tested: ANSWER.noTries,
      honest: "",
      breakdown: null,
      counts: [],
      limit,
    };
  const tally = tallyOf(analysis);
  const sentence =
    tally.total === 0
      ? ANSWER.nothing
      : tally.better === tally.total
        ? ANSWER.allBetter
        : tally.better === 0
          ? ANSWER.noneBetter
          : ANSWER.someBetter;
  return {
    state: "answer",
    unfinished,
    tested: testedLine(entry, pairs, plannedOf(entry)),
    honest: fill(unfinished ? ANSWER.honestSoFar : ANSWER.honest, {
      answer: fill(sentence, { ...tally }),
    }),
    breakdown:
      tally.total > 0 && tally.better < tally.total
        ? fill(ANSWER.breakdown, { ...tally })
        : null,
    counts:
      tally.total === 0
        ? []
        : OUTCOMES.map((outcome) => ({
            outcome,
            count: tally[outcome],
            label: LAB.plain.outcome[outcome].count,
          })),
    limit,
  };
}
