import { describe, expect, it } from "vitest";
import { baselineRecord } from "../testing/records";
import type { RunRecord } from "../types";
import { readPair, requestsOf } from "./pair";
import { deriveRun, type RunView } from "./runView";

function viewOf(record: RunRecord, memory: boolean): RunView {
  const view = deriveRun(
    { ...record, request: { ...record.request, memory } },
    record.events.length,
  );
  if (!view) throw new Error("no view");
  return view;
}
const record = () => baselineRecord("ticketing");
const pairOf = () => ({
  off: viewOf(record(), false),
  on: viewOf(record(), true),
});
const ready = (off: RunView | null, on: RunView | null) => {
  const reading = readPair(off, on);
  if (!reading.ready) throw new Error(reading.why);
  return reading.delta;
};
const failing = (view: RunView, count: number): RunView => ({
  ...view,
  finalRegression: view.finalRegression.map((result, index) =>
    index < count ? { ...result, passed: false } : result,
  ),
});

describe("Memory OFF against Memory ON, from numbers only", () => {
  it("lays out the numbers of both runs and what only memory changed", () => {
    const { off, on } = pairOf();
    const delta = ready(off, on);
    expect(
      Object.fromEntries(delta.rows.map((row) => [row.key, [row.off, row.on]])),
    ).toEqual({
      failures: ["4", "4"],
      checks: ["5 of 5", "5 of 5"],
      rounds: ["3", "3"],
      requests: ["none (scripted)", "none (scripted)"],
      recalled: ["0", "3"],
      stored: ["0", "4"],
    });
  });

  it("says plainly that there is no difference when there is none", () => {
    const { off, on } = pairOf();
    const delta = ready(off, on);
    expect(delta.identical).toBe(true);
    expect(delta.headline).toMatch(/^No difference: /);
  });

  it("says Memory ON ended with fewer failing checks, with both numbers", () => {
    const { off, on } = pairOf();
    const delta = ready(failing(off, 2), on);
    expect(delta.identical).toBe(false);
    expect(delta.headline).toBe(
      "Memory ON ended with fewer failing checks: 0 against 2 without memory.",
    );
  });

  it("says when Memory ON did worse", () => {
    const { off, on } = pairOf();
    const delta = ready(failing(off, 0), failing(on, 1));
    expect(delta.headline).toBe(
      "Memory ON did worse here: 1 check still failing against 0 without memory.",
    );
  });

  it("says when both ended with failing checks, and when every check passed, if the runs differ in anything else", () => {
    const { off, on } = pairOf();
    const trimmed: RunView = {
      ...off,
      finalPlan: off.finalPlan && {
        ...off.finalPlan,
        countermeasures: off.finalPlan.countermeasures.slice(1),
      },
    };
    expect(ready(failing(trimmed, 2), failing(on, 2)).headline).toBe(
      "Both runs ended with 2 failing checks.",
    );
    expect(ready(trimmed, on).headline).toBe(
      "Both runs ended with every check passing.",
    );
  });

  it("makes no better or worse claim about runs that attacked different tests", () => {
    const { off, on } = pairOf();
    const other: RunView = {
      ...on,
      rounds: on.rounds.map((round, index) =>
        index === 0
          ? {
              ...round,
              tests: round.tests.map((row) => ({ ...row, testId: "OTHER" })),
            }
          : round,
      ),
    };
    const delta = ready(failing(off, 1), other);
    expect(delta.notAlike).toMatch(/did not attack the same tests/);
    expect(delta.headline).toBe(
      "Memory ON ended with 5 of 5 checks passing and Memory OFF with 4 of 5 checks passing.",
    );
    expect(delta.headline).not.toMatch(/worse|fewer/);
  });

  it("lists the countermeasures only one plan ended with", () => {
    const { off, on } = pairOf();
    const trimmed: RunView = {
      ...off,
      finalPlan: off.finalPlan && {
        ...off.finalPlan,
        countermeasures: off.finalPlan.countermeasures.slice(1),
      },
    };
    const delta = ready(trimmed, on);
    expect(delta.plan.onlyOn).toEqual([on.finalPlan?.countermeasures[0]]);
    expect(delta.plan.onlyOff).toEqual([]);
    expect(delta.identical).toBe(false);
  });

  it("reports rounds and model requests only where they differ", () => {
    const { off, on } = pairOf();
    const done = (view: RunView, requests: number): RunView => ({
      ...view,
      source: "gemini",
      events: view.events.map((event) =>
        event.kind === "completed"
          ? { ...event, data: { ...event.data, requests } }
          : event,
      ),
    });
    const delta = ready(done(off, 9), {
      ...done(on, 6),
      rounds: on.rounds.slice(0, 2),
    });
    expect(delta.details).toEqual([
      "Memory ON needed fewer rounds (2 against 3).",
      "Memory ON spent fewer model requests (6 against 9).",
    ]);
    expect(ready(done(off, 7), done(on, 7)).details).toEqual([]);
  });

  it("waits for both runs, and says which one failed or was interrupted", () => {
    const { off, on } = pairOf();
    const reading = (a: RunView | null, b: RunView | null) =>
      readPair(a, b).ready ? "ready" : (readPair(a, b) as { why: string }).why;
    expect(reading(off, null)).toMatch(/Both runs have to finish/);
    expect(reading({ ...off, phase: "running" }, on)).toMatch(/have to finish/);
    expect(reading(off, { ...on, phase: "failed" })).toBe(
      "Memory ON failed, so there is nothing to compare.",
    );
    expect(reading({ ...off, phase: "interrupted" }, on)).toBe(
      "Memory OFF was interrupted; resume it to compare the two.",
    );
  });
});

describe("model requests", () => {
  it("counts a live run's requests, and says when there is no count", () => {
    const { on } = pairOf();
    const live = (requests: unknown): RunView => ({
      ...on,
      source: "gemini",
      events: on.events.map((event) =>
        event.kind === "completed"
          ? { ...event, data: { ...event.data, requests } }
          : event,
      ),
    });
    expect(requestsOf(live(7))).toEqual({ count: 7, text: "7" });
    expect(requestsOf(live(null)).text).toBe("not counted");
    expect(requestsOf(on)).toEqual({ count: null, text: "none (scripted)" });
    expect(requestsOf({ ...live(7), resumes: [2] }).text).toBe(
      "not counted (the run was resumed)",
    );
  });
});
