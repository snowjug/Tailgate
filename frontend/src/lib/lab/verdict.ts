import type { Arm, MetricRow, Outcome } from "../../types";
import { finishedCount } from "./censoring";
import { formatArm, OUTCOME_WORD, shortLabel } from "./metrics";

export type Tone = "emerald" | "slate" | "rose" | "muted";

export interface Segment {
  key: string;
  label: string;
  outcome: Outcome;
  tone: Tone;
  word: string;
  title: string;
  // Each arm's mean as the server computed it, and its share of the larger mean for the paired
  // bars. An arm with a repetition that did not finish has no mean and so no bar: it is said as
  // how many repetitions finished.
  off: ArmBar;
  on: ArmBar;
}

export interface ArmBar {
  text: string;
  share: number | null;
  // "3 of 5 finished": what a tile without bars shows.
  finished: string;
}

const TONE: Record<Outcome, Tone> = {
  better: "emerald",
  equal: "slate",
  worse: "rose",
  unmeasurable: "muted",
};

function barsOf(row: MetricRow): { off: ArmBar; on: ArmBar } {
  const top = Math.max(row.off.mean ?? 0, row.on.mean ?? 0);
  const bar = (arm: Arm): ArmBar => ({
    text: formatArm(row.key, arm),
    share: arm.mean === null ? null : top > 0 ? arm.mean / top : 0,
    finished: finishedCount(arm.values),
  });
  return { off: bar(row.off), on: bar(row.on) };
}

// One pill per registered metric, coloured by the outcome the server computed.
export function verdictSegments(metrics: MetricRow[]): Segment[] {
  return metrics.map((row) => ({
    key: row.key,
    label: shortLabel(row.key, row.label),
    outcome: row.outcome,
    tone: TONE[row.outcome],
    word: OUTCOME_WORD[row.outcome],
    title: `${row.label}: ${
      row.outcome === "unmeasurable"
        ? "not compared"
        : `Memory ON was ${row.outcome}`
    }`,
    ...barsOf(row),
  }));
}

// The static page has no server to re-check the hash, so it does not claim one does.
export function preregistrationTip(hash: string, staticPage: boolean): string {
  const lead = `Pre-registered: the protocol was hashed before measuring (SHA-256 ${hash.slice(0, 12)}…)`;
  return staticPage ? `${lead}.` : `${lead}, and the server checks it.`;
}
