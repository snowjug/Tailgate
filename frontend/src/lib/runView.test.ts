import { describe, expect, it } from "vitest";
import { recordedRun } from "../testing/legacy";
import {
  baselineRecord,
  withConvergence,
  withNotes,
  withPause,
  withResume,
  withWait,
} from "../testing/records";
import { deriveRun } from "./runView";

describe("deriveRun", () => {
  const ticketing = recordedRun("ticketing");
  const all = ticketing.events.length;

  it("rebuilds rounds, fixes and lessons from the event stream alone", () => {
    const view = deriveRun({ ...ticketing, rounds: [] }, all)!;
    expect(view.phase).toBe("completed");
    expect(view.rounds).toHaveLength(3);
    expect(view.planVersion).toBe(3);
    const first = view.rounds[0];
    expect(first.planVersion).toBe(1);
    expect(first.tests.map((row) => row.testId)).toEqual([
      "TK-PAY-AFTER-EXPIRY",
      "TK-DUP-ALLOCATION",
    ]);
    expect(first.tests.every((row) => row.result?.passed === false)).toBe(true);
    expect(first.tests.every((row) => row.rerun?.passed === true)).toBe(true);
    expect(first.added).toEqual([
      "atomic_seat_updates",
      "payment_reconciliation",
      "reservation_validation",
      "state_transition_rules",
    ]);
    expect(view.rounds[2].revision).toBeNull();
    expect(view.retained).toHaveLength(4);
    expect(view.finalRegression.every((result) => result.passed)).toBe(true);
    expect(view.recalled?.lessons).toHaveLength(3);
  });

  it("reveals only what the viewer has seen so far", () => {
    const afterAttack = deriveRun(ticketing, 4)!;
    expect(afterAttack.phase).toBe("running");
    expect(afterAttack.rounds).toHaveLength(1);
    expect(afterAttack.rounds[0].tests.map((row) => row.result)).toEqual([
      null,
      null,
    ]);
    expect(afterAttack.report).toBeNull();
    expect(afterAttack.retained).toEqual([]);

    const afterFirstResult = deriveRun(ticketing, 5)!;
    expect(afterFirstResult.rounds[0].tests[0].result?.passed).toBe(false);
    expect(afterFirstResult.rounds[0].tests[0].rerun).toBeNull();
    expect(afterFirstResult.rounds[0].revision).toBeNull();
  });

  it("reports queued, interrupted and failed runs honestly", () => {
    const queued = { ...ticketing, status: "queued" as const, events: [] };
    expect(deriveRun(queued, 0)?.phase).toBe("queued");
    const interrupted = {
      ...ticketing,
      status: "interrupted" as const,
      events: ticketing.events.slice(0, 6),
    };
    expect(deriveRun(interrupted, 3)?.phase).toBe("running");
    expect(deriveRun(interrupted, 6)?.phase).toBe("interrupted");
    expect(deriveRun(null, 0)).toBeNull();
  });

  it("collects errors from error events and from the failed completion", () => {
    const failed = {
      ...ticketing,
      status: "failed" as const,
      errors: ["Run setup failed (HindsightError)."],
      events: [
        ticketing.events[0],
        {
          sequence: 1,
          kind: "error",
          timestamp: "",
          data: { stage: "memory recall", message: "memory recall: StepError" },
        },
        {
          sequence: 2,
          kind: "completed",
          timestamp: "",
          data: {
            status: "failed",
            error: "Run setup failed (HindsightError).",
          },
        },
      ],
    };
    const view = deriveRun(failed, 3)!;
    expect(view.phase).toBe("failed");
    expect(view.errors).toEqual([
      "memory recall: StepError",
      "Run setup failed (HindsightError).",
    ]);
  });
});

describe("deriveRun with the current event contract", () => {
  it("knows the first plan was the baseline and carries no model for it", () => {
    const view = deriveRun(baselineRecord("ticketing"), 99)!;
    expect(view.openingSource).toBe("baseline");
    expect(view.rounds[0].planSource).toBe("baseline");
    expect(view.rounds[1].planSource).toBe("model");
    expect(deriveRun(recordedRun("ticketing"), 99)?.openingSource).toBe(
      "model",
    );
  });

  it("keeps deterministic clean-ups on the step they belong to", () => {
    const notes = ["ignored unsupported tests: ['EC-NOPE']"];
    const view = deriveRun(withNotes(baselineRecord("ticketing"), notes), 99)!;
    expect(view.rounds[0].attackNotes).toEqual(notes);
    expect(view.rounds[0].revisionNotes).toEqual(notes);
    expect(view.rounds[2].revisionNotes).toEqual([]);
    expect(view.openingNotes).toEqual([]);
  });

  it("records the round the run converged in and ends before max_rounds", () => {
    const view = deriveRun(withConvergence(baselineRecord("ticketing")), 99)!;
    expect(view.converged).toEqual({ round: 3, tests: 5 });
    expect(deriveRun(baselineRecord("ticketing"), 99)?.converged).toBeNull();
  });

  it("marks where a killed run was resumed", () => {
    const record = withResume(baselineRecord("ticketing"), 1);
    const next = record.events.findIndex((item) => item.kind === "resumed");
    const waiting = deriveRun(record, next + 1)!;
    expect(waiting.resumes).toEqual([1]);
    expect(waiting.pendingResume).toBe(1);
    const view = deriveRun(record, 99)!;
    expect(view.pendingResume).toBeNull();
    expect(view.rounds[1].resumedAfter).toBe(1);
    expect(view.rounds[0].resumedAfter).toBeNull();
  });

  it("lets the replayed round replace the half-finished one it restarted", () => {
    const record = baselineRecord("ticketing");
    const second = record.events.findIndex(
      (item) => item.kind === "attack" && item.data.round === 2,
    );
    const killed = record.events.slice(second, second + 2);
    const events = [
      ...record.events.slice(0, second + 2),
      { ...record.events[0], kind: "resumed", data: { rounds_done: 1 } },
      ...record.events.slice(second),
    ].map((item, sequence) => ({ ...item, sequence }));
    expect(killed.map((item) => item.kind)).toEqual(["attack", "test_result"]);
    const view = deriveRun({ ...record, events }, events.length)!;
    expect(view.rounds.map((round) => round.number)).toEqual([1, 2, 3]);
    expect(view.rounds[1].tests.every((row) => row.result)).toBe(true);
    expect(view.planVersion).toBe(3);
    expect(view.rounds[1].planVersion).toBe(2);
  });

  it("counts a lesson once even if its retention was repeated after a resume", () => {
    const record = baselineRecord("ticketing");
    const first = record.events.findIndex((item) => item.kind === "retained");
    const events = [
      ...record.events.slice(0, first + 1),
      record.events[first],
      ...record.events.slice(first + 1),
    ].map((item, sequence) => ({ ...item, sequence }));
    const view = deriveRun({ ...record, events }, events.length)!;
    expect(view.retained).toHaveLength(4);
  });
});

describe("deriveRun when the free tier stops or slows a live run", () => {
  it("shows a paused run as interrupted, with when the next request is possible", () => {
    const view = deriveRun(
      withPause(baselineRecord("ticketing"), 1, 3600),
      99,
    )!;
    expect(view.phase).toBe("interrupted");
    expect(view.paused).toMatchObject({
      waitSeconds: 3600,
      roundsDone: 1,
      until: "2026-12-16T18:00:00.000Z",
    });
    expect(view.rounds).toHaveLength(1);
    expect(view.errors).toEqual([]);
  });

  it("does not invent a time when the wait is unknown", () => {
    const view = deriveRun(
      withPause(baselineRecord("ticketing"), 1, null),
      99,
    )!;
    expect(view.paused).toMatchObject({ waitSeconds: null, until: null });
  });

  it("is no longer paused once the run resumes", () => {
    const paused = withPause(baselineRecord("ticketing"), 1);
    const resumed = {
      ...paused,
      status: "running" as const,
      events: [
        ...paused.events,
        {
          sequence: paused.events.length,
          kind: "resumed",
          timestamp: "2026-12-16T19:00:00+00:00",
          data: { rounds_done: 1 },
        },
      ],
    };
    const view = deriveRun(resumed, 99)!;
    expect(view.phase).toBe("running");
    expect(view.paused).toBeNull();
    expect(view.pendingResume).toBe(1);
  });

  it("shows a wait only until the run does something else", () => {
    const record = withWait(baselineRecord("ticketing"), 2, 40);
    const wait = record.events.findIndex((item) => item.kind === "waiting");
    expect(deriveRun(record, wait)?.waiting).toBeNull();
    expect(deriveRun(record, wait + 1)?.waiting).toBe(40);
    expect(deriveRun(record, wait + 2)?.waiting).toBeNull();
  });
});
