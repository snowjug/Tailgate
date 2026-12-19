import { describe, expect, it } from "vitest";
import { baselineRecord } from "../testing/records";
import type { Experience, RunEvent, RunRecord } from "../types";
import { deriveRun, type RunView } from "./runView";
import { groupLessons, memoryBlockOf, memoryStateOf } from "./memoryState";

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
});
