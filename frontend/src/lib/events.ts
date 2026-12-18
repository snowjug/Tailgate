import type {
  Attack,
  Consequence,
  Experience,
  RunEvent,
  Strategy,
  TestResult,
} from "../types";

type Data = Record<string, unknown>;

function isRecord(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStrategy(value: unknown): value is Strategy {
  return (
    isRecord(value) &&
    typeof value.plan_summary === "string" &&
    Array.isArray(value.countermeasures)
  );
}

function isTestResult(value: unknown): value is TestResult {
  return (
    isRecord(value) &&
    typeof value.test_id === "string" &&
    typeof value.passed === "boolean" &&
    isRecord(value.evidence) &&
    Array.isArray(value.trace)
  );
}

export function roundOf(event: RunEvent): number | null {
  return typeof event.data.round === "number" ? event.data.round : null;
}

export function strategyOf(event: RunEvent): Strategy | null {
  return isStrategy(event.data.plan) ? event.data.plan : null;
}

export function attackOf(event: RunEvent): Attack | null {
  const attack = event.data.attack;
  return isRecord(attack) && Array.isArray(attack.test_ids)
    ? (attack as unknown as Attack)
    : null;
}

export function resultOf(event: RunEvent): TestResult | null {
  return isTestResult(event.data.result) ? event.data.result : null;
}

export function resultsOf(event: RunEvent): TestResult[] {
  const results = event.data.results;
  return Array.isArray(results) ? results.filter(isTestResult) : [];
}

export function consequenceOf(event: RunEvent): Consequence | null {
  const impact = event.data.impact;
  return isRecord(impact) && Array.isArray(impact.stakeholders)
    ? (impact as unknown as Consequence)
    : null;
}

export function recalledOf(event: RunEvent): {
  lessons: Experience[];
  reflection: string;
  fixes: Record<string, string[]>;
} {
  const lessons = event.data.lessons;
  const fixes = event.data.fixes;
  return {
    lessons: Array.isArray(lessons)
      ? lessons.filter(
          (item): item is Experience =>
            isRecord(item) && typeof item.id === "string",
        )
      : [],
    reflection:
      typeof event.data.reflection === "string" ? event.data.reflection : "",
    // What the Verifier's catalog says fixes each recalled lesson's test (absent in older records).
    fixes: isRecord(fixes)
      ? Object.fromEntries(
          Object.entries(fixes).flatMap(([id, list]) =>
            Array.isArray(list)
              ? [[id, list.filter((item) => typeof item === "string")]]
              : [],
          ),
        )
      : {},
  };
}

export function retainedOf(
  event: RunEvent,
): { experienceId: string; testId: string } | null {
  const { experience_id: experienceId, test_id: testId } = event.data;
  return typeof experienceId === "string" && typeof testId === "string"
    ? { experienceId, testId }
    : null;
}

export function messageOf(event: RunEvent): string {
  const { message, error } = event.data;
  if (typeof message === "string") return message;
  return typeof error === "string" ? error : "";
}

export type PlanSource = "baseline" | "model" | "degraded";

// The default first plan is the decision as submitted and involves no model call.
export function planSourceOf(event: RunEvent): PlanSource {
  if (event.data.source === "baseline") return "baseline";
  return event.data.model === "degraded" ? "degraded" : "model";
}

export function adjustmentsOf(event: RunEvent): string[] {
  const notes = event.data.adjustments;
  return Array.isArray(notes)
    ? notes.filter(
        (note): note is string => typeof note === "string" && note !== "",
      )
    : [];
}

export function resumedOf(event: RunEvent): number {
  const { rounds_done: done } = event.data;
  return typeof done === "number" ? done : 0;
}

export interface Pause {
  reason: string;
  waitSeconds: number | null;
  // When the provider's limits should allow the next request: the pause time plus the wait it reported.
  until: string | null;
  roundsDone: number;
  message: string;
}

// A live run stops here when the provider's limits need longer than it will wait; it can be resumed.
export function pausedOf(event: RunEvent): Pause {
  const { reason, wait_seconds: wait, rounds_done: done, message } = event.data;
  const waitSeconds = typeof wait === "number" ? wait : null;
  const at = Date.parse(event.timestamp);
  return {
    reason: typeof reason === "string" ? reason : "quota",
    waitSeconds,
    until:
      waitSeconds !== null && Number.isFinite(at)
        ? new Date(at + waitSeconds * 1000).toISOString()
        : null,
    roundsDone: typeof done === "number" ? done : 0,
    message: typeof message === "string" ? message : "",
  };
}

export function waitingOf(event: RunEvent): number | null {
  const { seconds } = event.data;
  return typeof seconds === "number" ? seconds : null;
}

export function convergedOf(
  event: RunEvent,
): { round: number; tests: number } | null {
  const { round, tests } = event.data;
  return typeof round === "number" && typeof tests === "number"
    ? { round, tests }
    : null;
}
