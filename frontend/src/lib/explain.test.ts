import { describe, expect, it } from "vitest";
import { recordedRun } from "../testing/legacy";
import type { TestResult } from "../types";
import {
  addedCountermeasures,
  evidenceStats,
  formatEvidenceValue,
  swarmState,
  traceSteps,
  violationsOf,
} from "./explain";
import { deriveRun } from "./runView";

const ecommerce = deriveRun(recordedRun("ecommerce"), 99)!;
const ticketing = deriveRun(recordedRun("ticketing"), 99)!;

function row(view: typeof ecommerce, testId: string) {
  const found = view.rounds
    .flatMap((round) => round.tests)
    .find((entry) => entry.testId === testId);
  if (!found?.result || !found.rerun) throw new Error(`missing ${testId}`);
  return { before: found.result, after: found.rerun };
}

describe("violationsOf", () => {
  it("lists the violated invariant clauses in plain sentences", () => {
    const { before } = row(ticketing, "TK-PAY-AFTER-EXPIRY");
    expect(violationsOf(before)).toEqual([
      "2 customers hold the same seat (limit 1)",
      "The late payment re-claimed a seat after its seat hold expired",
      "The payment for an expired seat hold was never refunded",
      "Payment state is 'paid' but its reservation expired (expected 'refunded')",
    ]);
  });

  it("is empty for a passing test and falls back for older records", () => {
    const { before, after } = row(ticketing, "TK-DUP-ALLOCATION");
    expect(violationsOf(after)).toEqual([]);
    const legacy: TestResult = { ...before, violations: undefined };
    expect(violationsOf(legacy)).toEqual([
      "The invariant “At most one booking per seat” was violated.",
    ]);
  });
});

describe("evidenceStats", () => {
  it("prefers the numbers that changed once the fix was verified", () => {
    const { before, after } = row(ecommerce, "EC-LOAD-TIMEOUT");
    expect(evidenceStats(before, after)).toEqual([
      {
        key: "timeout_rate",
        label: "Payments that timed out",
        before: "90%",
        after: "0%",
        changed: true,
      },
      {
        key: "retries",
        label: "Customer retries",
        before: "9,000",
        after: "0",
        changed: true,
      },
      {
        key: "capacity",
        label: "Payment workers available",
        before: "1,000",
        after: "4,000",
        changed: true,
      },
    ]);
  });

  it("falls back to the most telling raw numbers before any re-run exists", () => {
    const { before } = row(ecommerce, "EC-LOAD-TIMEOUT");
    const stats = evidenceStats(before, null);
    expect(stats.map((stat) => stat.key)).toEqual([
      "timeout_rate",
      "retries",
      "capacity",
    ]);
    expect(stats.every((stat) => stat.after === null && !stat.changed)).toBe(
      true,
    );
  });

  it("uses domain words and test-specific labels", () => {
    const seat = row(ticketing, "TK-PAY-AFTER-EXPIRY");
    expect(evidenceStats(seat.before, seat.after)[0]).toMatchObject({
      label: "Customers holding the same seat",
      before: "2",
      after: "1",
    });
    const duplicate = row(ecommerce, "EC-DUPLICATE-CALLBACK");
    const labels = evidenceStats(duplicate.before, duplicate.after).map(
      (stat) => stat.label,
    );
    expect(labels).toContain("Stock allocations for one payment");
  });
});

describe("formatEvidenceValue", () => {
  it("renders booleans, rates, counts and empty owners in words", () => {
    expect(formatEvidenceValue("refunded", false)).toBe("no");
    expect(formatEvidenceValue("refunded", true)).toBe("yes");
    expect(formatEvidenceValue("timeout_rate", 0.123)).toBe("12.3%");
    expect(formatEvidenceValue("orders", 10000)).toBe("10,000");
    expect(formatEvidenceValue("seat", "")).toBe("nobody");
    expect(formatEvidenceValue("payment_state", "paid")).toBe("paid");
  });
});

describe("traceSteps", () => {
  it("turns trace lines into a timeline and folds exact repeats", () => {
    expect(
      traceSteps([
        "0.0000: payment arrival",
        "0.0000: payment arrival",
        "0.6394: customer A reads free seat",
        "no timestamp here",
      ]),
    ).toEqual([
      { at: "0.00s", text: "payment arrival", count: 2 },
      { at: "0.64s", text: "customer A reads free seat", count: 1 },
      { at: null, text: "no timestamp here", count: 1 },
    ]);
  });
});

describe("addedCountermeasures", () => {
  it("returns only what the re-run had that the failing run lacked", () => {
    const { before, after } = row(ticketing, "TK-PAID-NO-SEAT");
    expect(addedCountermeasures(before, after)).toEqual([
      "compensating_refund",
      "dedupe_events",
      "idempotency_keys",
    ]);
    expect(addedCountermeasures(before, null)).toEqual([]);
  });
});

describe("swarmState", () => {
  const ticketingRecord = recordedRun("ticketing");
  const full = deriveRun(ticketingRecord, ticketingRecord.events.length)!;

  it("shows the hypothetical consequences when the Swarm narrated the failures", () => {
    expect(swarmState(full.request, full.rounds[0])).toBe("shown");
  });

  it("says narration was off instead of leaving the panel blank", () => {
    const off = { ...full.request, swarm: false };
    expect(swarmState(off, full.rounds[0])).toBe("off");
  });

  it("is silent for rounds without a failure and while the Swarm may still be writing", () => {
    expect(swarmState(full.request, full.rounds[2])).toBe("none");
    const midway = deriveRun(ticketingRecord, 5)!;
    const bare = { ...midway.rounds[0], consequences: [] };
    expect(swarmState(midway.request, bare)).toBe("pending");
  });

  it("flags a failure the Swarm produced nothing for once the round is over", () => {
    const missing = { ...full.rounds[0], consequences: [] };
    expect(swarmState(full.request, missing)).toBe("missing");
  });
});
