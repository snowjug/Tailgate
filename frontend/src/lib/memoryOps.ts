import type { MemoryOpName, MemorySource, RunEvent } from "../types";
import type { RunView } from "./runView";

export type StepLink =
  | { step: "recalled" }
  | { step: "retained"; testId: string; experienceId: string | null }
  | { step: "setup" };

// One recorded memory call, as the adapter that made it persisted it.
export interface OpRow {
  key: string;
  sequence: number;
  op: MemoryOpName;
  source: MemorySource;
  bank: string;
  tags: string[];
  documentIds: string[];
  results: number | null;
  latencyMs: number;
  ok: boolean;
  error: string | null;
  detail: string;
  query: string;
  at: string;
  link: StepLink | null;
}

export interface OpCount {
  op: MemoryOpName;
  count: number;
  latencyMs: number;
}

export interface OpSummary {
  total: number;
  hindsight: number;
  scripted: number;
  failed: number;
  byOp: OpCount[];
  // Only calls that really went to Hindsight have a latency to add up.
  totalLatencyMs: number;
  slowestMs: number;
}

export type OpsState = "no-run" | "memory-off" | "waiting" | "legacy" | "ready";

export interface StepTarget {
  screen: "arena" | "battle";
  // Suffix of the element id the Arena gives a node (`node-<nodeId>`), when it has one.
  nodeId: string | null;
  label: string;
}

export const OP_ORDER: MemoryOpName[] = [
  "create_bank",
  "recall",
  "reflect",
  "retain",
  "overview",
];

const SOURCES: MemorySource[] = ["hindsight", "scripted"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function linkOf(value: unknown): StepLink | null {
  if (!isRecord(value)) return null;
  if (value.step === "recalled") return { step: "recalled" };
  if (value.step === "setup") return { step: "setup" };
  if (value.step === "retained" && typeof value.test_id === "string")
    return {
      step: "retained",
      testId: value.test_id,
      experienceId:
        typeof value.experience_id === "string" ? value.experience_id : null,
    };
  return null;
}

export function opRowOf(event: RunEvent): OpRow | null {
  if (event.kind !== "memory_op") return null;
  const { data } = event;
  const op = OP_ORDER.find((name) => name === data.op);
  const source = SOURCES.find((name) => name === data.source);
  if (!op || !source || typeof data.latency_ms !== "number") return null;
  return {
    key: `op-${event.sequence}`,
    sequence: event.sequence,
    op,
    source,
    bank: typeof data.bank === "string" ? data.bank : "",
    tags: strings(data.tags),
    documentIds: strings(data.document_ids),
    results: typeof data.results === "number" ? data.results : null,
    latencyMs: data.latency_ms,
    ok: data.ok !== false,
    error: typeof data.error === "string" ? data.error : null,
    detail: typeof data.detail === "string" ? data.detail : "",
    query: typeof data.query === "string" ? data.query : "",
    // `at` is when the call finished; the event timestamp is when it was written down.
    at: typeof data.at === "string" ? data.at : event.timestamp,
    link: linkOf(data.link),
  };
}

// The memory calls a run recorded, in the order they happened. Nothing is derived or filled in.
export function opsOf(events: RunEvent[]): OpRow[] {
  return events
    .flatMap((event) => opRowOf(event) ?? [])
    .sort((a, b) => a.sequence - b.sequence);
}

export function summarize(rows: OpRow[]): OpSummary {
  const byOp = OP_ORDER.flatMap((op) => {
    const mine = rows.filter((row) => row.op === op);
    return mine.length
      ? [
          {
            op,
            count: mine.length,
            latencyMs: mine
              .filter((row) => row.source === "hindsight")
              .reduce((sum, row) => sum + row.latencyMs, 0),
          },
        ]
      : [];
  });
  const real = rows.filter((row) => row.source === "hindsight");
  return {
    total: rows.length,
    hindsight: real.length,
    scripted: rows.length - real.length,
    failed: rows.filter((row) => !row.ok).length,
    byOp,
    totalLatencyMs: real.reduce((sum, row) => sum + row.latencyMs, 0),
    slowestMs: real.reduce(
      (slowest, row) => Math.max(slowest, row.latencyMs),
      0,
    ),
  };
}

// Which message the operations strip owes the viewer, decided only from the run and its rows.
export function opsState(view: RunView | null, rows: OpRow[]): OpsState {
  if (!view) return "no-run";
  if (!view.request.memory) return "memory-off";
  if (rows.length) return "ready";
  return view.phase === "queued" || view.phase === "running"
    ? "waiting"
    : "legacy";
}

// Bar height is proportional to the measured latency; a call that took time never vanishes.
export const TALLEST_BAR = 26;

export function barHeight(
  latencyMs: number,
  slowestMs: number,
  tallest: number,
): number {
  if (latencyMs <= 0 || slowestMs <= 0) return 0;
  return Math.max(2, Math.round((tallest * latencyMs) / slowestMs));
}

// The Arena names its nodes `test-<round>-<test id>`, `memory` and `lesson-<experience id>`.
export function resolveStep(
  link: StepLink | null,
  view: RunView | null,
): StepTarget | null {
  if (!link || !view) return null;
  if (link.step === "recalled")
    return view.recalled
      ? { screen: "arena", nodeId: "memory", label: "Recalled lessons" }
      : null;
  if (link.step === "retained") {
    const round = view.rounds.find((entry) =>
      entry.tests.some((row) => row.testId === link.testId),
    );
    if (round)
      return {
        screen: "arena",
        nodeId: `test-${round.number}-${link.testId}`,
        label: link.testId,
      };
    if (
      link.experienceId &&
      view.retained.some((stored) => stored.experienceId === link.experienceId)
    )
      return {
        screen: "arena",
        nodeId: `lesson-${link.experienceId}`,
        label: "Stored lesson",
      };
  }
  return null;
}
