import type { Experience } from "../types";
import type { RunView } from "./runView";

export interface LessonMatch {
  testId: string;
  round: number;
  failed: boolean;
  fixed: boolean;
}

export interface LessonReuse {
  lesson: Experience;
  matches: LessonMatch[];
}

export interface LessonGroup {
  failureClass: string;
  lesson: string;
  domains: { domain: string; testIds: string[] }[];
}

export function uniqueLessons(items: Experience[]): Experience[] {
  const seen = new Map<string, Experience>();
  for (const item of items) if (!seen.has(item.id)) seen.set(item.id, item);
  return [...seen.values()];
}

export function crossDomainLessons(view: RunView): Experience[] {
  return uniqueLessons(view.recalled?.lessons ?? []).filter(
    (lesson) => lesson.domain !== view.request.domain,
  );
}

// The tests of one failure class that the Verifier executed in a run, and how each ended.
export function matchesFor(view: RunView, failureClass: string): LessonMatch[] {
  return view.rounds.flatMap((round) =>
    round.tests
      .filter((row) => row.result?.failure_class === failureClass)
      .map((row) => ({
        testId: row.testId,
        round: round.number,
        failed: row.result?.passed === false,
        fixed: row.result?.passed === false && row.rerun?.passed === true,
      })),
  );
}

// A recalled lesson counts as reused only where the Verifier executed a test of the same failure class.
export function lessonReuse(view: RunView): LessonReuse[] {
  const byClass = new Map<string, Experience>();
  for (const lesson of crossDomainLessons(view))
    if (!byClass.has(lesson.failure_class))
      byClass.set(lesson.failure_class, lesson);
  return [...byClass.values()].map((lesson) => ({
    lesson,
    matches: matchesFor(view, lesson.failure_class),
  }));
}

export function groupLessons(items: Experience[]): LessonGroup[] {
  const groups = new Map<string, LessonGroup>();
  for (const item of uniqueLessons(items)) {
    const key = item.failure_class || item.id;
    const group = groups.get(key) ?? {
      failureClass: item.failure_class,
      lesson: item.lesson,
      domains: [],
    };
    let domain = group.domains.find((entry) => entry.domain === item.domain);
    if (!domain) {
      domain = { domain: item.domain, testIds: [] };
      group.domains.push(domain);
    }
    if (item.test_id && !domain.testIds.includes(item.test_id))
      domain.testIds.push(item.test_id);
    groups.set(key, group);
  }
  return [...groups.values()];
}
