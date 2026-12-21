import {
  foundNoneWords,
  reasonWords,
  stateWords,
  summaryWords,
  type ReasonKey,
} from "../copy/memory";
import { getView, type ViewMode } from "../copy/view";
import { wordsFor } from "../copy/words";
import { provedTests } from "./changes";
import { failureClassLabel } from "./labels";
import {
  lessonWords,
  matchesFor,
  uniqueLessons,
  type LessonMatch,
} from "./lessons";
import type { RunView } from "./runView";

// What memory did in a run, in words, from the run's own record: whether it was on, the lessons
// that were recalled before round 1, and the ones the Verifier's proofs stored at the end.

export interface MemoryState {
  on: boolean;
  // The run is over (completed or failed): the stored count is final.
  finished: boolean;
  // Distinct lessons recalled; null while Memory ON has not recalled yet.
  recalled: number | null;
  stored: number;
  readOnly: boolean;
  // "Memory ON, recalled 3, stored 1" or "Memory OFF, nothing recalled"; in Plain, one sentence
  // such as "Memory found 3 earlier lessons and saved 1 new one."
  words: string;
  // Why a finished Memory ON run recalled or stored nothing, when the record says why.
  whyNotRecalled: string | null;
  whyNotStored: string | null;
}

const MEMORY_FAILED = /^memory (recall|retain)/;

export function memoryStateOf(
  view: RunView,
  mode: ViewMode = getView(),
): MemoryState {
  const on = view.request.memory;
  const finished = view.phase === "completed" || view.phase === "failed";
  if (!on)
    return {
      on,
      finished,
      recalled: 0,
      stored: 0,
      readOnly: false,
      words: stateWords(mode, {
        on,
        finished,
        recalled: 0,
        stored: 0,
        readOnlySite: false,
      }),
      whyNotRecalled: null,
      whyNotStored: null,
    };
  const recalled = view.recalled
    ? uniqueLessons(view.recalled.lessons).length
    : finished
      ? 0
      : null;
  const stored = view.retained.length;
  // A run of the visitor's own numbers stores nothing on purpose; every other read-only run is a
  // visitor without a bank of their own.
  const ownNumbers = view.readOnly && view.readOnlyReason === "assumptions";
  const reason = (key: ReasonKey) => reasonWords(mode, key);
  let whyNotRecalled: string | null = null;
  if (finished && recalled === 0) {
    if (view.errors.some((message) => /^memory recall/.test(message)))
      whyNotRecalled = reason("recallFailed");
    else if (view.recalled !== null) whyNotRecalled = reason("emptyBank");
  }
  let whyNotStored: string | null = null;
  if (finished && stored === 0) {
    if (ownNumbers) whyNotStored = reason("ownNumbers");
    else if (view.readOnly) whyNotStored = reason("readOnly");
    else if (view.errors.some((message) => MEMORY_FAILED.test(message)))
      whyNotStored = reason("callFailed");
    else if (provedTests(view).length === 0)
      whyNotStored = reason("nothingProven");
    else if (view.phase === "failed") whyNotStored = reason("runFailed");
  }
  return {
    on,
    finished,
    recalled,
    stored,
    readOnly: view.readOnly,
    words: stateWords(mode, {
      on,
      finished,
      recalled,
      stored,
      readOnlySite: view.readOnly && !ownNumbers,
    }),
    whyNotRecalled,
    whyNotStored,
  };
}

export interface RecalledLesson {
  id: string;
  text: string;
  domain: string;
  failureClass: string;
  testId: string;
  // The run that proved the failure this lesson was saved from, as the bank recorded it.
  runId?: string;
  // Countermeasures this lesson's verified fix used that the run's final plan also has.
  shared: string[];
  // Tests of the lesson's failure class that the Verifier executed in this run.
  ran: LessonMatch[];
}

export interface StoredLesson {
  experienceId: string;
  testId: string;
  failureClass: string;
  label: string;
  // The Verifier's final regression passed this test: the lesson was stored with a verified fix.
  fixed: boolean;
}

export interface MemoryBlock {
  state: MemoryState;
  recalled: RecalledLesson[];
  stored: StoredLesson[];
  // How many of the recalled lessons have a fix that shares a countermeasure with the plan.
  matched: number;
  // The run's record says what fixed at least one of the recalled lessons (older records do not).
  fixesKnown: boolean;
}

export interface LessonGroup {
  // The first of the group: its sentence, world and matches are those of every member.
  lesson: RecalledLesson;
  ids: string[];
  // How many different earlier runs proved it; null when a member does not say which run.
  runs: number | null;
}

// The curated bank keeps one observation of a lesson for every run that proved it, so one
// sentence can come back many times. Lessons that read the same, come from the same world and
// match the run the same way are shown once, with how many there were.
export function groupLessons(lessons: RecalledLesson[]): LessonGroup[] {
  const groups = new Map<
    string,
    { lesson: RecalledLesson; ids: string[]; runs: Set<string>; known: boolean }
  >();
  for (const lesson of lessons) {
    const key = JSON.stringify([
      lesson.text,
      lesson.domain,
      lesson.shared,
      lesson.ran.map((match) => match.testId),
    ]);
    const group = groups.get(key) ?? {
      lesson,
      ids: [],
      runs: new Set<string>(),
      known: true,
    };
    group.ids.push(lesson.id);
    if (lesson.runId) group.runs.add(lesson.runId);
    else group.known = false;
    groups.set(key, group);
  }
  return [...groups.values()].map(({ lesson, ids, runs, known }) => ({
    lesson,
    ids,
    runs: known ? runs.size : null,
  }));
}

// The lessons that match the plan come first, then those where the Verifier tried the same kind
// of situation, then the rest; each keeps its order within its kind.
export function matchOrder(groups: LessonGroup[]): LessonGroup[] {
  const rank = ({ lesson }: LessonGroup) =>
    lesson.shared.length ? 0 : lesson.ran.length ? 1 : 2;
  return [...groups].sort((a, b) => rank(a) - rank(b));
}

// The lessons a run recalled and stored. A lesson "matches" the plan when the Verifier's fix for
// its test shares a countermeasure with the plan; that is an overlap, never a cause.
export function memoryBlockOf(
  view: RunView,
  mode: ViewMode = getView(),
): MemoryBlock {
  const state = memoryStateOf(view, mode);
  const plan = new Set(view.finalPlan?.countermeasures ?? []);
  const fixes = view.recalled?.fixes ?? {};
  const recalled = uniqueLessons(view.recalled?.lessons ?? []).map(
    (lesson): RecalledLesson => ({
      id: lesson.id,
      text: lesson.lesson,
      domain: lesson.domain,
      failureClass: lesson.failure_class,
      testId: lesson.test_id,
      runId: lesson.run_id,
      shared: (fixes[lesson.id] ?? []).filter((id) => plan.has(id)),
      ran: matchesFor(view, lesson.failure_class),
    }),
  );
  const executed = view.rounds.flatMap((round) => round.tests);
  const stored = view.retained.map((item): StoredLesson => {
    const failure = executed.find(
      (row) => row.testId === item.testId && row.result && !row.result.passed,
    )?.result;
    const failureClass = failure?.failure_class ?? "";
    return {
      experienceId: item.experienceId,
      testId: item.testId,
      failureClass,
      label:
        lessonWords(failureClass, mode)?.title ??
        (mode === "plain"
          ? wordsFor(mode).test(item.testId).title
          : failureClass
            ? failureClassLabel(failureClass)
            : item.testId),
      fixed: view.finalRegression.some(
        (result) => result.test_id === item.testId && result.passed,
      ),
    };
  });
  return {
    state,
    recalled,
    stored,
    matched: recalled.filter((lesson) => lesson.shared.length > 0).length,
    fixesKnown: recalled.some((lesson) => lesson.id in fixes),
  };
}

// The one sentence the Plain Memory block opens with, from the block's own counts: what Memory
// did, and how many of the lessons it found match this plan. Null in the Technical view, which
// shows its lists without one.
export function memorySummary(
  block: MemoryBlock,
  mode: ViewMode = getView(),
): string | null {
  if (mode !== "plain") return null;
  const { state } = block;
  if (!state.on || state.recalled === null)
    return stateWords(mode, {
      on: state.on,
      finished: state.finished,
      recalled: state.recalled,
      stored: state.stored,
      readOnlySite: false,
    });
  if (state.recalled === 0) return foundNoneWords(state.whyNotRecalled);
  return summaryWords({
    finished: state.finished,
    recalled: state.recalled,
    matched: block.matched,
    fixesKnown: block.fixesKnown,
  });
}
