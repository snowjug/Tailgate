import { recordedRun } from "./legacy";
import type { Domain, RunEvent, RunRecord, TestResult } from "../types";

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

// A live run the free tier stopped after `roundsDone` rounds: interrupted, and saved.
export function withPause(
  record: RunRecord,
  roundsDone: number,
  waitSeconds: number | null = 3600,
): RunRecord {
  const cut = record.events.findIndex(
    (item) => item.kind === "attack" && item.data.round === roundsDone + 1,
  );
  const paused = event("paused", {
    reason: "quota",
    wait_seconds: waitSeconds,
    message: "Groq daily request limit reached.",
    rounds_done: roundsDone,
  });
  return {
    ...record,
    status: "interrupted",
    rounds: record.rounds.slice(0, roundsDone),
    final_strategy: null,
    final_regression: [],
    report: {},
    events: renumber([...record.events.slice(0, cut), paused]),
  };
}

// The run sleeps `seconds` for the free tier right after the event at `index`.
export function withWait(
  record: RunRecord,
  index: number,
  seconds: number,
): RunRecord {
  const events = [...record.events];
  events.splice(
    index + 1,
    0,
    event("waiting", { seconds, reason: "Groq free-tier limits" }),
  );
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

// The same run, except that a test the first revision was meant to fix still fails when the
// Verifier runs it again: its numbers can improve while the verdict stays a failure.
export function withStillFailing(record: RunRecord, testId: string): RunRecord {
  let changed = false;
  const events = record.events.map((item) => {
    if (changed || item.kind !== "regression") return item;
    const results = (item.data.results as TestResult[]).map((result) =>
      result.test_id === testId ? { ...result, passed: false } : result,
    );
    changed = true;
    return { ...item, data: { ...item.data, results } };
  });
  return { ...record, events };
}

export interface SyntheticOptions {
  rounds: number;
  testsPerRound: number;
  // Every failure's clause, test id and countermeasure get this many extra words.
  longWords?: number;
  memory?: boolean;
  // The last round passes, as in the recordings; otherwise the run ends on a revision.
  finishesClean?: boolean;
}

const words = (count: number, seed: string) =>
  Array.from({ length: count }, (_, index) => `${seed}${index}`).join(" ");

// A run with as many rounds and tests as asked for, every test failing until the last round, so
// layouts can be checked on graphs far larger and wordier than the recordings.
export function syntheticRecord(options: SyntheticOptions): RunRecord {
  const { rounds, testsPerRound, longWords = 0, memory = true } = options;
  const clean = options.finishesClean ?? true;
  const base = recordedRun("ticketing");
  const id = (round: number, index: number) =>
    `TK-SYNTH-${longWords ? "A-VERY-LONG-TEST-IDENTIFIER-" : ""}${round}-${index}`;
  const template = base.events[4].data.result as TestResult;
  const result = (round: number, index: number, passed: boolean) => ({
    ...template,
    test_id: id(round, index),
    failure_class: index % 2 ? "duplicate-event" : "capacity-overload",
    passed,
    violations: passed
      ? []
      : [`${words(longWords || 4, "clause")} limit ${round}`],
    countermeasures: [],
  });
  const events: RunEvent[] = [event("started", { source: "scripted" })];
  if (memory)
    events.push(
      event("recalled", {
        lessons: base.events[1].data.lessons,
        reflection: "",
      }),
    );
  events.push(event("strategy", { plan: BASELINE_PLAN, source: "baseline" }));
  let protections: string[] = [];
  const retained: { experience_id: string; test_id: string }[] = [];
  for (let round = 1; round <= rounds; round++) {
    const passes = clean && round === rounds;
    const tests = Array.from({ length: testsPerRound }, (_, index) =>
      id(round, index),
    );
    events.push(
      event("attack", {
        round,
        attack: { test_ids: tests, hypothesis: "h", rationale: "r" },
      }),
    );
    tests.forEach((_, index) => {
      events.push(
        event("test_result", { round, result: result(round, index, passes) }),
      );
      if (!passes)
        retained.push({
          experience_id: `exp-${round}-${index}`,
          test_id: id(round, index),
        });
    });
    if (!passes) {
      protections = [
        ...protections,
        `${words(longWords || 2, "protection")}_${round}`,
      ];
      events.push(
        event("revision", {
          round,
          plan: { ...BASELINE_PLAN, countermeasures: protections },
        }),
      );
    }
    events.push(
      event("regression", {
        round,
        results: tests.map((_, index) => result(round, index, true)),
      }),
    );
  }
  if (memory)
    for (const stored of retained) events.push(event("retained", stored));
  events.push(event("completed", { status: "completed", report: {} }));
  return {
    ...base,
    id: "synthetic",
    request: {
      ...base.request,
      memory,
      max_rounds: rounds,
      tests_per_round: testsPerRound,
    },
    events: renumber(events),
    retained: retained.map((stored) => stored.experience_id),
  };
}
