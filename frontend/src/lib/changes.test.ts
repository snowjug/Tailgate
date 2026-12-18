import { describe, expect, it } from "vitest";
import { baselineRecord } from "../testing/records";
import { listOf, plain, provedTests, roundChange, runChanges } from "./changes";
import { deriveRun, type RoundView, type RunView } from "./runView";

function viewOf(domain: "ecommerce" | "ticketing"): RunView {
  const record = baselineRecord(domain);
  const view = deriveRun(record, record.events.length);
  if (!view) throw new Error("no view");
  return view;
}
const sentences = (round: RoundView, settled = true) =>
  roundChange(round, settled).lines.map((line) => plain(line.parts));

describe("what changed in a round", () => {
  it("says what was attacked, what failed at which number and now passes, and what the plan added", () => {
    const [first] = viewOf("ecommerce").rounds;
    expect(sentences(first)).toEqual([
      "Attacked EC-LOAD-TIMEOUT.",
      "EC-LOAD-TIMEOUT failed (payments that timed out: 90%) and now passes (0%).",
      "Added capacity_increase and waiting_queue.",
    ]);
  });

  it("keeps ids apart from the words, so the page can set them as code", () => {
    const [first] = viewOf("ecommerce").rounds;
    const ids = roundChange(first).lines.flatMap((line) =>
      line.parts.flatMap((part) => (typeof part === "string" ? [] : [part.id])),
    );
    expect(ids).toEqual([
      "EC-LOAD-TIMEOUT",
      "EC-LOAD-TIMEOUT",
      "capacity_increase",
      "waiting_queue",
    ]);
  });

  it("names every failure of a round and says when nothing broke", () => {
    const rounds = viewOf("ticketing").rounds;
    expect(sentences(rounds[0])).toContain(
      "TK-DUP-ALLOCATION failed (bookings committed for one seat: 4) and now passes (1).",
    );
    expect(
      sentences(rounds[0]).filter((s) => s.includes("failed")),
    ).toHaveLength(2);
    expect(sentences(rounds[2])).toContain(
      "Nothing broke: every attacked test held.",
    );
  });

  it("does not call a number that improved a fix: a test that still fails says so", () => {
    const [first] = viewOf("ecommerce").rounds;
    const stillFailing: RoundView = {
      ...first,
      tests: first.tests.map((row) => ({
        ...row,
        rerun: row.rerun
          ? {
              ...row.rerun,
              passed: false,
              evidence: { ...row.rerun.evidence, timeout_rate: 0.4 },
            }
          : null,
      })),
    };
    expect(sentences(stillFailing)[1]).toBe(
      "EC-LOAD-TIMEOUT failed (payments that timed out: 90%) and still fails (40%).",
    );
  });

  it("says a failed test has not been re-run yet while the run is going, and was not re-run once it is over", () => {
    const [first] = viewOf("ecommerce").rounds;
    const waiting: RoundView = {
      ...first,
      revision: null,
      tests: first.tests.map((row) => ({ ...row, rerun: null })),
    };
    expect(sentences(waiting, false)[1]).toMatch(
      /; the Verifier has not re-run it yet\.$/,
    );
    expect(sentences(waiting, true)[1]).toMatch(/ and was not re-run\.$/);
    expect(sentences(waiting).some((text) => text.startsWith("Added"))).toBe(
      false,
    );
  });

  it("says what a plan removed, and that a plan which did not change added nothing", () => {
    const [first] = viewOf("ecommerce").rounds;
    const plan = { ...first.plan, countermeasures: ["a", "b"] };
    const swapped: RoundView = {
      ...first,
      plan,
      revision: { ...plan, countermeasures: ["b", "c", "d"] },
    };
    expect(sentences(swapped).at(-1)).toBe("Added c and d. Removed a.");
    const same: RoundView = { ...first, plan, revision: plan };
    expect(sentences(same).at(-1)).toBe(
      "Added nothing: the plan did not change.",
    );
  });

  it("is built from ids and numbers only: nothing a model wrote reaches a sentence", () => {
    const [first] = viewOf("ecommerce").rounds;
    const prose: RoundView = {
      ...first,
      hypothesis: "MODEL-HYPOTHESIS-TEXT",
      rationale: "MODEL-RATIONALE-TEXT",
      attackNotes: ["MODEL-NOTE-TEXT"],
      revisionNotes: ["MODEL-REVISION-NOTE"],
      plan: { ...first.plan, plan_summary: "MODEL-SUMMARY-TEXT" },
    };
    expect(sentences(prose).join(" ")).not.toMatch(/MODEL-/);
  });

  it("covers every round of a run, in order", () => {
    const changes = runChanges(viewOf("ticketing"));
    expect(changes.map((change) => change.round)).toEqual([1, 2, 3]);
  });
});

describe("lists", () => {
  it.each([
    [["a"], "a"],
    [["a", "b"], "a and b"],
    [["a", "b", "c"], "a, b and c"],
  ])("%j reads %s", (ids, text) => {
    expect(plain(listOf(ids))).toBe(text);
  });
});

describe("failures proven", () => {
  it("counts a test once however many rounds it failed in", () => {
    const view = viewOf("ticketing");
    const [first] = view.rounds;
    const again: RunView = { ...view, rounds: [...view.rounds, first] };
    expect(provedTests(view)).toHaveLength(4);
    expect(provedTests(again)).toEqual(provedTests(view));
  });
});
