import { describe, expect, it } from "vitest";
import realRun from "../../../results/real-test/phase5/ui-smoke/run.json";
import { recordedRun } from "../replay";
import type { TestResult } from "../types";
import { beatOf, glyphOf, sceneOf } from "./scene";
import { deriveRun } from "./runView";

const ticketing = recordedRun("ticketing");
const ecommerce = recordedRun("ecommerce");
const at = (record: typeof ticketing, count: number) => {
  const view = deriveRun(record, count);
  if (!view) throw new Error("no view");
  return sceneOf(view);
};
const kinds = ticketing.events.map((event) => event.kind);
const first = (kind: string) => kinds.indexOf(kind) + 1;

function result(overrides: Partial<TestResult>): TestResult {
  return {
    test_id: "T",
    domain: "ticketing",
    failure_class: "race",
    passed: false,
    invariant: "",
    evidence: {},
    violations: [],
    trace: [],
    seed: 1,
    countermeasures: [],
    executed: true,
    ...overrides,
  };
}

describe("glyphOf", () => {
  it("shows the broken invariant as an icon and its number, from the evidence", () => {
    expect(
      glyphOf(
        result({
          failure_class: "capacity-overload",
          evidence: { timeout_rate: 0.9 },
        }),
      ),
    ).toEqual({ icon: "gauge", value: "90%" });
    expect(
      glyphOf(
        result({
          failure_class: "async-payment-after-reservation-expiry",
          evidence: { holders: 2 },
        }),
      ),
    ).toEqual({ icon: "clock", value: "2" });
    expect(
      glyphOf(
        result({ failure_class: "duplicate-event", evidence: { claims: 5 } }),
      ),
    ).toEqual({ icon: "copy", value: "5" });
    expect(
      glyphOf(
        result({
          failure_class: "concurrent-allocation",
          evidence: { bookings: 4 },
        }),
      ),
    ).toEqual({ icon: "users", value: "4" });
  });

  it("has no number when the invariant has none, and none at all for a pass", () => {
    expect(
      glyphOf(result({ failure_class: "payment-without-resource" })),
    ).toEqual({ icon: "banknote", value: null });
    expect(
      glyphOf(
        result({
          failure_class: "duplicate-event",
          passed: true,
          evidence: { claims: 1 },
        }),
      ).value,
    ).toBeNull();
  });

  it("falls back to the first number of the violated clause for a class without a known key", () => {
    expect(
      glyphOf(
        result({
          failure_class: "duplicate-event",
          evidence: {},
          violations: ["3 releases were applied for one job"],
        }),
      ),
    ).toEqual({ icon: "copy", value: "3" });
    expect(glyphOf(result({ failure_class: "something-new" })).icon).toBe(
      "alert",
    );
  });
});

describe("sceneOf", () => {
  it("is idle before the first attack, with no layers invented", () => {
    const scene = at(ticketing, 1);
    expect(scene).toMatchObject({
      shield: "idle",
      round: 0,
      layers: [],
      tests: [],
      stored: 0,
      recalled: null,
    });
    expect(scene.beat?.kind).toBe("started");
  });

  it("shows the recalled lessons and where they came from", () => {
    const scene = at(ticketing, first("recalled"));
    expect(scene.recalled).toEqual({ count: 3, domains: ["ecommerce"] });
    expect(scene.beat?.kind).toBe("recalled");
    expect(at(ecommerce, first("recalled") || 1).recalled).toBeNull();
  });

  it("puts the attack in flight: the shield is attacked and every test is running", () => {
    const scene = at(ticketing, first("attack"));
    expect(scene.shield).toBe("attacked");
    expect(scene.round).toBe(1);
    expect(scene.current.map((test) => test.state)).toEqual([
      "running",
      "running",
    ]);
    expect(scene.beat?.testIds).toEqual(scene.current.map((test) => test.id));
    expect(scene.current.every((test) => test.glyph === null)).toBe(true);
  });

  it("cracks the shield when the Verifier proves a failure, with the broken invariant", () => {
    const scene = at(ticketing, first("test_result") + 1);
    expect(scene.shield).toBe("cracked");
    const [one, two] = scene.current;
    expect(one).toMatchObject({
      id: "TK-PAY-AFTER-EXPIRY",
      state: "failed",
      glyph: { icon: "clock", value: "2" },
      fromLesson: "ecommerce",
    });
    expect(two.state).toBe("failed");
    expect(scene.beat).toMatchObject({ kind: "test_result", passed: false });
  });

  it("adds exactly one layer per revision, holding what the Strategist added", () => {
    const events = ticketing.events;
    const index = events.findIndex((event) => event.kind === "revision");
    const before = at(ticketing, index);
    const after = at(ticketing, index + 1);
    expect(after.layers.length).toBe(before.layers.length + 1);
    const layer = after.layers[after.layers.length - 1];
    expect(layer.plan).toBe(2);
    expect(layer.items.length).toBeGreaterThan(0);
    expect(after.beat?.added).toEqual(layer.items);
    expect(after.beat?.kind).toBe("revision");
  });

  it("hardens once the re-run passes and counts stored lessons from retained events", () => {
    const done = at(ticketing, ticketing.events.length);
    expect(done.shield).toBe("hardened");
    expect(done.stored).toBe(4);
    expect(
      done.tests.every((test) => ["fixed", "passed"].includes(test.state)),
    ).toBe(true);
    expect(done.phase).toBe("completed");
  });

  it("states the final regression's verdict, not one per row: a test the Nemesis picked twice is one test", () => {
    // A real Gemini run (results/real-test/phase5/ui-smoke): the Nemesis picked EC-LOAD-TIMEOUT
    // and EC-RESERVATION-EXPIRY again in round 3, so the scene has five rows for three tests.
    const real = structuredClone(realRun) as unknown as typeof ticketing;
    const done = at(real, real.events.length);
    expect(done.tests).toHaveLength(5);
    expect(done.final).toEqual({ passing: 2, total: 3 });
    // The scripted recordings pick every test once, so there the two agree.
    const scripted = at(ticketing, ticketing.events.length);
    expect(scripted.final).toEqual({
      passing: scripted.tests.length,
      total: scripted.tests.length,
    });
  });

  it("derives the beat from the last revealed event only", () => {
    const view = deriveRun(ticketing, 5);
    expect(view).not.toBeNull();
    if (!view) return;
    expect(beatOf(view, undefined)).toBeNull();
    expect(beatOf(view, ticketing.events[4])?.sequence).toBe(
      ticketing.events[4].sequence,
    );
  });
});
