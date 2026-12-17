import type { MetricRow, Outcome } from "../../types";
import { OUTCOME_WORD, shortLabel } from "./metrics";

export type Tone = "emerald" | "slate" | "rose" | "amber";

export interface Segment {
  key: string;
  label: string;
  outcome: Outcome;
  tone: Tone;
  word: string;
  title: string;
}

const TONE: Record<Outcome, Tone> = {
  better: "emerald",
  equal: "slate",
  worse: "rose",
  unmeasurable: "amber",
};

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
  }));
}

// The static page has no server to re-check the hash, so it does not claim one does.
export function preregistrationTip(hash: string, staticPage: boolean): string {
  const lead = `Pre-registered: the protocol was hashed before measuring (SHA-256 ${hash.slice(0, 12)}…)`;
  return staticPage ? `${lead}.` : `${lead}, and the server checks it.`;
}
