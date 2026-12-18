import { describe, expect, it } from "vitest";
import realRun from "../../../results/real-test/phase5/ui-smoke/run.json";
import { recordedRun } from "../replay";
import { headlineOf } from "./headline";
import { deriveRun } from "./runView";
import { withStillFailing } from "../testing/records";

const ecommerce = recordedRun("ecommerce");
const ticketing = recordedRun("ticketing");

function roundAt(record: typeof ecommerce, count: number, number: number) {
  const round = deriveRun(record, count)?.rounds.find(
    (entry) => entry.number === number,
  );
  if (!round) throw new Error(`no round ${number} at ${count}`);
  return round;
}

describe("headlineOf", () => {
  it("is the measured number of the failing test, before and after the fix, from the evidence", () => {
    const headline = headlineOf(roundAt(ecommerce, ecommerce.events.length, 1));
    expect(headline).toEqual({
      tone: "rose",
      before: "90%",
      after: "0%",
      held: true,
      label: "Payments that timed out",
      testId: "EC-LOAD-TIMEOUT",
    });
  });

  it("does not call an improved number a fix when the test still fails after the revision", () => {
    const stuck = withStillFailing(ecommerce, "EC-LOAD-TIMEOUT");
    const headline = headlineOf(roundAt(stuck, stuck.events.length, 1));
    // The evidence still says 90% then 0%; only the verdict of the re-run differs.
    expect(headline).toMatchObject({ before: "90%", after: "0%", held: false });
  });

  it("tells a real run's fix that did not hold from the one that did", () => {
    // A real Gemini run (results/real-test/phase5/ui-smoke): round 1 took the timeouts from 90%
    // to 70%, which still fails the 1% limit; round 3 took them from 70% to 0%.
    const real = structuredClone(realRun) as unknown as typeof ecommerce;
    expect(headlineOf(roundAt(real, real.events.length, 1))).toMatchObject({
      before: "90%",
      after: "70%",
      held: false,
    });
    expect(headlineOf(roundAt(real, real.events.length, 3))).toMatchObject({
      before: "70%",
      after: "0%",
      held: true,
    });
  });

  it("has no 'after' until the Verifier has run the test again", () => {
    const failing = ecommerce.events.findIndex(
      (event) => event.kind === "test_result",
    );
    const headline = headlineOf(roundAt(ecommerce, failing + 1, 1));
    expect(headline).toMatchObject({ before: "90%", after: null, held: null });
  });

  it("says nothing while no test has been judged", () => {
    const attack = ecommerce.events.findIndex(
      (event) => event.kind === "attack",
    );
    expect(headlineOf(roundAt(ecommerce, attack + 1, 1))).toBeNull();
  });

  it("counts the tests that held when nothing was proved in the round", () => {
    const headline = headlineOf(roundAt(ticketing, ticketing.events.length, 3));
    expect(headline).toEqual({
      tone: "emerald",
      before: "1/1",
      after: null,
      held: null,
      label: "tests held",
      testId: null,
    });
  });
});
