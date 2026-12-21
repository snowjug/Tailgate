import type {
  BankDirective,
  BankFact,
  BankMissions,
  BankObservation,
  BankSettings,
  BankSnapshot,
  MemoryOperation,
  ReusedTest,
} from "../types";
import { compareClasses, compareDomains } from "./glyphs";
import { matchesFor, uniqueLessons } from "./lessons";
import type { RunView } from "./runView";

export interface VaultReuse {
  runId: string;
  domain: string;
  createdAt: string | null;
  via: "recall" | "lessons";
  tests: ReusedTest[];
}

export interface VaultLesson {
  id: string;
  text: string;
  domain: string;
  failureClass: string;
  testId: string;
  runId: string;
  seed: number | null;
  // Empty when the source recorded none (the recorded fixture keeps no tags).
  tags: string[];
  createdAt: string | null;
  facts: BankFact[];
  observationIds: string[];
  reuse: VaultReuse[];
}

export interface VaultCounts {
  lessons: number;
  observations: number;
  reuses: number;
  facts: number;
  hidden: number;
}

// What the Vault draws: the live bank, or the recorded fixture, in one shape.
export interface VaultData {
  origin: "live" | "recorded";
  bank: string;
  // Public mode only: whether this is the curated bank (read-only for a visitor), the owner's, or
  // the visitor's own, and what the visitor has of their own. Null on a local server and in a
  // recording.
  scope: "curated" | "owner" | "own" | null;
  visitor: NonNullable<BankSnapshot["visitor"]> | null;
  lessons: VaultLesson[];
  observations: BankObservation[];
  directives: BankDirective[];
  missions: BankMissions | null;
  settings: BankSettings | null;
  counts: VaultCounts;
  fetchedMs: number | null;
  reads: MemoryOperation[];
  truncated: boolean;
  runsExamined: number | null;
}

export const RECORDED_BANK = "Recorded demo";
// A document without a domain or failure class still gets a place in the scene.
const UNKNOWN = "unknown";

function reuseCount(lessons: VaultLesson[]): number {
  return lessons.reduce((sum, lesson) => sum + lesson.reuse.length, 0);
}

export function fromSnapshot(snapshot: BankSnapshot): VaultData {
  const lessons = snapshot.lessons.map((lesson): VaultLesson => ({
    id: lesson.document_id,
    text: lesson.lesson,
    domain: lesson.domain || UNKNOWN,
    failureClass: lesson.failure_class || UNKNOWN,
    testId: lesson.test_id,
    runId: lesson.run_id,
    seed: lesson.seed,
    tags: lesson.tags,
    createdAt: lesson.created_at,
    facts: lesson.facts,
    observationIds: lesson.observation_ids,
    reuse: (snapshot.reuse.by_document[lesson.document_id] ?? []).map(
      (run) => ({
        runId: run.run_id,
        domain: run.domain,
        createdAt: run.created_at,
        via: run.via,
        tests: run.tests,
      }),
    ),
  }));
  return {
    origin: "live",
    bank: snapshot.bank,
    scope: snapshot.scope ?? null,
    visitor: snapshot.visitor ?? null,
    lessons,
    observations: snapshot.observations,
    directives: snapshot.directives,
    missions: snapshot.missions,
    settings: snapshot.settings,
    counts: {
      lessons: lessons.length,
      observations: snapshot.observations.length,
      reuses: reuseCount(lessons),
      facts: snapshot.counts.facts,
      hidden:
        snapshot.counts.unverified_in_bank +
        snapshot.counts.unverified_observations,
    },
    fetchedMs: snapshot.fetched_ms,
    reads: snapshot.operations,
    truncated: snapshot.truncated,
    runsExamined: snapshot.reuse.runs_examined,
  };
}

// The recorded demo: the lessons its runs recalled, and what those runs executed afterwards.
export function fromRecording(views: (RunView | null)[]): VaultData {
  const runs = views.filter((view): view is RunView => view !== null);
  const lessons = uniqueLessons(
    runs.flatMap((view) => view.recalled?.lessons ?? []),
  ).map((item): VaultLesson => ({
    id: item.id,
    text: item.lesson,
    domain: item.domain || UNKNOWN,
    failureClass: item.failure_class || UNKNOWN,
    testId: item.test_id,
    runId: item.run_id,
    seed: null,
    tags: [],
    createdAt: null,
    facts: [],
    observationIds: [],
    reuse: runs
      .filter((view) =>
        view.recalled?.lessons.some((recalled) => recalled.id === item.id),
      )
      .map((view) => ({
        runId: view.id,
        domain: view.request.domain,
        createdAt: null,
        via: "recall" as const,
        tests: matchesFor(view, item.failure_class).map((match) => ({
          test_id: match.testId,
          round: match.round,
          failed: match.failed,
          fixed: match.fixed,
        })),
      })),
  }));
  return {
    origin: "recorded",
    bank: RECORDED_BANK,
    scope: null,
    visitor: null,
    lessons,
    observations: [],
    directives: [],
    missions: null,
    settings: null,
    counts: {
      lessons: lessons.length,
      observations: 0,
      reuses: reuseCount(lessons),
      facts: 0,
      hidden: 0,
    },
    fetchedMs: null,
    reads: [],
    truncated: false,
    runsExamined: runs.length,
  };
}

// Domains in catalog order, so each one keeps its place across every cluster.
export function domainsOf(data: VaultData): string[] {
  const found = new Set<string>();
  for (const lesson of data.lessons) {
    found.add(lesson.domain);
    for (const reuse of lesson.reuse) found.add(reuse.domain);
  }
  return [...found].filter(Boolean).sort(compareDomains);
}

export function classesOf(data: VaultData): string[] {
  const found = new Set(data.lessons.map((lesson) => lesson.failureClass));
  return [...found].sort(compareClasses);
}

// Reuse where the Verifier executed the lesson's failure class again: the proof it transferred.
export function verifiedAgain(reuse: VaultReuse): boolean {
  return reuse.tests.length > 0;
}
