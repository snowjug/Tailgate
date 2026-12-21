import type {
  CaseContext,
  Consequence,
  Decision,
  Experience,
  Provider,
  RunEvent,
  RunRecord,
  Strategy,
  TestResult,
} from "../types";
import {
  adjustmentsOf,
  attackOf,
  consequenceOf,
  convergedOf,
  messageOf,
  pausedOf,
  planSourceOf,
  recalledOf,
  resultOf,
  resultsOf,
  resumedOf,
  retainedOf,
  roundOf,
  strategyOf,
  waitingOf,
  type Pause,
  type PlanSource,
} from "./events";

export interface TestRow {
  testId: string;
  result: TestResult | null;
  rerun: TestResult | null;
}

export interface RoundView {
  number: number;
  planVersion: number;
  plan: Strategy;
  planSource: PlanSource;
  hypothesis: string;
  rationale: string;
  attackNotes: string[];
  tests: TestRow[];
  consequences: Consequence[];
  revision: Strategy | null;
  revisionNotes: string[];
  added: string[];
  regression: TestResult[] | null;
  resumedAfter: number | null;
}

export type RunPhase =
  "queued" | "running" | "completed" | "failed" | "interrupted";

export interface RunView {
  id: string;
  // When the run was made, as the record says (an ISO time).
  createdAt?: string;
  request: Decision;
  // Your own case: what was read, and the world it was run in. Null for a world picked at the gate.
  case: CaseContext | null;
  source: Provider;
  model: string;
  phase: RunPhase;
  events: RunEvent[];
  opening: Strategy | null;
  openingSource: PlanSource | null;
  openingNotes: string[];
  recalled: {
    lessons: Experience[];
    reflection: string;
    fixes: Record<string, string[]>;
  } | null;
  rounds: RoundView[];
  converged: { round: number; tests: number } | null;
  resumes: number[];
  pendingResume: number | null;
  // The provider's limits stopped this live run; it is saved and can be resumed. Cleared by "resumed".
  paused: Pause | null;
  // Seconds the run is sleeping for the provider's limits right now (the latest wait event).
  waiting: number | null;
  retained: { experienceId: string; testId: string }[];
  // Memory ON, but this server stored nothing for the run: the visitor has no bank of their own.
  readOnly: boolean;
  // Why, when the record says: "assumptions" is a run of the visitor's own numbers.
  readOnlyReason: string | null;
  errors: string[];
  report: RunRecord["report"] | null;
  finalRegression: TestResult[];
  finalPlan: Strategy | null;
  planVersion: number;
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function phaseOf(
  record: RunRecord,
  revealed: number,
  completion: RunEvent | undefined,
): RunPhase {
  if (completion)
    return completion.data.status === "failed" ? "failed" : "completed";
  const drained = revealed >= record.events.length;
  if (drained && ["failed", "interrupted"].includes(record.status))
    return record.status as RunPhase;
  return revealed === 0 && record.status === "queued" ? "queued" : "running";
}

export function deriveRun(
  record: RunRecord | null,
  revealed: number,
): RunView | null {
  if (!record) return null;
  const events = record.events.slice(0, revealed);
  const rounds: RoundView[] = [];
  const retained: RunView["retained"] = [];
  const errors: string[] = [];
  let opening: Strategy | null = null;
  let openingSource: PlanSource | null = null;
  let openingNotes: string[] = [];
  let plan: Strategy | null = null;
  let version = 0;
  let converged: RunView["converged"] = null;
  const resumes: number[] = [];
  let pendingResume: number | null = null;
  let paused: Pause | null = null;
  let waiting: number | null = null;
  let recalled: RunView["recalled"] = null;
  let readOnly = false;
  let readOnlyReason: string | null = null;
  let report: RunView["report"] = null;
  let latestRegression: TestResult[] = [];
  let completion: RunEvent | undefined;

  for (const event of events) {
    const number = roundOf(event);
    const round = rounds.find((entry) => entry.number === number);
    // A wait is over as soon as the run does anything else.
    if (event.kind !== "waiting") waiting = null;
    switch (event.kind) {
      case "waiting":
        waiting = waitingOf(event);
        break;
      case "paused":
        paused = pausedOf(event);
        break;
      case "recalled":
        recalled = recalledOf(event);
        break;
      case "strategy": {
        const strategy = strategyOf(event);
        if (strategy) {
          if (!opening) {
            opening = strategy;
            openingSource = planSourceOf(event);
            openingNotes = adjustmentsOf(event);
          }
          plan = strategy;
          version = Math.max(version, 1);
        }
        break;
      }
      case "attack": {
        const attack = attackOf(event);
        if (attack && number !== null && plan) {
          // A resumed run replays the round it was killed in: the new attempt replaces it.
          const earlier = rounds.findIndex((entry) => entry.number === number);
          if (earlier >= 0) {
            const [stale] = rounds.splice(earlier);
            plan = stale.plan;
            version = stale.planVersion;
          }
          rounds.push({
            number,
            planVersion: version,
            plan,
            planSource: version === 1 ? (openingSource ?? "model") : "model",
            hypothesis: attack.hypothesis,
            rationale: attack.rationale,
            attackNotes: adjustmentsOf(event),
            tests: attack.test_ids.map((testId) => ({
              testId,
              result: null,
              rerun: null,
            })),
            consequences: [],
            revision: null,
            revisionNotes: [],
            added: [],
            regression: null,
            resumedAfter: pendingResume,
          });
          pendingResume = null;
        }
        break;
      }
      case "test_result": {
        const result = resultOf(event);
        if (!result || !round) break;
        const row = round.tests.find(
          (entry) => entry.testId === result.test_id,
        );
        if (row) row.result = result;
        else round.tests.push({ testId: result.test_id, result, rerun: null });
        break;
      }
      case "swarm": {
        const consequence = consequenceOf(event);
        if (consequence && round) round.consequences.push(consequence);
        break;
      }
      case "revision": {
        const revised = strategyOf(event);
        if (revised && round && plan) {
          const before = plan.countermeasures;
          round.revision = revised;
          round.revisionNotes = adjustmentsOf(event);
          round.added = revised.countermeasures.filter(
            (id) => !before.includes(id),
          );
          plan = revised;
          version += 1;
        }
        break;
      }
      case "regression": {
        const results = resultsOf(event);
        latestRegression = results;
        if (!round) break;
        round.regression = results;
        for (const row of round.tests)
          row.rerun =
            results.find((entry) => entry.test_id === row.testId) ?? null;
        break;
      }
      case "memory_readonly":
        readOnly = true;
        readOnlyReason =
          typeof event.data.reason === "string" ? event.data.reason : null;
        break;
      case "retained": {
        const stored = retainedOf(event);
        if (
          stored &&
          !retained.some((entry) => entry.experienceId === stored.experienceId)
        )
          retained.push(stored);
        break;
      }
      case "converged":
        converged = convergedOf(event);
        break;
      case "resumed": {
        const done = resumedOf(event);
        resumes.push(done);
        pendingResume = done;
        paused = null;
        break;
      }
      case "error": {
        const message = messageOf(event);
        if (message) errors.push(message);
        break;
      }
      case "completed": {
        completion = event;
        const value = event.data.report;
        if (typeof value === "object" && value !== null)
          report = value as RunRecord["report"];
        const failure = messageOf(event);
        if (failure) errors.push(failure);
        break;
      }
    }
  }

  const complete = completion !== undefined;
  const settled =
    revealed >= record.events.length &&
    ["failed", "interrupted"].includes(record.status);
  if (complete || settled) errors.push(...record.errors);
  return {
    id: record.id,
    createdAt: record.created_at,
    request: record.request,
    case: record.case ?? null,
    source: record.source,
    model: record.model,
    phase: phaseOf(record, revealed, completion),
    events,
    opening,
    openingSource,
    openingNotes,
    recalled,
    rounds,
    converged,
    resumes,
    pendingResume,
    paused,
    waiting,
    retained,
    readOnly,
    readOnlyReason,
    errors: unique(errors),
    report,
    finalRegression:
      complete && record.final_regression?.length
        ? record.final_regression
        : latestRegression,
    finalPlan: complete ? (record.final_strategy ?? plan) : plan,
    planVersion: version,
  };
}
