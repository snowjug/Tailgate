import { describe, expect, it } from "vitest";
import { recordedRun } from "../replay";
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
