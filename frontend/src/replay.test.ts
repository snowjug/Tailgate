import { describe, expect, it } from "vitest";
import { recordedPrefix, recordedRun } from "./replay";

describe("honest recorded replay", () => {
  it("uses executed scripted evidence and does not reveal the report early", () => {
    const run = recordedRun("ecommerce");
    expect(run.source).toBe("scripted");
    expect(run.rounds).toHaveLength(3);
    const beginning = recordedPrefix(run, 0);
    expect(beginning.rounds).toEqual([]);
    expect(beginning.final_regression).toEqual([]);
    expect(beginning.report).toEqual({});
    const full = recordedPrefix(run, run.events.length);
    expect(full.status).toBe("completed");
    expect(
      full.final_regression.every((result) => result.executed && result.passed),
    ).toBe(true);
    beginning.request.decision = "mutated fixture";
    expect(recordedRun("ecommerce").request.decision).not.toBe(
      "mutated fixture",
    );
  });

  it("records cross-domain experience rather than inventing a memory for replay", () => {
    const run = recordedRun("ticketing");
    expect(run.lessons.some((lesson) => lesson.domain === "ecommerce")).toBe(
      true,
    );
    expect(run.request.memory).toBe(true);
  });
});
