import type { MetricRow, Outcome } from "../../types";
import { formatValue, OUTCOME_WORD, shortLabel } from "./metrics";

export type Tone = "emerald" | "slate" | "rose" | "amber";

export interface Segment {
  key: string;
  label: string;
  outcome: Outcome;
  tone: Tone;
  word: string;
  title: string;
  // Each arm's mean as the server computed it, and its share of the larger mean for the paired
  // bars; a mean that was not measured is the literal TBD and has no bar.
  off: ArmBar;
  on: ArmBar;
}

export interface ArmBar {
  text: string;
  share: number | null;
}

const TONE: Record<Outcome, Tone> = {
  better: "emerald",
  equal: "slate",
  worse: "rose",
  unmeasurable: "amber",
};

function barsOf(row: MetricRow): { off: ArmBar; on: ArmBar } {
  const top = Math.max(row.off.mean ?? 0, row.on.mean ?? 0);
  const bar = (mean: number | null): ArmBar => ({
    text: formatValue(row.key, mean),
    share: mean === null ? null : top > 0 ? mean / top : 0,
  });
  return { off: bar(row.off.mean), on: bar(row.on.mean) };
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
        ? "not measurable"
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
