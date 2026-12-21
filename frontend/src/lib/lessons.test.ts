import { describe, expect, it } from "vitest";
import lessonCopy from "../copy/lessons.json";
import { recordedStory } from "../testing/legacy";
import {
  groupLessons,
  lessonReuse,
  lessonWords,
  uniqueLessons,
} from "./lessons";
import { deriveRun } from "./runView";

const [ecommerce, ticketing] = recordedStory();

describe("lessonReuse", () => {
  const view = deriveRun(ticketing, ticketing.events.length)!;

  it("only claims reuse where the Verifier ran a test of the same failure class", () => {
    const reuse = lessonReuse(view);
    expect(reuse.map((entry) => entry.lesson.failure_class)).toEqual([
      "capacity-overload",
      "async-payment-after-reservation-expiry",
      "duplicate-event",
    ]);
    expect(reuse[0].matches).toEqual([]);
    expect(reuse[1].matches).toEqual([
      { testId: "TK-PAY-AFTER-EXPIRY", round: 1, failed: true, fixed: true },
    ]);
    expect(reuse[2].matches).toEqual([
      { testId: "TK-REPEATED-CALLBACK", round: 2, failed: true, fixed: true },
    ]);
  });

  it("finds nothing to reuse when memory recalled nothing from another domain", () => {
    const first = deriveRun(ecommerce, ecommerce.events.length)!;
    expect(lessonReuse(first)).toEqual([]);
  });
});

describe("recalled lesson helpers", () => {
  it("de-duplicates the several facts Hindsight returns for one stored lesson", () => {
    const [lesson] = ticketing.lessons;
    expect(
      uniqueLessons([lesson, { ...lesson, text: "another fact" }]),
    ).toEqual([lesson]);
  });

  it("groups lessons by failure class and lists each domain that proved it", () => {
    const [lesson] = ticketing.lessons;
    const groups = groupLessons([
      lesson,
      {
        ...lesson,
        id: "other",
        domain: "ticketing",
        test_id: "TK-PAY-AFTER-EXPIRY",
      },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].domains).toEqual([
      { domain: "ecommerce", testIds: [lesson.test_id] },
      { domain: "ticketing", testIds: ["TK-PAY-AFTER-EXPIRY"] },
    ]);
  });
});

describe("lessonWords", () => {
  it("says a lesson in everyday words by its kind of problem, in the Plain view only", () => {
    const copy = lessonCopy["capacity-overload"];
    expect(lessonWords("capacity-overload", "plain")).toEqual({
      title: copy.title,
      sentence: copy.lesson,
      life: copy.life,
    });
    expect(copy.lesson.length).toBeGreaterThan(10);
    expect(lessonWords("capacity-overload", "technical")).toBeNull();
  });

  it("has words for every kind of problem the recorded runs recall, and none for one it does not know", () => {
    for (const lesson of [...ecommerce.lessons, ...ticketing.lessons])
      expect(lessonWords(lesson.failure_class, "plain")).not.toBeNull();
    expect(lessonWords("a-brand-new-kind", "plain")).toBeNull();
    expect(lessonWords("", "plain")).toBeNull();
  });
});
