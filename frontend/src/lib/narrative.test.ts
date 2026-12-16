import { describe, expect, it } from "vitest";
import { recordedRun } from "../replay";
import { nowStatus, storyProgress } from "./narrative";
import { deriveRun } from "./runView";

const ticketing = recordedRun("ticketing");
const ecommerce = recordedRun("ecommerce");
const at = (record: typeof ticketing, count: number) =>
  nowStatus(deriveRun(record, count));

describe("nowStatus", () => {
  it("names the actor and step for every phase of the ticketing story", () => {
    expect(at(ticketing, 1)).toMatchObject({
      actor: "historian",
      headline: "Historian is recalling verified lessons from Hindsight",
    });
    expect(at(ticketing, 2)).toMatchObject({
      actor: "strategist",
      headline: "Strategist is drafting the opening plan",
      outcome: {
        text: "Recalled 3 verified lessons from E-commerce",
      },
    });
    expect(at(ticketing, 3)).toMatchObject({
      actor: "nemesis",
      headline: "Nemesis is choosing an attack against plan v1",
      round: 1,
      rounds: 3,
      step: "attack",
    });
    expect(at(ticketing, 4)).toMatchObject({
      actor: "verifier",
      headline: "Verifier is executing TK-PAY-AFTER-EXPIRY (seed 42)",
      step: "proof",
    });
    const second = at(ticketing, 5);
    expect(second.headline).toBe(
      "Verifier is executing TK-DUP-ALLOCATION (seed 42)",
    );
    expect(second.outcome?.tone).toBe("bad");
    expect(second.outcome?.text).toMatch(
      /^TK-PAY-AFTER-EXPIRY failed: 2 customers hold the same seat/,
    );
    expect(at(ticketing, 6).headline).toBe(
      "Strategist is revising the plan after a verified failure",
    );
    expect(at(ticketing, 9).headline).toBe(
      "Verifier is re-running 2 earlier tests against plan v2",
    );
    expect(at(ticketing, 10)).toMatchObject({
      headline: "Nemesis is choosing an attack against plan v2",
      round: 2,
      rounds: 3,
      outcome: { tone: "good", text: "Plan v2 re-run: 2 of 2 pass" },
    });
  });

  it("shows a clean round as a re-run, not as a revision", () => {
    expect(at(ticketing, 19).headline).toBe(
      "Verifier is re-running 5 earlier tests against plan v3",
    );
  });

  it("counts lessons being stored from the failures the Verifier proved", () => {
    expect(at(ticketing, 20).headline).toBe(
      "Historian is storing a verified lesson in Hindsight (1 of 4)",
    );
    expect(at(ticketing, 23).headline).toBe(
      "Historian is storing a verified lesson in Hindsight (4 of 4)",
    );
    expect(at(ticketing, 24).headline).toBe(
      "Verifier is assembling the final report",
    );
  });

  it("ends with an evidence-based summary, never a bare success", () => {
    const done = at(ticketing, ticketing.events.length);
    expect(done.actor).toBe("done");
    expect(done.headline).toBe(
      "Run complete · plan v3 passes 5 of 5 executed checks",
    );
    expect(done.working).toBe(false);
  });

  it("says memory is off instead of pretending to recall", () => {
    const withoutMemory = {
      ...ecommerce,
      request: { ...ecommerce.request, memory: false },
      events: ecommerce.events.filter((event) => event.kind !== "recalled"),
    };
    expect(at(withoutMemory, 1)).toMatchObject({
      actor: "strategist",
      headline: "Strategist is drafting the opening plan",
    });
  });

  it("handles idle, queued, failed and interrupted runs", () => {
    expect(nowStatus(null).headline).toBe("No simulation running");
    const queued = { ...ticketing, status: "queued" as const, events: [] };
    expect(nowStatus(deriveRun(queued, 0)).headline).toBe(
      "Waiting for the backend to start the run",
    );
    const interrupted = {
      ...ticketing,
      status: "interrupted" as const,
      events: ticketing.events.slice(0, 4),
    };
    expect(nowStatus(deriveRun(interrupted, 4)).actor).toBe("problem");
  });
});

describe("storyProgress", () => {
  const states = (steps: ReturnType<typeof storyProgress>) =>
    steps.map((step) => `${step.id}:${step.state}`);

  it("starts with nothing done and marks the active step", () => {
    const steps = storyProgress([], "attack");
    expect(states(steps)).toEqual([
      "decision:pending",
      "attack:pending",
      "proof:pending",
      "lesson:pending",
      "reuse:pending",
    ]);
    expect(steps.find((step) => step.current)?.id).toBe("attack");
  });

  it("only credits a lesson once a verified one is stored, and reuse once it crosses domains", () => {
    const first = deriveRun(ecommerce, ecommerce.events.length);
    expect(states(storyProgress([first], null))).toEqual([
      "decision:done",
      "attack:done",
      "proof:done",
      "lesson:done",
      "reuse:pending",
    ]);
    const second = deriveRun(ticketing, ticketing.events.length);
    const story = storyProgress([first, second], null);
    expect(states(story).every((entry) => entry.endsWith(":done"))).toBe(true);
    expect(story[4].caption).toBe("3 lessons from E-commerce");
    expect(story[3].caption).toBe("7 lessons stored");
  });

  it("does not claim steps a Memory OFF run cannot reach", () => {
    const off = {
      ...ecommerce,
      request: { ...ecommerce.request, memory: false },
      events: ecommerce.events.filter(
        (event) => !["recalled", "retained"].includes(event.kind),
      ),
    };
    const steps = storyProgress([deriveRun(off, off.events.length)], null);
    expect(states(steps).slice(3)).toEqual(["lesson:off", "reuse:off"]);
    expect(steps[3].caption).toBe("Needs Memory ON");
  });
});
