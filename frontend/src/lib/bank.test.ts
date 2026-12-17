import { describe, expect, it } from "vitest";
import { recordedStory } from "../replay";
import { bankLesson, observation, reuseRun, snapshot } from "../testing/memory";
import {
  classesOf,
  domainsOf,
  fromRecording,
  fromSnapshot,
  RECORDED_BANK,
  verifiedAgain,
} from "./bank";
import { deriveRun } from "./runView";

const story = recordedStory().map((record) =>
  deriveRun(record, record.events.length),
);

describe("the live bank", () => {
  it("keeps what the bank returned and counts what it hid", () => {
    const lesson = bankLesson();
    const data = fromSnapshot(
      snapshot({
        lessons: [lesson],
        observations: [observation()],
        reuse: {
          runs_examined: 2,
          by_document: {
            [lesson.document_id]: [
              reuseRun({
                tests: [
                  { test_id: "TK-X", round: 1, failed: true, fixed: true },
                ],
              }),
              reuseRun({ run_id: "second", tests: [] }),
            ],
          },
        },
        counts: {
          documents: 3,
          verified_lessons: 1,
          unverified_in_bank: 2,
          facts: 5,
          observations: 2,
          verified_observations: 1,
          unverified_observations: 1,
        },
      }),
    );
    expect(data).toMatchObject({
      origin: "live",
      bank: "tg-test-ui",
      fetchedMs: 1234,
      runsExamined: 2,
    });
    expect(data.counts).toEqual({
      lessons: 1,
      observations: 1,
      reuses: 2,
      facts: 5,
      hidden: 3,
    });
    const [kept] = data.lessons;
    expect(kept).toMatchObject({
      id: lesson.document_id,
      text: lesson.lesson,
      seed: 42,
      tags: lesson.tags,
      testId: "EC-LOAD-TIMEOUT",
    });
    expect(kept.reuse.map(verifiedAgain)).toEqual([true, false]);
  });

  it("gives a document without a domain or class a place instead of dropping it", () => {
    const data = fromSnapshot(
      snapshot({ lessons: [bankLesson({ domain: "", failure_class: "" })] }),
    );
    expect(data.lessons[0]).toMatchObject({
      domain: "unknown",
      failureClass: "unknown",
    });
  });
});

describe("the recorded demo", () => {
  const data = fromRecording(story);

  it("shows the lessons the recording recalled, labelled as a recording", () => {
    expect(data.origin).toBe("recorded");
    expect(data.bank).toBe(RECORDED_BANK);
    expect(data.lessons).toHaveLength(3);
    expect(data.lessons.every((lesson) => lesson.tags.length === 0)).toBe(true);
    expect(data.observations).toEqual([]);
    expect(data.missions).toBeNull();
    expect(data.fetchedMs).toBeNull();
  });

  it("takes reuse from what the later run executed, not from the lesson's own domain", () => {
    const byTest = Object.fromEntries(
      data.lessons.map((lesson) => [
        lesson.testId,
        lesson.reuse.map((reuse) => [
          reuse.domain,
          reuse.tests.map((t) => t.test_id),
        ]),
      ]),
    );
    expect(byTest).toEqual({
      "EC-LOAD-TIMEOUT": [["ticketing", []]],
      "EC-RESERVATION-EXPIRY": [["ticketing", ["TK-PAY-AFTER-EXPIRY"]]],
      "EC-DUPLICATE-CALLBACK": [["ticketing", ["TK-REPEATED-CALLBACK"]]],
    });
    expect(data.counts.reuses).toBe(3);
  });

  it("recalls nothing for a recording that is still on its first chapter", () => {
    const early = fromRecording([story[0], null]);
    expect(early.lessons).toEqual([]);
  });
});

describe("ordering", () => {
  it("keeps catalog order for domains and classes, whatever the bank returns first", () => {
    const data = fromSnapshot(
      snapshot({
        lessons: [
          bankLesson({
            document_id: "a",
            domain: "ticketing",
            failure_class: "race",
          }),
          bankLesson({
            document_id: "b",
            domain: "devops",
            failure_class: "zeta",
          }),
          bankLesson({
            document_id: "c",
            domain: "ecommerce",
            failure_class: "duplicate-event",
          }),
          bankLesson({
            document_id: "d",
            domain: "ecommerce",
            failure_class: "capacity-overload",
          }),
        ],
      }),
    );
    expect(domainsOf(data)).toEqual(["ecommerce", "ticketing", "devops"]);
    expect(classesOf(data)).toEqual([
      "capacity-overload",
      "duplicate-event",
      "race",
      "zeta",
    ]);
  });
});
