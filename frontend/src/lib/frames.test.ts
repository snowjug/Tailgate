import { describe, expect, it } from "vitest";
import { recordedRun } from "../replay";
import type { RunEvent } from "../types";
import { filled, framesOf } from "./frames";

const event = (kind: string, data: Record<string, unknown> = {}): RunEvent => ({
  sequence: 0,
  kind,
  timestamp: "2026-12-16T17:00:00+00:00",
  data,
});
const outcome = (passed: boolean) => ({
  test_id: "T-1",
  passed,
  evidence: {},
  trace: [],
});

describe("framesOf", () => {
  it("cuts the recorded e-commerce run into its opening, three rounds and the memory writes", () => {
    const record = recordedRun("ecommerce");
    const frames = framesOf(record.events);
    expect(frames.map((frame) => [frame.part, frame.round])).toEqual([
      ["opening", null],
      ["round", 1],
      ["round", 2],
      ["round", 3],
      ["closing", null],
    ]);
    // The frames tile the scrubber without a gap or an overlap.
    expect(frames[0].start).toBe(0);
    expect(frames[frames.length - 1].end).toBe(record.events.length);
    frames.slice(1).forEach((frame, index) => {
      expect(frame.start).toBe(frames[index].end);
    });
    // Every round of the recording found a failure and the re-run after the revision held.
    for (const frame of frames.filter((item) => item.part === "round")) {
      expect(frame.found).toBe("failed");
      expect(frame.after).toBe("passed");
      expect(frame.split).toBeGreaterThan(0);
      expect(frame.split).toBeLessThan(1);
    }
    expect(frames[0].found).toBe("pending");
    expect(frames[4].found).toBe("pending");
  });

  it("puts the fix where the revision is: the attack comes before it, the re-run after", () => {
    const frames = framesOf([
      event("attack", { round: 1 }),
      event("test_result", { round: 1, result: outcome(false) }),
      event("revision", { round: 1 }),
      event("regression", { round: 1, results: [outcome(true)] }),
    ]);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({
      part: "round",
      start: 0,
      end: 4,
      found: "failed",
      after: "passed",
      split: 0.5,
    });
  });

  it("shows a fix that did not hold, and a round that needed none", () => {
    const frames = framesOf([
      event("attack", { round: 1 }),
      event("test_result", { round: 1, result: outcome(false) }),
      event("regression", {
        round: 1,
        results: [outcome(true), outcome(false)],
      }),
      event("attack", { round: 2 }),
      event("test_result", { round: 2, result: outcome(true) }),
    ]);
    expect(frames.map((frame) => [frame.found, frame.after])).toEqual([
      ["failed", "failed"],
      ["passed", null],
    ]);
    expect(frames[1].split).toBe(1);
  });

  it("keeps events that carry no round inside the round that is open, and says nothing without rounds", () => {
    const frames = framesOf([
      event("attack", { round: 1 }),
      event("memory_op"),
      event("test_result", { round: 1, result: outcome(true) }),
    ]);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ start: 0, end: 3, found: "passed" });
    expect(framesOf([event("started"), event("completed")])).toEqual([]);
  });
});

describe("filled", () => {
  it("is how much of the frame has been revealed, never outside 0 to 1", () => {
    const frame = framesOf([
      event("attack", { round: 1 }),
      event("test_result", { round: 1, result: outcome(true) }),
      event("revision", { round: 1 }),
    ])[0];
    expect(filled(frame, -3)).toBe(0);
    expect(filled(frame, 1)).toBeCloseTo(1 / 3);
    expect(filled(frame, 99)).toBe(1);
  });
});
