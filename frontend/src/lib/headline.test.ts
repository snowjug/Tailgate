import { describe, expect, it } from "vitest";
import { recordedRun } from "../replay";
import { headlineOf } from "./headline";
import { deriveRun } from "./runView";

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
      label: "Payments that timed out",
      testId: "EC-LOAD-TIMEOUT",
    });
  });

  it("has no 'after' until the Verifier has run the test again", () => {
    const failing = ecommerce.events.findIndex(
      (event) => event.kind === "test_result",
    );
    const headline = headlineOf(roundAt(ecommerce, failing + 1, 1));
    expect(headline).toMatchObject({ before: "90%", after: null });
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
      label: "tests held",
      testId: null,
    });
  });
});
