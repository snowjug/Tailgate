import { evidenceStats, type EvidenceStat } from "./explain";
import type { RoundView, TestRow } from "./runView";

// The one number a round is remembered by, before and after the fix. It is read from the evidence
// of a test the Verifier executed; a round with nothing proved is remembered by how many tests held.
export interface Headline {
  tone: "rose" | "emerald";
  before: string;
  after: string | null;
  // Whether the test passed when the Verifier ran it again after the revision; null until it has.
  // A number that improved is not a fix: the after value is green only when this is true.
  held: boolean | null;
  label: string;
  testId: string | null;
}

const NUMERIC = /^[\d,.]+%?$/;

// The most telling number of a failed test: the first numeric one in the Verifier's evidence.
export function keyStatOf(row: TestRow): EvidenceStat | null {
  if (!row.result || row.result.passed) return null;
  const stats = evidenceStats(row.result, row.rerun, 8);
  return stats.find((item) => NUMERIC.test(item.before)) ?? stats[0] ?? null;
}

export function headlineOf(round: RoundView): Headline | null {
  const failed = round.tests.find((row) => row.result && !row.result.passed);
  const stat = failed ? keyStatOf(failed) : null;
  if (failed && stat)
    return {
      tone: "rose",
      before: stat.before,
      after: stat.after !== null && stat.changed ? stat.after : null,
      held: failed.rerun ? failed.rerun.passed : null,
      label: stat.label,
      testId: failed.testId,
    };
  const ran = round.tests.filter((row) => row.result);
  if (ran.length === 0) return null;
  const held = ran.filter((row) => row.result?.passed).length;
  return {
    tone: held === ran.length ? "emerald" : "rose",
    before: `${held}/${ran.length}`,
    after: null,
    held: null,
    label: "tests held",
    testId: null,
  };
}
