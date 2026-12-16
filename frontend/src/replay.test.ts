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
    expect(ticketing.lessons.map((lesson) => lesson.id).sort()).toEqual(
      [...ecommerce.retained].sort(),
    );
    expect(ticketing.lessons.every((l) => l.domain === "ecommerce")).toBe(true);
  });
});
