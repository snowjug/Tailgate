import { describe, expect, it } from "vitest";
import { recordedRun, recordedStory } from "./replay";

describe("honest recorded replay", () => {
  it("replays executed scripted evidence, labelled as scripted", () => {
    const [ecommerce, ticketing] = recordedStory();
    for (const run of [ecommerce, ticketing]) {
      expect(run.source).toBe("scripted");
      expect(run.status).toBe("completed");
      expect(run.rounds).toHaveLength(3);
      expect(
        run.final_regression.every(
          (result) => result.executed && result.passed,
        ),
      ).toBe(true);
    }
    ecommerce.request.decision = "mutated fixture";
    expect(recordedRun("ecommerce").request.decision).not.toBe(
      "mutated fixture",
    );
  });

  it("tells one story: the lessons e-commerce retained are the ones ticketing recalls", () => {
    const [ecommerce, ticketing] = recordedStory();
    expect(ecommerce.request.memory && ticketing.request.memory).toBe(true);
    expect(ecommerce.retained).toHaveLength(3);
    // Hindsight returns several facts per stored document, so the same lesson can repeat.
    const recalled = [...new Set(ticketing.lessons.map((lesson) => lesson.id))];
    expect(recalled.sort()).toEqual([...ecommerce.retained].sort());
    expect(ticketing.lessons.every((l) => l.domain === "ecommerce")).toBe(true);
  });

  it("carries the Hindsight calls it really made, each with its measured latency", () => {
    const [ecommerce, ticketing] = recordedStory();
    const calls = (run: typeof ecommerce) =>
      run.events
        .filter((event) => event.kind === "memory_op")
        .map((event) => event.data);
    expect(calls(ecommerce).map((call) => call.op)).toEqual([
      "create_bank",
      "recall",
      "reflect",
      "retain",
      "retain",
      "retain",
    ]);
    expect(calls(ticketing).map((call) => call.op)).toEqual([
      "recall",
      "reflect",
      "retain",
      "retain",
      "retain",
      "retain",
    ]);
    for (const call of [...calls(ecommerce), ...calls(ticketing)]) {
      expect(call.source).toBe("hindsight");
      expect(call.ok).toBe(true);
      expect(Number(call.latency_ms)).toBeGreaterThan(0);
    }
  });
});
