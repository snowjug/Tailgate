import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bannedPatterns } from "../../scripts/plain-language.mjs";
import injections from "../../../tests/fixtures/case_injections.json";
import { setView } from "../copy/view";
import { caseContext as context } from "../testing/cases";
import { caseRunOf } from "../testing/caseRuns";
import { recordedRun } from "../testing/legacy";
import { WORLD_DOMAINS } from "../testing/worldRuns";
import type { Domain, TestResult } from "../types";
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
    const printed = caseReportMarkdown(noisyReport, "technical")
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
    expect(caseReportMarkdown(report, "technical")).toContain(
      "never one countermeasure alone, so this shows the plan holds, not which part of it mattered",
    );
  });
});

describe("the Markdown export", () => {
  // Built at the start, when the interface speaks Plain: the Technical export is asked for by name.
  const text = caseReportMarkdown(report, "technical");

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
      const out = caseReportMarkdown(hostile, "technical");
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
      caseReportMarkdown(
        buildCaseReport(deriveRun(record, 4)!, context()),
        "technical",
      ),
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
    const lines = caseReportMarkdown(assumed, "technical").split("\n");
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
    expect(caseReportMarkdown(assumed, "technical")).toContain(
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
    const text = caseReportMarkdown(report, "technical");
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

// -- The Markdown export in Plain ---------------------------------------------------------------------

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);
const APPENDIX = "\n## Technical details\n";
// What the file says above its appendix. A line in quotes was written by the visitor, an AI or a
// fixed script: it has its own label and is not this report's sentence.
const above = (text: string) => text.split(APPENDIX)[0];
const own = (text: string) =>
  above(text)
    .split("\n")
    .filter((line) => !/^\s*>/.test(line));
const bannedIn = (lines: string[]) =>
  lines.flatMap((line) =>
    BANNED.filter(({ re }) => re.test(line)).map(
      ({ term }) => `${term}: ${line}`,
    ),
  );
const numerals = (text: string) =>
  new Set(text.match(/\d+(?:[.,]\d+)*/g) ?? []);
// The text of one "## heading" of the file, up to the next one.
const section = (text: string, heading: string) => {
  const start = text.indexOf(`\n## ${heading}\n`);
  expect(start, heading).toBeGreaterThan(-1);
  const rest = text.slice(start + 1);
  return rest.slice(0, rest.indexOf("\n## ", 3) + 1 || undefined);
};

// A run of each world through a case that names the world and the tests the run played.
function worldReport(domain: Domain, stated = false) {
  const { shown, context: named } = caseRunOf(domain, stated);
  return buildCaseReport(shown, named);
}

describe("the Markdown export in Plain", () => {
  const plain = caseReportMarkdown(report, "plain");
  const technical = caseReportMarkdown(report, "technical");

  it("says it in everyday words, section by section, with the technical report last", () => {
    expect(
      plain.startsWith("# Case report\n\n## How to read this report\n"),
    ).toBe(true);
    for (const heading of [
      "## Your case",
      "## What was checked",
      "## What held and what broke",
      "## What it means for your case",
      "## What a fixed script said",
      "## What we could not check",
      "## The numbers we used",
      "## What to do next",
      "## About this report",
      "## Technical details",
    ])
      expect(plain).toContain(`\n${heading}\n`);
    const order = [...plain.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(order.at(-1)).toBe("Technical details");
    expect(order.indexOf("What held and what broke")).toBeLessThan(
      order.indexOf("What it means for your case"),
    );
    expect(plain).toContain(
      "- **We tested this.** The Referee ran it on a practice world, and the numbers come from that run.",
    );
    expect(plain).toContain("- **We compared it with a similar situation.**");
  });

  it("uses none of the builders' words above its appendix, whatever world the run was in", () => {
    for (const domain of WORLD_DOMAINS) {
      const text = caseReportMarkdown(worldReport(domain, true), "plain");
      expect(bannedIn(own(text)), domain).toEqual([]);
    }
    expect(bannedIn(own(plain))).toEqual([]);
    // It can fail: the technical report does use them.
    expect(bannedIn(own(technical)).length).toBeGreaterThan(0);
  });

  it("holds the whole technical report in its appendix, one heading level down", () => {
    const appendix = plain.split(APPENDIX)[1];
    const body = technical
      .split("\n")
      .slice(2)
      .map((line) => (line.startsWith("## ") ? `#${line}` : line))
      .join("\n");
    expect(appendix).toContain(body);
    expect(appendix).toContain("### PROVED");
    expect(appendix).toContain("TK-DUP-ALLOCATION");
    expect(appendix).toContain(report.facts.runId);
  });

  it("prints no number that the technical report does not print", () => {
    const known = numerals(technical);
    for (const domain of WORLD_DOMAINS)
      for (const stated of [false, true]) {
        const made = worldReport(domain, stated);
        const asked = numerals(caseReportMarkdown(made, "technical"));
        const found = [...numerals(above(caseReportMarkdown(made, "plain")))];
        expect(
          found.filter((value) => !asked.has(value)),
          `${domain}${stated ? " with numbers set" : ""}`,
        ).toEqual([]);
      }
    expect([...numerals(above(plain))].filter((n) => !known.has(n))).toEqual(
      [],
    );
  });

  it("keeps the three kinds of statement apart, each under its own label", () => {
    const tested = section(plain, "What held and what broke");
    const compared = section(plain, "What it means for your case");
    const guessed = section(plain, "What a fixed script said");
    expect(tested).toContain("**We tested this.**");
    expect(compared).toContain("**We compared it with a similar situation.**");
    expect(guessed).toContain("**A script's guess, not tested.**");
    // The measured numbers are in what was tested, and only there.
    const measured = "Bookings saved for the seat: 4, then 1. It should be 1.";
    expect(tested).toContain(measured);
    expect(compared).not.toContain("Bookings saved");
    expect(guessed).not.toContain("Bookings saved");
    // What was only guessed has no number at all, and says it each time it speaks.
    expect(guessed).not.toMatch(/\d/);
    const spoken = guessed.split("\n").filter((line) => line.startsWith("> "));
    expect(spoken.length).toBeGreaterThan(2);
    for (const line of spoken)
      expect(line).toMatch(/^> \*\*A script's guess, not tested\.\*\* /);
    expect(tested).not.toContain("guess, not tested.**");
    expect(tested.split("\n").some((line) => line.startsWith(">"))).toBe(false);
    // The words the guesses were written in appear nowhere else above the appendix.
    const words = report.hypothetical.hypotheses[0].text;
    const everywhere = above(plain)
      .split("\n")
      .filter((line) => line.includes(words));
    expect(everywhere.length).toBeGreaterThan(0);
    for (const line of everywhere)
      expect(line).toMatch(/^> \*\*A script's guess, not tested\./);
  });

  it("calls the guesses of a real AI an AI's guess, and says who played", () => {
    const real = buildCaseReport(
      { ...finished, source: "gemini", model: "gemini-test" },
      context(),
    );
    const text = caseReportMarkdown(real, "plain");
    expect(text).toContain("\n## What an AI guessed\n");
    expect(text).toContain(
      "**An AI's guess, not tested.** First round. The Attacker guessed:",
    );
    expect(text).toContain("A real AI played the Planner and the Attacker.");
    expect(text).not.toContain("A script's guess");
    expect(caseReportMarkdown(report, "plain")).toContain(
      "A fixed script played the Planner and the Attacker.",
    );
  });

  it("says what the numbers it was told to use were, and whose they are", () => {
    const stated = worldReport("ticketing", true);
    const text = caseReportMarkdown(stated, "plain");
    expect(section(text, "The numbers we used")).toContain(
      "- 12 at once (set by you)",
    );
    expect(section(text, "The numbers we used")).toContain(
      "- a payment that confirms after 1.5 times the hold (suggested by the AI from your text)",
    );
    expect(section(text, "What it means for your case")).toContain(
      "They are your assumptions, not measurements of your system.",
    );
    expect(section(plain, "The numbers we used")).toContain(
      "You did not change any numbers. The practice world used its own.",
    );
  });

  it("puts every word of a visitor, an AI or a script in a quoted line, safe as text", () => {
    for (const injection of injections) {
      const hostile = buildCaseReport(
        finished,
        context({
          restatement: injection.text.replaceAll("\u0000", ""),
          answers: [{ question: "Q?", answer: injection.text }],
          unknowns: [injection.text],
          cannot_test: [injection.text],
          classes: [
            {
              failure_class: "race",
              reason: injection.text,
              confidence: "low",
            },
          ],
        }),
      );
      const out = caseReportMarkdown(hostile, "plain");
      expect(out, injection.name).not.toContain("](");
      expect(out, injection.name).not.toContain("![");
      expect(out.match(/(?<!\\)</g), injection.name).toBeNull();
      expect(out.match(/(?<!\\)`/g), injection.name).toBeNull();
      const bare = out
        .split("\n")
        .filter((line) => !/^\s*>/.test(line))
        .join("\n");
      expect(bare.match(/(?<!\\)>/g), injection.name).toBeNull();
    }
  });

  it("says when it was made before the run finished", () => {
    const early = buildCaseReport(deriveRun(record, 4)!, context());
    expect(caseReportMarkdown(early, "plain")).toContain(
      "_This run had not finished when the report was saved. It shows what the Referee had found by then._",
    );
    expect(caseReportMarkdown(early, "plain")).toContain(
      "Nothing was tested in this run, so there is nothing to compare.",
    );
  });

  it("follows the view of the page when none is asked for", () => {
    setView("plain", { remember: false });
    expect(caseReportMarkdown(report)).toBe(plain);
    setView("technical", { remember: false });
    expect(caseReportMarkdown(report)).toBe(technical);
    expect(technical.startsWith("# Case report\n\n## Your case\n")).toBe(true);
  });
});
