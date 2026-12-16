import { recordedRun } from "../replay";
import type { Domain, RunEvent, RunRecord } from "../types";

// The committed recordings predate some event kinds. These helpers reshape them into what
// the current backend emits, so the UI is tested against both generations of record.

function renumber(events: RunEvent[]): RunEvent[] {
  return events.map((event, sequence) => ({ ...event, sequence }));
}

function event(kind: string, data: Record<string, unknown>): RunEvent {
  return { sequence: 0, kind, timestamp: "2026-12-16T17:00:00+00:00", data };
}

export const BASELINE_PLAN = {
  plan_summary:
    "Baseline: the decision as submitted, with no added countermeasures.",
  countermeasures: [],
  rationale:
    "Tailgate attacks the decision as stated; the Strategist hardens it after failures.",
};

export function baselineRecord(domain: Domain): RunRecord {
  const record = recordedRun(domain);
  record.request = { ...record.request, initial_plan: "baseline", swarm: true };
  record.events = record.events.map((item) =>
    item.kind === "strategy"
      ? { ...item, data: { plan: BASELINE_PLAN, source: "baseline" } }
      : item.kind === "attack"
        ? { ...item, data: { ...item.data, adjustments: [] } }
        : item,
  );
  return record;
}

export function withConvergence(record: RunRecord): RunRecord {
  const events = [...record.events];
  const last = events.map((item) => item.kind).lastIndexOf("regression");
  const round = Number(events[last].data.round);
  const tests = new Set(record.rounds.flatMap((entry) => entry.attack.test_ids))
    .size;
  events.splice(last + 1, 0, event("converged", { round, tests }));
  return { ...record, events: renumber(events) };
}

export function withResume(record: RunRecord, roundsDone: number): RunRecord {
  const events = [...record.events];
  const next = events.findIndex(
    (item) => item.kind === "attack" && item.data.round === roundsDone + 1,
  );
  events.splice(next, 0, event("resumed", { rounds_done: roundsDone }));
  return { ...record, events: renumber(events) };
}

export function withNotes(record: RunRecord, notes: string[]): RunRecord {
  return {
    ...record,
    events: record.events.map((item) =>
      ["attack", "revision"].includes(item.kind)
        ? { ...item, data: { ...item.data, adjustments: notes } }
        : item,
    ),
  };
}

export function withoutSwarm(record: RunRecord): RunRecord {
  return {
    ...record,
    request: { ...record.request, swarm: false },
    events: renumber(record.events.filter((item) => item.kind !== "swarm")),
    rounds: record.rounds.map((entry) => ({ ...entry, consequences: [] })),
  };
}
