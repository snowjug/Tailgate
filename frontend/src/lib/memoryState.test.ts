import { describe, expect, it } from "vitest";
import { getView, setView } from "../copy/view";
import { wordsFor } from "../copy/words";
import { baselineRecord } from "../testing/records";
import type { Experience, RunEvent, RunRecord } from "../types";
import { lessonWords } from "./lessons";
import { deriveRun, type RunView } from "./runView";
import {
  groupLessons,
  matchOrder,
  memoryBlockOf,
  memoryStateOf,
  memorySummary,
} from "./memoryState";

function viewOf(
  record: RunRecord,
  revealed = record.events.length,
  memory = record.request.memory,
): RunView {
  const view = deriveRun(
    { ...record, request: { ...record.request, memory } },
    revealed,
  );
  if (!view) throw new Error("no view");
  return view;
}
const ticketing = () => baselineRecord("ticketing");
const withoutKind = (record: RunRecord, ...kinds: string[]): RunRecord => ({
  ...record,
  events: record.events.filter((event) => !kinds.includes(event.kind)),
});
const lesson = (id: string, test: string): Experience => ({
  id,
  domain: "ecommerce",
  failure_class: "capacity-overload",
  lesson: "Bound demand.",
  text: "",
  run_id: "r",
  test_id: test,
});

describe("what memory did, in words", () => {
  it("says Memory OFF recalled nothing and stored nothing", () => {
    const state = memoryStateOf(viewOf(ticketing(), undefined, false));
    expect(state.words).toBe("Memory OFF, nothing recalled");
    expect(state).toMatchObject({ on: false, recalled: 0, stored: 0 });
    expect(state.whyNotStored).toBeNull();
  });

  it("says how many lessons Memory ON recalled and stored", () => {
    const state = memoryStateOf(viewOf(ticketing()));
    expect(state.words).toBe("Memory ON, recalled 3, stored 4");
    expect(state).toMatchObject({ on: true, recalled: 3, stored: 4 });
  });

  it("counts a lesson once however many facts of it came back", () => {
    const record = ticketing();
    const events = record.events.map((event): RunEvent =>
      event.kind === "recalled"
        ? {
            ...event,
            data: {
              ...event.data,
              lessons: [
                lesson("one", "EC-LOAD-TIMEOUT"),
                lesson("one", "EC-LOAD-TIMEOUT"),
                lesson("two", "EC-LOAD-TIMEOUT"),
              ],
            },
          }
        : event,
    );
    expect(memoryStateOf(viewOf({ ...record, events })).recalled).toBe(2);
  });

  it("says it is still recalling until the recall has happened, and counts stores only at the end", () => {
    const record = ticketing();
    const recall = record.events.findIndex(
      (event) => event.kind === "recalled",
    );
    const early = memoryStateOf(viewOf(record, recall));
    expect(early.words).toBe("Memory ON, recalling");
    const midway = memoryStateOf(viewOf(record, recall + 1));
    expect(midway.words).toBe("Memory ON, recalled 3");
    expect(midway.finished).toBe(false);
    expect(midway.whyNotStored).toBeNull();
  });

  it("says why nothing was recalled when the bank returned nothing", () => {
    const state = memoryStateOf(viewOf(baselineRecord("ecommerce")));
    expect(state.words).toBe("Memory ON, nothing recalled, stored 3");
    expect(state.whyNotRecalled).toBe(
      "the bank returned no lessons for this decision",
    );
  });

  it("says why nothing was stored, from what the record shows", () => {
    const stored = withoutKind(ticketing(), "retained");
    const readOnly = memoryStateOf(
      viewOf({
        ...stored,
        events: [
          ...stored.events.slice(0, -1),
          {
            sequence: 90,
            kind: "memory_readonly",
            timestamp: "2026-12-18T00:00:00+00:00",
            data: { discovered: 4 },
          },
          stored.events.at(-1) as RunEvent,
        ],
      }),
    );
    expect(readOnly.words).toBe(
      "Memory ON, read-only here, recalled 3, nothing stored",
    );
    expect(readOnly.whyNotStored).toMatch(/stores nothing for visitors/);

    // A run of the visitor's own numbers stores nothing on purpose, and says that instead.
    const ownNumbers = memoryStateOf(
      viewOf({
        ...stored,
        events: [
          ...stored.events.slice(0, -1),
          {
            sequence: 90,
            kind: "memory_readonly",
            timestamp: "2026-12-18T00:00:00+00:00",
            data: { discovered: 4, reason: "assumptions" },
          },
          stored.events.at(-1) as RunEvent,
        ],
      }),
    );
    expect(ownNumbers.words).toBe("Memory ON, recalled 3, nothing stored");
    expect(ownNumbers.whyNotStored).toBe(
      "this run used your assumptions, and a lesson is stored only from a result the Verifier reproduces at its own defaults",
    );

    const broken = memoryStateOf({
      ...viewOf(stored),
      errors: ["memory retain: Hindsight did not answer"],
    });
    expect(broken.whyNotStored).toMatch(/a memory call failed/);

    const clean = viewOf(stored);
    const nothingProven: RunView = {
      ...clean,
      rounds: clean.rounds.map((round) => ({
        ...round,
        tests: round.tests.map((row) => ({
          ...row,
          result: row.result && { ...row.result, passed: true },
        })),
      })),
    };
    expect(memoryStateOf(nothingProven).whyNotStored).toBe(
      "no failure was proven",
    );
  });
});

describe("the memory block", () => {
  it("lists what was recalled, with the countermeasures it shares with the final plan, and what was stored", () => {
    const record = ticketing();
    const plan = viewOf(record).finalPlan?.countermeasures ?? [];
    expect(plan).toContain("dedupe_events");
    const events = record.events.map((event): RunEvent =>
      event.kind === "recalled"
        ? {
            ...event,
            data: {
              ...event.data,
              fixes: {
                [String((event.data.lessons as Experience[])[2].id)]: [
                  "dedupe_events",
                  "not_in_this_plan",
                ],
              },
            },
          }
        : event,
    );
    const block = memoryBlockOf(viewOf({ ...record, events }));
    expect(block.recalled).toHaveLength(3);
    expect(block.recalled.map((entry) => entry.shared)).toEqual([
      [],
      [],
      ["dedupe_events"],
    ]);
    expect(block.recalled[2]).toMatchObject({
      domain: "ecommerce",
      failureClass: "duplicate-event",
    });
    expect(block.recalled[2].ran.map((match) => match.testId)).toEqual([
      "TK-REPEATED-CALLBACK",
    ]);
    expect(block.stored.map((entry) => entry.label)).toContain(
      "Concurrent allocation",
    );
    expect(block.stored.every((entry) => entry.fixed)).toBe(true);
  });

  it("claims no match for a lesson without the Verifier's fix for it", () => {
    const block = memoryBlockOf(viewOf(ticketing()));
    expect(block.recalled.every((entry) => entry.shared.length === 0)).toBe(
      true,
    );
  });
});

describe("the same lesson recalled from several observations", () => {
  const recalled = (id: string, text: string, shared: string[] = []) => ({
    id,
    text,
    domain: "ticketing",
    failureClass: "duplicate-event",
    testId: "TK-REPEATED-CALLBACK",
    shared,
    ran: [],
  });

  it("is shown once with how many there were, and never merges what reads or matches differently", () => {
    const groups = groupLessons([
      recalled("a", "Seats are updated atomically.", ["atomic_seat_updates"]),
      recalled("b", "Payment completion follows the reservation."),
      recalled("c", "Seats are updated atomically.", ["atomic_seat_updates"]),
      recalled("d", "Seats are updated atomically."),
      recalled("e", "Seats are updated atomically.", ["atomic_seat_updates"]),
    ]);
    expect(groups.map((group) => group.ids)).toEqual([
      ["a", "c", "e"],
      ["b"],
      ["d"],
    ]);
    expect(groups[0].lesson.id).toBe("a");
  });

  it("does not merge the same sentence from another world", () => {
    const groups = groupLessons([
      recalled("a", "Bound demand."),
      { ...recalled("b", "Bound demand."), domain: "ecommerce" },
    ]);
    expect(groups).toHaveLength(2);
  });

  it("counts the different earlier runs that proved it, and none it cannot name", () => {
    const from = (id: string, runId?: string) => ({
      ...recalled(id, "Seats are updated atomically."),
      runId,
    });
    expect(
      groupLessons([from("a", "one"), from("b", "two"), from("c", "three")])[0]
        .runs,
    ).toBe(3);
    // The same run proving the same thing twice is one run.
    expect(
      groupLessons([from("a", "one"), from("b", "one"), from("c", "two")])[0]
        .runs,
    ).toBe(2);
    expect(groupLessons([from("a", "one"), from("b")])[0].runs).toBeNull();
    expect(groupLessons([from("a")])[0].runs).toBeNull();
  });

  it("puts what matched the plan first, then what the Verifier tried, then the rest, each in its order", () => {
    const groups = groupLessons([
      recalled("none-1", "Nothing here."),
      {
        ...recalled("class-1", "Tried."),
        ran: [{ testId: "T", round: 1, failed: true, fixed: true }],
      },
      recalled("plan-1", "Matched.", ["dedupe_events"]),
      recalled("none-2", "Nothing there."),
      recalled("plan-2", "Matched again.", ["dedupe_events"]),
    ]);
    expect(matchOrder(groups).map((group) => group.lesson.id)).toEqual([
      "plan-1",
      "plan-2",
      "class-1",
      "none-1",
      "none-2",
    ]);
  });
});

describe("what memory did, in Plain", () => {
  const plain = (view: RunView) => memoryStateOf(view, "plain");
  const finished = () => viewOf(ticketing());
  const readOnly = (reason: string | null, phase: RunView["phase"]) => ({
    ...finished(),
    phase,
    retained: [],
    readOnly: true,
    readOnlyReason: reason,
  });

  it("says Memory was off, and that nothing was looked up or saved", () => {
    expect(plain(viewOf(ticketing(), undefined, false)).words).toBe(
      "Memory was off, so nothing was looked up or saved.",
    );
  });

  it("says what it found and saved, with the right number words, whatever the counts", () => {
    expect(plain(finished()).words).toBe(
      "Memory found 3 earlier lessons and saved 4 new ones.",
    );
    const one = (retained: number, lessons: number): RunView => {
      const view = finished();
      return {
        ...view,
        recalled: view.recalled && {
          ...view.recalled,
          lessons: view.recalled.lessons.slice(0, lessons),
        },
        retained: view.retained.slice(0, retained),
      };
    };
    expect(plain(one(1, 1)).words).toBe(
      "Memory found 1 earlier lesson and saved 1 new one.",
    );
    expect(plain(one(0, 3)).words).toBe(
      "Memory found 3 earlier lessons and saved nothing new.",
    );
    expect(plain(one(2, 0)).words).toBe(
      "Memory found no earlier lessons and saved 2 new ones.",
    );
    expect(plain(one(0, 0)).words).toBe(
      "Memory found no earlier lessons and saved nothing new.",
    );
  });

  it("says Memory is looking until the lookup has happened, and does not say it saved before the end", () => {
    const record = ticketing();
    const recall = record.events.findIndex(
      (event) => event.kind === "recalled",
    );
    expect(plain(viewOf(record, recall)).words).toBe(
      "Memory is looking in its notebook.",
    );
    const midway = plain(viewOf(record, recall + 1));
    expect(midway.words).toBe("Memory found 3 earlier lessons.");
    const saving = plain({ ...finished(), phase: "running" });
    expect(saving.words).toBe(
      "Memory found 3 earlier lessons and has saved 4 new ones so far.",
    );
  });

  it("says the site only lets visitors read the shared notebook, and not that it saved anything", () => {
    expect(plain(readOnly(null, "completed")).words).toBe(
      "Memory was on, but this site only lets visitors read the shared notebook, so nothing new was saved.",
    );
    expect(plain(readOnly(null, "running")).words).toBe(
      "Memory is on, but this site only lets visitors read the shared notebook, so nothing new will be saved.",
    );
    // A run of the visitor's own numbers saves nothing on purpose; that is not a read-only site.
    expect(plain(readOnly("assumptions", "completed")).words).toBe(
      "Memory found 3 earlier lessons and saved nothing new.",
    );
  });

  it("gives the reasons in plain words", () => {
    const clean = withoutKind(ticketing(), "retained");
    expect(plain(readOnly(null, "completed")).whyNotStored).toBe(
      "this site does not save lessons for visitors without a notebook of their own",
    );
    expect(plain(readOnly("assumptions", "completed")).whyNotStored).toBe(
      "you changed the numbers, and Memory only saves a lesson the Referee can prove with the standard numbers",
    );
    expect(
      plain({
        ...viewOf(clean),
        errors: ["memory retain: the notebook did not answer"],
      }).whyNotStored,
    ).toBe(
      "Memory's notebook did not answer, and the run recorded the problem",
    );
    const nothingProven = viewOf(clean);
    expect(
      plain({
        ...nothingProven,
        rounds: nothingProven.rounds.map((round) => ({
          ...round,
          tests: round.tests.map((row) => ({
            ...row,
            result: row.result && { ...row.result, passed: true },
          })),
        })),
      }).whyNotStored,
    ).toBe("no failure was proved, so there was nothing to save");
    expect(plain({ ...viewOf(clean), phase: "failed" }).whyNotStored).toBe(
      "the run failed before anything was saved",
    );
    expect(plain(viewOf(baselineRecord("ecommerce"))).whyNotRecalled).toBe(
      "its notebook had nothing for this situation",
    );
    expect(
      plain({
        ...viewOf(baselineRecord("ecommerce")),
        errors: ["memory recall: the notebook did not answer"],
      }).whyNotRecalled,
    ).toBe("the lookup failed, and the run recorded the problem");
  });

  it("follows the view of the page when it is not told one, and keeps the Technical words byte for byte", () => {
    const view = finished();
    expect(getView()).toBe("technical");
    expect(memoryStateOf(view).words).toBe("Memory ON, recalled 3, stored 4");
    expect(memoryStateOf({ ...view, phase: "running" }).words).toBe(
      "Memory ON, recalled 3, stored 4",
    );
    expect(memoryStateOf(readOnly(null, "completed")).words).toBe(
      "Memory ON, read-only here, recalled 3, nothing stored",
    );
    expect(memoryStateOf(viewOf(ticketing(), undefined, false)).words).toBe(
      "Memory OFF, nothing recalled",
    );
    setView("plain", { remember: false });
    expect(memoryStateOf(view).words).toBe(
      "Memory found 3 earlier lessons and saved 4 new ones.",
    );
  });
});

describe("the memory block, in Plain", () => {
  it("counts the lessons that match the plan from the fixes and the plan, not from anything else", () => {
    const record = ticketing();
    const lessons = (
      record.events.find((event) => event.kind === "recalled")?.data
        .lessons as Experience[]
    ).map((entry) => entry.id);
    const withFixes = (fixes: Record<string, string[]>) =>
      memoryBlockOf(
        viewOf({
          ...record,
          events: record.events.map((event): RunEvent =>
            event.kind === "recalled"
              ? { ...event, data: { ...event.data, fixes } }
              : event,
          ),
        }),
        "plain",
      );
    expect(withFixes({}).matched).toBe(0);
    expect(withFixes({ [lessons[0]]: ["not_in_this_plan"] }).matched).toBe(0);
    expect(withFixes({ [lessons[0]]: ["dedupe_events"] }).matched).toBe(1);
    expect(
      withFixes({
        [lessons[0]]: ["dedupe_events"],
        [lessons[1]]: ["idempotency_keys", "not_in_this_plan"],
        [lessons[2]]: ["nowhere"],
      }).matched,
    ).toBe(2);
    // Whether the record says what fixed the lessons at all, which an older record does not.
    expect(withFixes({}).fixesKnown).toBe(false);
    expect(withFixes({ unrelated: ["dedupe_events"] }).fixesKnown).toBe(false);
    expect(withFixes({ [lessons[1]]: [] }).fixesKnown).toBe(true);
  });

  it("opens with a sentence for each state, and with none for the Technical view", () => {
    const record = ticketing();
    const lessons = (
      record.events.find((event) => event.kind === "recalled")?.data
        .lessons as Experience[]
    ).map((entry) => entry.id);
    const matched = viewOf({
      ...record,
      events: record.events.map((event): RunEvent =>
        event.kind === "recalled"
          ? {
              ...event,
              data: {
                ...event.data,
                fixes: { [lessons[0]]: ["dedupe_events"] },
              },
            }
          : event,
      ),
    });
    const summary = (view: RunView, mode: "plain" | "technical" = "plain") =>
      memorySummary(memoryBlockOf(view, mode), mode);
    const withFixes = (fixes: Record<string, string[]>) =>
      viewOf({
        ...record,
        events: record.events.map((event): RunEvent =>
          event.kind === "recalled"
            ? { ...event, data: { ...event.data, fixes } }
            : event,
        ),
      });
    const elsewhere = withFixes({ [lessons[0]]: ["not_in_this_plan"] });
    expect(summary(matched)).toBe(
      "Memory helped here: 1 earlier lesson matched this plan.",
    );
    expect(summary(elsewhere)).toBe(
      "Memory had 3 earlier lessons, but none of them matched this plan.",
    );
    expect(summary({ ...elsewhere, phase: "running" })).toBe(
      "Memory has 3 earlier lessons. So far, none of them match this plan.",
    );
    // An older record does not say what fixed the lessons, so it cannot be said that none matched.
    expect(summary(viewOf(record))).toBe(
      "Memory had 3 earlier lessons, but this run's record does not say whether any of them match the plan.",
    );
    expect(summary(viewOf(record, undefined, false))).toBe(
      "Memory was off, so nothing was looked up or saved.",
    );
    expect(summary(viewOf(baselineRecord("ecommerce")))).toBe(
      "Memory found no earlier lessons: its notebook had nothing for this situation.",
    );
    expect(
      summary(
        viewOf(
          record,
          record.events.findIndex((event) => event.kind === "recalled"),
        ),
      ),
    ).toBe("Memory is looking in its notebook.");
    expect(summary(matched, "technical")).toBeNull();
  });

  it("names what was saved by its plain title, and by the builders' label in Technical", () => {
    const record = ticketing();
    const title = (failureClass: string) =>
      lessonWords(failureClass, "plain")?.title;
    expect(
      memoryBlockOf(viewOf(record), "plain").stored.map((item) => item.label),
    ).toEqual([
      title("async-payment-after-reservation-expiry"),
      title("concurrent-allocation"),
      title("duplicate-event"),
      title("payment-without-resource"),
    ]);
    expect(
      memoryBlockOf(viewOf(record), "plain").stored.every(
        (item) => item.label && !/[A-Z]{2}-[A-Z]/.test(item.label),
      ),
    ).toBe(true);
    expect(
      memoryBlockOf(viewOf(record), "technical").stored.map(
        (item) => item.label,
      ),
    ).toEqual([
      "Async payment after reservation expiry",
      "Concurrent allocation",
      "Duplicate event",
      "Payment without resource",
    ]);
  });

  it("falls back to the plain title of the test for a kind of lesson it has no words for", () => {
    const record = ticketing();
    const view = viewOf(record);
    const unknown: RunView = {
      ...view,
      rounds: view.rounds.map((round) => ({
        ...round,
        tests: round.tests.map((row) => ({
          ...row,
          result: row.result && {
            ...row.result,
            failure_class: "a-brand-new-kind",
          },
        })),
      })),
    };
    const first = memoryBlockOf(unknown, "plain").stored[0];
    expect(first.label).toBe(wordsFor("plain").test(first.testId).title);
  });
});
