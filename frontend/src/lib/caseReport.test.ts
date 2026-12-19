import { describe, expect, it } from "vitest";
import injections from "../../../tests/fixtures/case_injections.json";
import { caseContext as context } from "../testing/cases";
import { recordedRun } from "../testing/legacy";
import type { TestResult } from "../types";
import {
  buildCaseReport,
  caseReportMarkdown,
  md,
  roundLabel,
  visible,
  withoutFigures,
} from "./caseReport";
import { deriveRun } from "./runView";

const record = recordedRun("ticketing");
const done = record.events.length;
const finished = deriveRun(record, done)!;
const report = buildCaseReport(finished, context());

describe("the Case report's PROVED section", () => {
  it("takes its before and after numbers from the Verifier's own events", () => {
    const dup = report.proved.find(
      (item) => item.testId === "TK-DUP-ALLOCATION",
    )!;
    expect(dup.outcome).toBe("fixed");
    expect(dup.before).toMatchObject({ passed: false, plan: [] });
    expect(dup.after?.passed).toBe(true);
    expect(dup.after?.plan.length).toBeGreaterThan(0);
    // The numbers are the evidence the record holds for that test, formatted as the page does.
    const failing = record.rounds[0].results.find(
      (result) => result.test_id === "TK-DUP-ALLOCATION",
    )!;
    const booked = dup.stats.find((stat) => stat.key === "bookings")!;
    expect(booked.before).toBe(String(failing.evidence.bookings));
    const final = record.final_regression.find(
      (result) => result.test_id === "TK-DUP-ALLOCATION",
    )!;
    expect(booked.after).toBe(String(final.evidence.bookings));
    expect(booked.before).not.toBe(booked.after);
  });

  it("says a test that held the first time held, with no after", () => {
    const race = report.proved.find(
      (item) => item.testId === "TK-CANCEL-BOOK-RACE",
    )!;
    expect(race.outcome).toBe("held");
    expect(race.after).toBeNull();
    expect(race.before?.passed).toBe(true);
  });

  it("says a test that still fails after the revision is unresolved, never fixed", () => {
    const stuck = deriveRun(
      {
        ...record,
        final_regression: record.final_regression.map((result) =>
          result.test_id === "TK-DUP-ALLOCATION"
            ? { ...result, passed: false }
            : result,
        ),
      },
      done,
    )!;
    const later = buildCaseReport(stuck, context());
    expect(
      later.proved.find((item) => item.testId === "TK-DUP-ALLOCATION")?.outcome,
    ).toBe("unresolved");
    expect(later.next.unresolved).toContain("TK-DUP-ALLOCATION");
  });

  it("says a planned test that has not run has not run, and a run still going is provisional", () => {
    const early = buildCaseReport(deriveRun(record, 4)!, context());
    expect(early.provisional).toBe(true);
    expect(early.proved.every((item) => item.outcome === "not-run")).toBe(true);
    expect(early.mapped).toBe(
      "Nothing was proved in this run, so nothing is mapped.",
    );
    expect(report.provisional).toBe(false);
  });
});

describe("MAPPED, HYPOTHETICAL and what was not tested", () => {
  it("states the mapping in one explicit sentence, with the world, the fit and what it does not show", () => {
    expect(report.mapped).toBe(
      "Proved in the Ticket booking simulator, the closest match, fit partial: this shows how those failure classes behave there, not how your system behaves.",
    );
    const one = buildCaseReport(
      deriveRun(record, done)!,
      context({
        plan: {
          ...context().plan,
          tests: [context().plan.tests[0]],
        },
      }),
    );
    expect(one.mapped).toContain("how that failure class behaves there");
  });

  it("removes the figures a model wrote and keeps the words", () => {
    expect(
      withoutFigures("If 10,000 users retry at 99.9% odds, 3x worse"),
    ).toBe("If … users retry at … odds, … worse");
    expect(withoutFigures("May need support for inconsistent payments.")).toBe(
      "May need support for inconsistent payments.",
    );
    for (const item of [
      ...report.hypothetical.hypotheses.map((entry) => entry.text),
      ...report.hypothetical.consequences.map((entry) => entry.text),
    ])
      expect(item).not.toMatch(/\d/);
  });

  it("prints a line the agents wrote twice in one round once", () => {
    const keys = report.hypothetical.consequences.map(
      (entry) => `${entry.round}|${entry.stakeholder}|${entry.text}`,
    );
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(keys.length);
    const twice = structuredClone(finished);
    const again = twice.rounds[0].consequences[0];
    twice.rounds[0].consequences = [again, again];
    const lines = buildCaseReport(twice, context()).hypothetical.consequences;
    expect(lines.length).toBe(
      new Set(lines.map((entry) => JSON.stringify(entry))).size,
    );
  });

  it("keeps the unexecuted level free of numbers whatever a model wrote", () => {
    const noisy = structuredClone(finished);
    noisy.rounds[0].hypothesis =
      "A burst of 50,000 orders is 99% likely to break it";
    noisy.rounds[0].consequences = [
      {
        label: "hypothetical",
        stakeholders: [
          { stakeholder: "Team of 5", consequence: "Loses 3 hours" },
        ],
      },
    ];
    const noisyReport = buildCaseReport(noisy, context());
    const json = JSON.stringify(
      noisyReport.hypothetical,
      (key, value: unknown) => (key === "round" ? undefined : value),
    );
    expect(json).toContain("A burst of …");
    expect(json).not.toMatch(/\d/);
    // What is printed has no digit at all, the round labels included.
    const printed = caseReportMarkdown(noisyReport)
      .split("## HYPOTHETICAL")[1]
      .split("## Not tested")[0];
    expect(printed).toContain(
      "First round, the Nemesis supposed: A burst of …",
    );
    expect(printed).not.toMatch(/\d/);
    // Each line says what it is, so a line quoted alone cannot pass for a result.
    const items = printed.split("\n").filter((line) => line.startsWith("- "));
    expect(items.length).toBeGreaterThan(1);
    for (const line of items) expect(line).toMatch(/^- \*\*HYPOTHETICAL\*\* /);
  });

  it("names rounds in words, and says a later round when the words run out", () => {
    expect(roundLabel(1)).toBe("First round");
    expect(roundLabel(3)).toBe("Third round");
    expect(roundLabel(11)).toBe("A later round");
  });

  it("lists what has no test here, what did not run, and the analyst's own unknowns", () => {
    expect(report.notTested.classes).toEqual([
      { failureClass: "capacity-overload", label: "Capacity overload" },
    ]);
    expect(report.notTested.unknowns).toEqual(["How many beds there are."]);
    expect(report.notTested.cannotTest).toEqual(["Clinical safety."]);
    expect(report.notTested.tests).not.toContain("TK-DUP-ALLOCATION");
  });
});

describe("what to do next", () => {
  it("lists the final plan's countermeasures in plain words, with when they were added and after what", () => {
    const rows = report.next.rows;
    expect(rows.length).toBe(finished.finalPlan?.countermeasures.length);
    const seat = rows.find((row) => row.id === "atomic_seat_updates")!;
    expect(seat.words).toMatch(/one indivisible step/);
    expect(seat.addedIn).toBe(1);
    expect(seat.afterFailures.map((item) => item.testId)).toContain(
      "TK-DUP-ALLOCATION",
    );
    expect(report.next.passed).toBe(report.next.executed);
  });

  it("makes no claim about which countermeasure mattered", () => {
    expect(caseReportMarkdown(report)).toContain(
      "never one countermeasure alone, so this shows the plan holds, not which part of it mattered",
    );
  });
});

describe("the Markdown export", () => {
  const text = caseReportMarkdown(report);

  it("carries the same sections and the three level labels", () => {
    for (const heading of [
      "# Case report",
      "## Your case",
      "## What we tested and why",
      "## PROVED",
      "## MAPPED",
      "## HYPOTHETICAL",
      "## Not tested",
      "## What to do next",
      "## Scope",
    ])
      expect(text).toContain(heading);
    expect(text).toContain(report.mapped);
  });

  it("prints the Verifier's numbers and says which agents ran", () => {
    expect(text).toContain("**TK-DUP-ALLOCATION**");
    expect(text).toMatch(/Bookings committed for one seat: 4, then 1/);
    expect(text).toContain(
      "the scripted agents \\(labelled; the Verifier is real\\)",
    );
  });

  it("escapes what a visitor or a model wrote so it cannot become markup", () => {
    for (const injection of injections) {
      const hostile = buildCaseReport(
        finished,
        context({
          restatement: injection.text.replaceAll("\u0000", ""),
          answers: [{ question: "Q?", answer: injection.text }],
          unknowns: [injection.text],
        }),
      );
      const out = caseReportMarkdown(hostile);
      expect(out, injection.name).not.toContain("](");
      expect(out, injection.name).not.toContain("![");
      expect(out.match(/(?<!\\)</g), injection.name).toBeNull();
      const bare = out
        .split("\n")
        .filter((line) => !line.startsWith("> "))
        .join("\n");
      expect(bare.match(/(?<!\\)>/g), injection.name).toBeNull();
      expect(out.match(/(?<!\\)`/g), injection.name).toBeNull();
    }
  });

  it("makes one line of anything, with every character that starts markup escaped", () => {
    expect(md("a\nb *c* _d_ [e](f) `g` <h> | #i")).toBe(
      "a b \\*c\\* \\_d\\_ \\[e\\]\\(f\\) \\`g\\` \\<h\\> \\| \\#i",
    );
  });

  it("drops the characters a person cannot see but a renderer obeys", () => {
    const hidden = "Loses\u202e money\u200b now\u0007 and\u2028 more\u00ad";
    expect(visible(hidden)).toBe("Loses money now and more");
    expect(withoutFigures(hidden)).toBe("Loses money now and more");
    expect(md("a\u202eb\u200dc")).toBe("abc");
  });

  it("says when it was made before the run finished", () => {
    expect(
      caseReportMarkdown(buildCaseReport(deriveRun(record, 4)!, context())),
    ).toContain("The run had not finished when this was exported");
  });
});

describe("the assumptions a run was started with", () => {
  const stated = context({
    assumptions: [
      {
        knob: "concurrency",
        label: "Concurrent actors",
        value: 12,
        phrase: "12 at once",
        source: "visitor",
      },
      {
        knob: "confirmation_ratio",
        label: "Confirmation time",
        value: 1.5,
        phrase: "confirmation 1.5x the hold",
        source: "suggested",
      },
    ],
  });
  // The recording, run again under assumptions: only the test that uses a knob carries it, as the
  // Verifier writes it.
  const under = (testId: string, assumptions: Record<string, number>) => {
    const view = structuredClone(finished);
    const mark = (result: TestResult | null) =>
      result?.test_id === testId ? { ...result, assumptions } : result;
    for (const round of view.rounds)
      for (const row of round.tests) {
        row.result = mark(row.result);
        row.rerun = mark(row.rerun);
      }
    view.finalRegression = view.finalRegression.map((result) => mark(result)!);
    return view;
  };
  const assumed = buildCaseReport(
    under("TK-DUP-ALLOCATION", { concurrency: 12 }),
    stated,
  );

  it("prints the numbers a test was executed under next to it, and none beside a test at the defaults", () => {
    expect(
      assumed.proved.find((item) => item.testId === "TK-DUP-ALLOCATION")
        ?.assumed,
    ).toEqual(["12 at once"]);
    expect(
      assumed.proved
        .filter((item) => item.testId !== "TK-DUP-ALLOCATION")
        .every((item) => item.assumed.length === 0),
    ).toBe(true);
    const lines = caseReportMarkdown(assumed).split("\n");
    expect(
      lines.find((line) => line.startsWith("- **TK-DUP-ALLOCATION**")),
    ).toBe(
      "- **TK-DUP-ALLOCATION**: The catalog's line for TK-DUP-ALLOCATION. Run at 12 at once. It failed first, and passed in the final check.",
    );
    expect(
      lines.find((line) => line.startsWith("- **TK-CANCEL-BOOK-RACE**")),
    ).not.toContain("Run at");
  });

  it("lists every number and whose it is, and says the rest are the simulator's defaults", () => {
    expect(assumed.tested.assumptions).toEqual([
      { label: "Concurrent actors", phrase: "12 at once", source: "visitor" },
      {
        label: "Confirmation time",
        phrase: "confirmation 1.5x the hold",
        source: "suggested",
      },
    ]);
    expect(caseReportMarkdown(assumed)).toContain(
      "- Assumptions: 12 at once (set by you), confirmation 1.5x the hold (suggested from your case). Every other value is the simulator's own default.",
    );
  });

  it("says they are assumptions, not measurements of the visitor's system", () => {
    expect(assumed.mapped).toBe(
      "Proved in the Ticket booking simulator, the closest match, fit partial: this shows how those failure classes behave there, not how your system behaves. The numbers you stated were run as stated: they are your assumptions, not measurements of your system.",
    );
    expect(report.mapped).not.toContain("assumptions");
  });

  it("changes nothing for a run at the defaults", () => {
    expect(report.tested.assumptions).toEqual([]);
    expect(report.proved.every((item) => item.assumed.length === 0)).toBe(true);
    const text = caseReportMarkdown(report);
    expect(text).not.toContain("Assumptions:");
    expect(text).not.toContain("Run at");
  });

  it("names a value the context does not hold by its knob, never by nothing", () => {
    const bare = buildCaseReport(
      under("TK-DUP-ALLOCATION", { workers: 800 }),
      context(),
    );
    expect(
      bare.proved.find((item) => item.testId === "TK-DUP-ALLOCATION")?.assumed,
    ).toEqual(["workers 800"]);
  });
});
