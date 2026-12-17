import { describe, expect, it } from "vitest";
import { dwell, isWaitingForModel, MODEL_WAIT_MS } from "./pacing";
import { recordedRun } from "../replay";
import { withConvergence } from "../testing/records";

const base = {
  source: "groq" as const,
  phase: "running" as const,
  following: true,
  caughtUp: true,
  idleMs: MODEL_WAIT_MS,
};

describe("isWaitingForModel", () => {
  it("shows the muted wait after about 20 seconds of silence on a real-model run", () => {
    expect(MODEL_WAIT_MS).toBe(20_000);
    expect(isWaitingForModel(base)).toBe(true);
    expect(isWaitingForModel({ ...base, source: "gemini" })).toBe(true);
    expect(isWaitingForModel({ ...base, idleMs: MODEL_WAIT_MS - 1 })).toBe(
      false,
    );
    expect(isWaitingForModel({ ...base, phase: "queued" })).toBe(true);
  });

  it("stays quiet for scripted runs, finished runs and runs nobody is following", () => {
    expect(isWaitingForModel({ ...base, source: "scripted" })).toBe(false);
    expect(isWaitingForModel({ ...base, phase: "completed" })).toBe(false);
    expect(isWaitingForModel({ ...base, phase: "failed" })).toBe(false);
    expect(isWaitingForModel({ ...base, following: false })).toBe(false);
  });

  it("is not a wait while received events are still being shown", () => {
    expect(isWaitingForModel({ ...base, caughtUp: false })).toBe(false);
  });
});

describe("dwell", () => {
  it("does not hold the next-round guess when convergence follows a re-run", () => {
    const record = withConvergence(recordedRun("ticketing"));
    const index = record.events.findIndex((item) => item.kind === "converged");
    expect(dwell(record.events[index - 1], record.events[index])).toBe(300);
    expect(dwell(record.events[index], undefined)).toBe(900);
  });
});
