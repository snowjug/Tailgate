import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  analysis,
  entry,
  gemini,
  invalid,
  partial,
} from "../../testing/manifests";
import type {
  Analysis,
  BenchmarkEntry,
  Direction,
  Manifest,
  Outcome,
} from "../../types";
import { answerOf, OUTCOMES, pairsOf, plannedOf, tallyOf } from "./answer";
import { plainNames } from "./names";

// An analysis whose seven measures went the way `outcomes` says. The verdict is what the server
// computes from the rows (tailgate/evidence.py: verdict_of), so the two always agree.
function going(outcomes: Outcome[], pairs = 5, target = 5): Analysis {
  const made = analysis(pairs, target);
  made.metrics = made.metrics.map((row, index) => ({
    ...row,
    outcome: outcomes[index],
  }));
  const count = (outcome: Outcome) =>
    outcomes.filter((candidate) => candidate === outcome).length;
  const total = outcomes.length;
  made.verdict = {
    better: count("better"),
    equal: count("equal"),
    worse: count("worse"),
    unmeasurable: count("unmeasurable"),
    total,
    not_better: total - count("better"),
    headline: `Memory ON was not better on ${total - count("better")} of ${total} metrics`,
    detail: "a sentence the server wrote",
  };
  return made;
}

const ALL_BETTER = going(Array<Outcome>(7).fill("better"));
const MIXED = going([
  "better",
  "worse",
  "equal",
  "unmeasurable",
  "better",
  "worse",
  "worse",
]);
const NONE_BETTER = going([
  "equal",
  "worse",
  "worse",
  "unmeasurable",
  "equal",
  "equal",
  "worse",
]);

const textOf = (answer: NonNullable<ReturnType<typeof answerOf>>) =>
  [answer.tested, answer.honest, answer.breakdown ?? "", answer.limit].join(
    " ",
  );
const numbersIn = (text: string) => (text.match(/\d+/g) ?? []).map(Number);

describe("the short answer, built from the outcomes the server computed", () => {
  it("says Memory did better on all of them only when every measure was better, and nothing more", () => {
    const answer = answerOf(entry({ analysis: ALL_BETTER }))!;
    expect(answer.tested).toBe("We tested it 5 times each way.");
    expect(answer.honest).toBe(
      "The honest answer: Memory did better on all 7 measures.",
    );
    expect(answer.breakdown).toBeNull();
    expect(answer.counts.map(({ outcome, count }) => [outcome, count])).toEqual(
      [
        ["better", 7],
        ["equal", 0],
        ["worse", 0],
        ["unmeasurable", 0],
      ],
    );
  });

  it("says a mixed result as not better on some, and how many were better, the same, worse and not compared", () => {
    const answer = answerOf(entry({ analysis: MIXED }))!;
    expect(answer.honest).toBe(
      "The honest answer: Memory was not better on 5 of the 7 measures.",
    );
    expect(answer.breakdown).toBe(
      "It did better on 2, made no difference on 1, did worse on 3, and could not be compared on 1.",
    );
    expect(answer.counts.map(({ count }) => count)).toEqual([2, 1, 3, 1]);
    expect(answer.counts.map(({ label }) => label)).toEqual([
      "better",
      "no difference",
      "worse",
      "could not be compared",
    ]);
  });

  it("says it was not better on any when none was, with the other counts beside it", () => {
    const answer = answerOf(entry({ analysis: NONE_BETTER }))!;
    expect(answer.honest).toBe(
      "The honest answer: Memory was not better on any of the 7 measures.",
    );
    expect(answer.breakdown).toBe(
      "It did better on 0, made no difference on 3, did worse on 3, and could not be compared on 1.",
    );
  });

  it("counts the measures from their outcomes, the same numbers as the server's verdict", () => {
    for (const made of [ALL_BETTER, MIXED, NONE_BETTER]) {
      const tally = tallyOf(made);
      expect(tally).toEqual({
        better: made.verdict.better,
        equal: made.verdict.equal,
        worse: made.verdict.worse,
        unmeasurable: made.verdict.unmeasurable,
        total: made.verdict.total,
        notBetter: made.verdict.not_better,
      });
    }
  });

  it("never states a number that is not in the data, for every way seven measures can go", () => {
    let checked = 0;
    for (let better = 0; better <= 7; better++)
      for (let equal = 0; better + equal <= 7; equal++)
        for (let worse = 0; better + equal + worse <= 7; worse++) {
          const unmeasurable = 7 - better - equal - worse;
          const outcomes: Outcome[] = [
            ...Array<Outcome>(better).fill("better"),
            ...Array<Outcome>(equal).fill("equal"),
            ...Array<Outcome>(worse).fill("worse"),
            ...Array<Outcome>(unmeasurable).fill("unmeasurable"),
          ];
          const made = going(outcomes, 4, 5);
          for (const state of ["complete", "partial"] as const) {
            const answer = answerOf(entry({ state, analysis: made }))!;
            const label = `${better}/${equal}/${worse}/${unmeasurable} ${state}`;
            // Each sentence states only the numbers that belong in it.
            expect(numbersIn(answer.tested), label).toEqual(
              state === "complete" ? [4] : [4, 5],
            );
            expect(numbersIn(answer.honest), label).toEqual(
              better === 7 || better === 0 ? [7] : [7 - better, 7],
            );
            expect(numbersIn(answer.limit), label).toEqual([]);
            // Short of all better, every one of the four counts is said, in order.
            if (better < 7)
              expect(numbersIn(answer.breakdown!), label).toEqual([
                better,
                equal,
                worse,
                unmeasurable,
              ]);
            else expect(answer.breakdown, label).toBeNull();
            // It says "better on all" only when that is what the data says.
            expect(/better on all/.test(answer.honest), label).toBe(
              better === 7,
            );
            checked += 1;
          }
        }
    expect(checked).toBe(240);
  });

  it("never claims more than a small test can: no proof, no significance, no improvement", () => {
    for (const made of [ALL_BETTER, MIXED, NONE_BETTER])
      for (const state of ["complete", "partial", "incomplete"] as const) {
        const answer = answerOf(entry({ state, analysis: made }))!;
        const text = textOf(answer);
        expect(text).not.toMatch(
          /\b(prov\w*|proof|significan\w*|improv\w*|confirm\w*|certain)\b/i,
        );
        expect(text).toMatch(/not a guarantee/);
        expect(answer.limit).toMatch(/small test|not finished/);
      }
  });
});

describe("a test that is not finished", () => {
  it("says so far, and how many of the planned tries are done", () => {
    const answer = answerOf(
      entry({ state: "partial", analysis: analysis(3, 5) }),
    )!;
    expect(answer.unfinished).toBe(true);
    expect(answer.tested).toBe(
      "So far we have tested it 3 times each way, out of 5 planned.",
    );
    expect(answer.honest).toMatch(/^The honest answer so far: /);
    expect(answer.limit).toMatch(/can still change/);
  });

  it("says a test that stopped early stopped, and how many of the planned tries it got to", () => {
    const answer = answerOf(
      entry({ state: "incomplete", analysis: analysis(2, 5) }),
    )!;
    expect(answer.tested).toBe(
      "The test stopped early. We tested it 2 times each way, out of 5 planned.",
    );
    expect(answer.honest).toMatch(/so far/);
  });

  it("says one try as one time", () => {
    const answer = answerOf(
      entry({ state: "partial", analysis: analysis(1, 5) }),
    )!;
    expect(answer.tested).toBe(
      "So far we have tested it 1 time each way, out of 5 planned.",
    );
  });

  it("has no answer yet when no try has finished, and says so", () => {
    const waiting = answerOf({ ...partial(3), analysis: null })!;
    expect(waiting.state).toBe("waiting");
    expect(waiting.tested).toBe(
      "No try has finished yet. The answer will appear here when the first one does.",
    );
    expect(waiting.honest).toBe("");
    expect(waiting.counts).toEqual([]);
  });

  it("has no answer at all from a record that failed its check", () => {
    expect(answerOf(invalid())).toBeNull();
  });

  it("reads how many tries were done, and planned, from the analysis, or from the record when there is none", () => {
    const some: BenchmarkEntry = partial(3);
    expect([pairsOf(some), plannedOf(some)]).toEqual([3, 5]);
    const bare: BenchmarkEntry = { ...some, analysis: null };
    expect([pairsOf(bare), plannedOf(bare)]).toEqual([3, 5]);
    expect([pairsOf(invalid()), plannedOf(invalid())]).toEqual([null, null]);
  });
});

// The published records, read from the committed manifests: each measure's outcome is worked out from
// the stored means and the direction the pre-registration fixed, with nothing taken from the Lab.
const HIGHER_IS_BETTER: Record<string, Direction> = {
  known_failure_modes: "higher",
  failure_detection_rate: "higher",
  repeated_failed_approaches: "lower",
  valid_executable_tests: "higher",
  regression_tests_passed: "higher",
  rounds_required: "lower",
  cross_domain_transfer: "higher",
};

function published(id: string): { manifest: Manifest; outcomes: Outcome[] } {
  const manifest = JSON.parse(
    readFileSync(
      resolve(process.cwd(), `../results/${id}/manifest.json`),
      "utf8",
    ),
  ) as Manifest;
  const outcomes = Object.entries(HIGHER_IS_BETTER).map(
    ([key, direction]): Outcome => {
      const off = manifest.summary.off[key];
      const on = manifest.summary.on[key];
      if (!off || !on) return "unmeasurable";
      if (Math.abs(off.mean - on.mean) < 1e-9) return "equal";
      return on.mean > off.mean === (direction === "higher")
        ? "better"
        : "worse";
    },
  );
  return { manifest, outcomes };
}

describe("the three published benchmarks", () => {
  const ids = [
    "groq-ffcfecf0cc12480eb84dc225eb0179c9",
    "groq-675a440fb8114180843473ca8ffc316b",
    "gemini-95b590af0e8a4b5dba9f50e226c28e58",
  ];

  it("read as not better, with the counts the records give", () => {
    for (const id of ids) {
      const { manifest, outcomes } = published(id);
      const made = going(outcomes);
      const answer = answerOf(entry({ id, manifest, analysis: made }))!;
      const better = outcomes.filter((outcome) => outcome === "better").length;
      // Memory was not better on at least one measure in each of them, and the card says how many.
      expect(better).toBeLessThan(7);
      expect(answer.honest).toBe(
        `The honest answer: Memory was not better on ${7 - better} of the 7 measures.`,
      );
      expect(answer.honest).not.toMatch(/better on all/);
      expect(answer.tested).toBe("We tested it 5 times each way.");
    }
  });

  it("agree with what the server published for the same records", () => {
    // From the analysis the public site serves: better, equal, worse, not compared.
    const expected = [
      [2, 1, 3, 1],
      [3, 1, 2, 1],
      [2, 3, 2, 0],
    ];
    ids.forEach((id, index) => {
      const tally = tallyOf(going(published(id).outcomes));
      expect([
        tally.better,
        tally.equal,
        tally.worse,
        tally.unmeasurable,
      ]).toEqual(expected[index]);
    });
  });

  it("are named by their place in time, from the first round of tests", () => {
    const entries = ids.map((id) =>
      entry({ id, manifest: published(id).manifest }),
    );
    const names = plainNames([...entries].reverse());
    expect(ids.map((id) => names.get(id))).toEqual([
      "first round of tests",
      "second round of tests",
      "third round of tests",
    ]);
  });
});

describe("names for the benchmarks", () => {
  it("number the records that passed their check by date and leave a failed record without a name", () => {
    const entries = [gemini(), partial(), entry(), invalid()];
    const names = plainNames(entries);
    expect(names.get(entry().id)).toBe("first round of tests");
    expect(names.get(partial().id)).toBe("second round of tests");
    expect(names.get(gemini().id)).toBe("third round of tests");
    expect(names.has(invalid().id)).toBe(false);
  });

  it("goes on past the tenth with numbers", () => {
    const many = Array.from({ length: 13 }, (_, index) =>
      entry({
        id: `groq-${index}`,
        manifest: {
          ...entry().manifest!,
          created_at: `2026-12-${String(index + 1).padStart(2, "0")}T10:00:00+00:00`,
        },
      }),
    );
    const names = plainNames(many);
    expect(names.get("groq-9")).toBe("tenth round of tests");
    expect(names.get("groq-10")).toBe("11th round of tests");
    expect(names.get("groq-11")).toBe("12th round of tests");
    expect(names.get("groq-12")).toBe("13th round of tests");
  });
});

describe("the outcomes", () => {
  it("are the four the server computes", () => {
    expect([...OUTCOMES]).toEqual(["better", "equal", "worse", "unmeasurable"]);
  });
});
