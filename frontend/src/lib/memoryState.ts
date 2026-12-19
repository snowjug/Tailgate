import { provedTests } from "./changes";
import { failureClassLabel } from "./labels";
import { matchesFor, uniqueLessons, type LessonMatch } from "./lessons";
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
  // "Memory ON, recalled 3, stored 1" or "Memory OFF, nothing recalled".
  words: string;
  // Why a finished Memory ON run recalled or stored nothing, when the record says why.
  whyNotRecalled: string | null;
  whyNotStored: string | null;
}

const MEMORY_FAILED = /^memory (recall|retain)/;

export function memoryStateOf(view: RunView): MemoryState {
  const on = view.request.memory;
  const finished = view.phase === "completed" || view.phase === "failed";
  if (!on)
    return {
      on,
      finished,
      recalled: 0,
      stored: 0,
      readOnly: false,
      words: "Memory OFF, nothing recalled",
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
  const mode =
    view.readOnly && !ownNumbers ? "Memory ON, read-only here" : "Memory ON";
  const heard =
    recalled === null
      ? "recalling"
      : recalled === 0
        ? "nothing recalled"
        : `recalled ${recalled}`;
  const kept =
    stored > 0 ? `stored ${stored}` : finished ? "nothing stored" : "";
  let whyNotRecalled: string | null = null;
  if (finished && recalled === 0) {
    if (view.errors.some((message) => /^memory recall/.test(message)))
      whyNotRecalled = "the recall failed, which the run's errors list";
    else if (view.recalled !== null)
      whyNotRecalled = "the bank returned no lessons for this decision";
  }
  let whyNotStored: string | null = null;
  if (finished && stored === 0) {
    if (ownNumbers)
      whyNotStored =
        "this run used your assumptions, and a lesson is stored only from a result the Verifier reproduces at its own defaults";
    else if (view.readOnly)
      whyNotStored =
        "this site stores nothing for visitors without a memory of their own";
    else if (view.errors.some((message) => MEMORY_FAILED.test(message)))
      whyNotStored = "a memory call failed, which the run's errors list";
    else if (provedTests(view).length === 0)
      whyNotStored = "no failure was proven";
    else if (view.phase === "failed")
      whyNotStored = "the run failed before it stored anything";
  }
  return {
    on,
    finished,
    recalled,
    stored,
    readOnly: view.readOnly,
    words: [mode, heard, kept].filter(Boolean).join(", "),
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
}

export interface LessonGroup {
  // The first of the group: its sentence, world and matches are those of every member.
  lesson: RecalledLesson;
  ids: string[];
}

// The curated bank keeps one observation of a lesson for every run that proved it, so one
// sentence can come back many times. Lessons that read the same, come from the same world and
// match the run the same way are shown once, with how many there were.
export function groupLessons(lessons: RecalledLesson[]): LessonGroup[] {
  const groups = new Map<string, LessonGroup>();
  for (const lesson of lessons) {
    const key = JSON.stringify([
      lesson.text,
      lesson.domain,
      lesson.shared,
      lesson.ran.map((match) => match.testId),
    ]);
    const group = groups.get(key);
    if (group) group.ids.push(lesson.id);
    else groups.set(key, { lesson, ids: [lesson.id] });
  }
  return [...groups.values()];
}

// The lessons a run recalled and stored. A lesson "matches" the plan when the Verifier's fix for
// its test shares a countermeasure with the plan; that is an overlap, never a cause.
export function memoryBlockOf(view: RunView): MemoryBlock {
  const state = memoryStateOf(view);
  const plan = new Set(view.finalPlan?.countermeasures ?? []);
  const fixes = view.recalled?.fixes ?? {};
  const recalled = uniqueLessons(view.recalled?.lessons ?? []).map(
    (lesson): RecalledLesson => ({
      id: lesson.id,
      text: lesson.lesson,
      domain: lesson.domain,
      failureClass: lesson.failure_class,
      testId: lesson.test_id,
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
      label: failureClass ? failureClassLabel(failureClass) : item.testId,
      fixed: view.finalRegression.some(
        (result) => result.test_id === item.testId && result.passed,
      ),
    };
  });
  return { state, recalled, stored };
}
