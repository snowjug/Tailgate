import catalog from "../data/catalog.json";
import type { RunEvent, TestResult } from "../types";
import { attackOf, resultOf, roundOf } from "./events";
import { crossDomainLessons } from "./lessons";
import type { RunPhase, RunView } from "./runView";

// What the cinematic Arena draws. Everything is a pure function of the events revealed so far,
// so scrubbing is exact and nothing on screen can be a result that did not happen.

export type GlyphIcon =
  "gauge" | "clock" | "copy" | "users" | "banknote" | "shuffle" | "alert";

export interface Glyph {
  icon: GlyphIcon;
  // The broken invariant as a number (2 holders, 90 % timeouts); null when it has none.
  value: string | null;
}

const CLASS_ICON: Record<string, GlyphIcon> = {
  "capacity-overload": "gauge",
  "async-payment-after-reservation-expiry": "clock",
  "duplicate-event": "copy",
  "concurrent-allocation": "users",
  "payment-without-resource": "banknote",
  race: "shuffle",
};

export const glyphIconOf = (
  failureClass: string | null | undefined,
): GlyphIcon => (failureClass && CLASS_ICON[failureClass]) || "alert";

// The static test catalog (id, domain, failure class): a property of the test, never an outcome.
interface CatalogEntry {
  id: string;
  domain: string;
  failure_class: string;
}
const CATALOG = catalog as CatalogEntry[];
const CLASS_OF_TEST = new Map(
  CATALOG.map((entry) => [entry.id, entry.failure_class]),
);
export const classOfTest = (testId: string): string | null =>
  CLASS_OF_TEST.get(testId) ?? null;
export const testsOfDomain = (domain: string): CatalogEntry[] =>
  CATALOG.filter((entry) => entry.domain === domain);

const COUNT_KEY: Record<string, string> = {
  "async-payment-after-reservation-expiry": "holders",
  "duplicate-event": "claims",
  "concurrent-allocation": "bookings",
};

const FIRST_NUMBER = /\d[\d,]*(?:\.\d+)?%?/;

function percent(rate: number): string {
  const value = rate * 100;
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

export function glyphOf(result: TestResult): Glyph {
  const icon = glyphIconOf(result.failure_class);
  if (result.passed) return { icon, value: null };
  const { evidence } = result;
  if (
    result.failure_class === "capacity-overload" &&
    typeof evidence.timeout_rate === "number"
  )
    return { icon, value: percent(evidence.timeout_rate) };
  const key = COUNT_KEY[result.failure_class];
  if (key && typeof evidence[key] === "number")
    return { icon, value: String(evidence[key]) };
  const first = result.violations?.[0]?.match(FIRST_NUMBER)?.[0];
  return { icon, value: first && key ? first : null };
}

export type TestState =
  "running" | "failed" | "fixed" | "unresolved" | "passed";

export interface SceneTest {
  id: string;
  round: number;
  failureClass: string | null;
  state: TestState;
  glyph: Glyph | null;
  // The domain of a recalled lesson that this test's failure class reproduces.
  fromLesson: string | null;
}

export interface Layer {
  plan: number;
  round: number | null;
  items: string[];
}

export type BeatKind =
  | "started"
  | "recalled"
  | "strategy"
  | "attack"
  | "test_result"
  | "swarm"
  | "revision"
  | "regression"
  | "retained"
  | "converged"
  | "completed"
  | "other";

export interface Beat {
  kind: BeatKind;
  sequence: number;
  round: number | null;
  testIds: string[];
  testId: string | null;
  passed: boolean | null;
  added: string[];
  items: number;
}

export type Shield = "idle" | "attacked" | "cracked" | "hardened";

export interface Scene {
  domain: string;
  phase: RunPhase;
  round: number;
  rounds: number;
  layers: Layer[];
  tests: SceneTest[];
  current: SceneTest[];
  // The finished run's verdict, as the Battle Room's scoreboard states it: how many of the tests
  // of the final regression pass. A test the Nemesis picked in two rounds is still one test here,
  // while `tests` has a row for every time it was picked.
  final: { passing: number; total: number };
  shield: Shield;
  stored: number;
  recalled: { count: number; domains: string[] } | null;
  // Failure classes of the lessons recalled from another domain.
  lessonClasses: string[];
  converged: boolean;
  beat: Beat | null;
}

const KNOWN = new Set<string>([
  "started",
  "recalled",
  "strategy",
  "attack",
  "test_result",
  "swarm",
  "revision",
  "regression",
  "retained",
  "converged",
  "completed",
]);

export function beatOf(
  view: RunView,
  event: RunEvent | undefined,
): Beat | null {
  if (!event) return null;
  const round = roundOf(event);
  const result = resultOf(event);
  const entry = view.rounds.find((item) => item.number === round);
  return {
    kind: KNOWN.has(event.kind) ? (event.kind as BeatKind) : "other",
    sequence: event.sequence,
    round,
    testIds: attackOf(event)?.test_ids ?? [],
    testId:
      result?.test_id ??
      (typeof event.data.test_id === "string" ? event.data.test_id : null),
    passed: result ? result.passed : null,
    added: event.kind === "revision" ? (entry?.added ?? []) : [],
    items: Array.isArray(event.data.lessons) ? event.data.lessons.length : 0,
  };
}

export function sceneOf(view: RunView): Scene {
  const foreign = crossDomainLessons(view);
  const tests: SceneTest[] = view.rounds.flatMap((round) =>
    round.tests.map((row): SceneTest => {
      const result = row.result;
      const failed = result ? !result.passed : false;
      const state: TestState = !result
        ? "running"
        : !failed
          ? "passed"
          : !row.rerun
            ? "failed"
            : row.rerun.passed
              ? "fixed"
              : "unresolved";
      const match = result
        ? foreign.find(
            (lesson) => lesson.failure_class === result.failure_class,
          )
        : undefined;
      return {
        id: row.testId,
        round: round.number,
        failureClass: result?.failure_class ?? null,
        state,
        glyph: result ? glyphOf(result) : null,
        fromLesson: match?.domain ?? null,
      };
    }),
  );
  const layers: Layer[] = [];
  if (view.opening)
    layers.push({
      plan: 1,
      round: null,
      items: [...view.opening.countermeasures],
    });
  for (const round of view.rounds)
    if (round.revision && round.added.length)
      layers.push({
        plan: round.planVersion + 1,
        round: round.number,
        items: [...round.added],
      });
  const last = view.rounds[view.rounds.length - 1];
  const open = last?.tests.some((row) => row.result === null) ?? false;
  const failing =
    last?.tests.some((row) => row.result?.passed === false) ?? false;
  const shield: Shield = !last
    ? "idle"
    : open
      ? "attacked"
      : failing && !last.revision
        ? "cracked"
        : "hardened";
  const lessons = new Set(
    (view.recalled?.lessons ?? []).map((item) => item.id),
  );
  return {
    domain: view.request.domain,
    phase: view.phase,
    round: last?.number ?? 0,
    rounds: view.request.max_rounds,
    layers,
    tests,
    current: tests.filter((test) => test.round === last?.number),
    final: {
      passing: view.finalRegression.filter((result) => result.passed).length,
      total: view.finalRegression.length,
    },
    shield,
    stored: view.retained.length,
    lessonClasses: [...new Set(foreign.map((lesson) => lesson.failure_class))],
    recalled: lessons.size
      ? {
          count: lessons.size,
          domains: [...new Set(foreign.map((lesson) => lesson.domain))],
        }
      : null,
    converged: view.converged !== null,
    beat: beatOf(view, view.events[view.events.length - 1]),
  };
}
