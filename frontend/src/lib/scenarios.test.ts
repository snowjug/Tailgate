import { describe, expect, it } from "vitest";
import { SCENARIOS, storyDecisions } from "./scenarios";

describe("the guided story", () => {
  it("is played by the scripted agents unless a real provider is chosen", () => {
    const decisions = storyDecisions();
    expect(decisions.map((decision) => decision.domain)).toEqual([
      "ecommerce",
      "ticketing",
    ]);
    expect(decisions.every((decision) => decision.memory)).toBe(true);
    expect(decisions.map((decision) => decision.provider)).toEqual([
      "scripted",
      "scripted",
    ]);
    expect(decisions.some((decision) => "swarm" in decision)).toBe(false);
    expect(decisions[0].decision).toBe(SCENARIOS.ecommerce);
  });

  it("runs both chapters with the chosen real provider, without the Swarm narration", () => {
    for (const provider of ["gemini", "groq"] as const) {
      const decisions = storyDecisions(provider);
      expect(decisions).toHaveLength(2);
      for (const decision of decisions)
        expect(decision).toMatchObject({
          provider,
          memory: true,
          swarm: false,
        });
    }
  });
});
