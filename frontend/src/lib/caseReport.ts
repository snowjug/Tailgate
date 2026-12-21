import type {
  AnalysisSource,
  CaseAnswer,
  CaseContext,
  Confidence,
  Domain,
  Fit,
  Provider,
  TestResult,
} from "../types";
import { getView, type ViewMode } from "../copy/view";
import { measuresOf } from "../copy/words";
import { countermeasureWords } from "./countermeasures";
import {
  ASSUMPTION_SOURCE_WORDS,
  FIT_WORDS,
  LEVELS,
  assumedWords,
  assumptionPhrase,
  sourceLine,
} from "./cases";
import { md, roundLabel, visible, withoutFigures } from "./caseText";
import { plainMarkdown } from "./caseReportPlain";
import { evidenceStats, type EvidenceStat } from "./explain";
import { countermeasureLabel, domainLabel, failureClassLabel } from "./labels";
import type { RunView } from "./runView";
import { testsOfDomain } from "./scene";

export { md, roundLabel, visible, withoutFigures };

// The Case report: everything the page says about a visitor's own case after a run, as data. The
// sheet draws it and the Markdown export prints it, so both say the same, labels included. Numbers
// come only from the Verifier's events (`TestResult.evidence`); the words of the analyst, the
// Nemesis and the Swarm are labelled as theirs, and the ones that are not executed carry no figures.
// The Plain view says all of it again in everyday words from this same data (./caseReportPlain).

export type Outcome = "fixed" | "unresolved" | "held" | "not-run";

// One thing the Referee measured in a test, in the words of copy/tests.json, with what it should
// have been. `after` is the same measurement in the final check, when the test broke first.
export interface Measure {
  key: string;
  label: string;
  before: string;
  after: string | null;
  should: string | null;
  main: boolean;
}

export interface ProvedTest {
  testId: string;
  failureClass: string;
  description: string;
  outcome: Outcome;
  // The assumptions the Verifier ran this test under, in words ("3x load"); empty at the defaults.
  assumed: string[];
  // The same, in everyday words, for the Plain view.
  assumedPlain: string[];
  // What the Verifier executed first (the failing run when there was one) and in its final check.
  before: RunFacts | null;
  after: RunFacts | null;
  stats: EvidenceStat[];
  measures: Measure[];
}

export interface RunFacts {
  passed: boolean;
  // The countermeasures of the plan the test ran against.
  plan: string[];
  violations: string[];
}

export interface ClassRow {
  failureClass: string;
  label: string;
  confidence: Confidence;
  reason: string;
  tests: string[];
}

export interface NextRow {
  id: string;
  label: string;
  words: string;
  addedIn: number | null;
  afterFailures: { testId: string; invariant: string }[];
}

// A number the run was started with, as the report names it: "3x load", and whose it was.
export interface AssumedRow {
  label: string;
  phrase: string;
  source: "suggested" | "visitor";
}

export interface CaseReport {
  provisional: boolean;
  yourCase: {
    restatement: string;
    source: string;
    answers: CaseAnswer[];
    // Who read the case. The server says why a keyword list did when an AI was meant to only while the
    // case is on the card, so the report says it did, not why.
    sourceKind: AnalysisSource;
    model: string;
  };
  tested: {
    world: string;
    worldId: Domain;
    worldReason: string;
    fit: Fit;
    analystFit: Fit;
    fitWords: string;
    fitNote: string;
    closestOnly: boolean;
    classes: ClassRow[];
    assumptions: AssumedRow[];
    // The same numbers in everyday words, for the Plain view ("3 times the usual rush").
    assumptionsPlain: { phrase: string; source: "suggested" | "visitor" }[];
  };
  proved: ProvedTest[];
  mapped: string;
  // What the mapping rests on: how many kinds of problem the Referee ran, and whether the visitor
  // stated numbers. The Plain view says the mapping from these.
  mappedFrom: { kinds: number; stated: boolean };
  hypothetical: {
    hypotheses: { round: number; text: string }[];
    consequences: { round: number; stakeholder: string; text: string }[];
  };
  notTested: {
    classes: { failureClass: string; label: string }[];
    tests: string[];
    unknowns: string[];
    cannotTest: string[];
  };
  next: {
    rows: NextRow[];
    passed: number;
    executed: number;
    unresolved: string[];
  };
  scope: string;
  facts: {
    runId: string;
    agents: string;
    memory: string;
    rounds: number;
    analysisId: string;
    source: Provider;
    model: string;
    memoryOn: boolean;
  };
}

function facts(result: TestResult | null): RunFacts | null {
  return result
    ? {
        passed: result.passed,
        plan: result.countermeasures,
        violations: result.violations ?? [],
      }
    : null;
}

function agents(view: RunView): string {
  return view.source === "scripted"
    ? "the scripted agents (labelled; the Verifier is real)"
    : `${view.model} (real model; the Verifier is real)`;
}

// A line the agents wrote twice in one round (the Swarm names one consequence for two failures) is
// printed once.
function unique<T extends object>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = JSON.stringify(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The Referee's measurements of a test with what each should have been, and the same numbers in its
// final check. A test the copy does not know has none: its numbers are in `stats`.
function measuresIn(
  before: TestResult | null,
  after: TestResult | null,
): Measure[] {
  if (!before) return [];
  const later = new Map(
    (after ? measuresOf(after) : []).map((row) => [row.key, row.value]),
  );
  return measuresOf(before).map((row) => ({
    key: row.key,
    label: row.label,
    before: row.value,
    after: later.get(row.key) ?? null,
    should: row.should,
    main: row.main,
  }));
}

export function buildCaseReport(
  view: RunView,
  context: CaseContext,
): CaseReport {
  const { plan } = context;
  const executed = new Map<
    string,
    { first: TestResult; failing: TestResult | null; rerun: TestResult | null }
  >();
  for (const round of view.rounds)
    for (const row of round.tests) {
      if (!row.result) continue;
      const known = executed.get(row.testId);
      if (!known)
        executed.set(row.testId, {
          first: row.result,
          failing: row.result.passed ? null : row.result,
          rerun: row.rerun,
        });
      else {
        if (!known.failing && !row.result.passed) known.failing = row.result;
        known.rerun = row.rerun ?? known.rerun;
      }
    }

  const proved: ProvedTest[] = plan.tests.map((test) => {
    const seen = executed.get(test.id);
    const final =
      view.finalRegression.find((result) => result.test_id === test.id) ??
      seen?.rerun ??
      null;
    const before = seen?.failing ?? seen?.first ?? null;
    const outcome: Outcome = !seen
      ? "not-run"
      : seen.failing
        ? final?.passed
          ? "fixed"
          : "unresolved"
        : "held";
    const after = seen?.failing ? final : null;
    return {
      testId: test.id,
      failureClass: test.failure_class,
      description: test.description,
      outcome,
      assumed: assumedWords(before ?? final, context, "technical"),
      assumedPlain: assumedWords(before ?? final, context, "plain"),
      before: facts(before),
      after: facts(after),
      stats: before ? evidenceStats(before, after, 3) : [],
      measures: measuresIn(before, after),
    };
  });

  const ran = proved.filter((item) => item.outcome !== "not-run");
  const provedClasses = new Set(ran.map((item) => item.failureClass));
  const those =
    provedClasses.size === 1 ? "that failure class" : "those failure classes";
  const stated = (context.assumptions ?? []).length > 0;
  const mapped = ran.length
    ? `Proved in the ${domainLabel(plan.world)} simulator, the closest match, fit ${plan.fit}: this shows how ${those} behave${provedClasses.size === 1 ? "s" : ""} there, not how your system behaves.${stated ? " The numbers you stated were run as stated: they are your assumptions, not measurements of your system." : ""}`
    : "Nothing was proved in this run, so nothing is mapped.";

  const plannedIds = new Set(plan.tests.map((test) => test.id));
  const worldTests = testsOfDomain(plan.world).map((entry) => entry.id);
  const untested = (
    view.report?.untested ?? worldTests.filter((id) => !executed.has(id))
  ).filter((id) => !plannedIds.has(id));

  const rows: NextRow[] = (view.finalPlan?.countermeasures ?? []).map((id) => {
    const round = view.rounds.find((entry) => entry.added.includes(id));
    return {
      id,
      label: countermeasureLabel(id),
      words: countermeasureWords(id),
      addedIn: round?.number ?? null,
      afterFailures: round
        ? round.tests.flatMap((row) =>
            row.result && !row.result.passed
              ? [{ testId: row.testId, invariant: row.result.invariant }]
              : [],
          )
        : [],
    };
  });
  const final = view.finalRegression;

  return {
    provisional: view.phase !== "completed",
    yourCase: {
      restatement: context.restatement,
      source: sourceLine(context.source, context.model, "technical"),
      answers: context.answers,
      sourceKind: context.source,
      model: context.model,
    },
    tested: {
      world: domainLabel(plan.world),
      worldId: plan.world,
      worldReason: plan.world_reason,
      fit: plan.fit,
      analystFit: plan.analyst_fit,
      fitWords: FIT_WORDS[plan.fit],
      fitNote: plan.fit_note,
      closestOnly: plan.closest_only,
      classes: context.classes.map((hint) => ({
        failureClass: hint.failure_class,
        label: failureClassLabel(hint.failure_class),
        confidence: hint.confidence,
        reason: hint.reason,
        tests: plan.tests
          .filter((test) => test.failure_class === hint.failure_class)
          .map((test) => test.id),
      })),
      assumptions: (context.assumptions ?? []).map((item) => ({
        label: item.label,
        phrase: item.phrase,
        source: item.source,
      })),
      assumptionsPlain: (context.assumptions ?? []).map((item) => ({
        phrase: assumptionPhrase(item.knob, item.value, item.phrase, "plain"),
        source: item.source,
      })),
    },
    proved,
    mapped,
    mappedFrom: { kinds: ran.length ? provedClasses.size : 0, stated },
    hypothetical: {
      hypotheses: view.rounds.flatMap((round) =>
        round.hypothesis
          ? [{ round: round.number, text: withoutFigures(round.hypothesis) }]
          : [],
      ),
      consequences: unique(
        view.rounds.flatMap((round) =>
          round.consequences.flatMap((impact) =>
            impact.stakeholders.map((item) => ({
              round: round.number,
              stakeholder: withoutFigures(item.stakeholder),
              text: withoutFigures(item.consequence),
            })),
          ),
        ),
      ),
    },
    notTested: {
      classes: plan.untestable.map((failureClass) => ({
        failureClass,
        label: failureClassLabel(failureClass),
      })),
      tests: untested,
      unknowns: context.unknowns,
      cannotTest: context.cannot_test,
    },
    next: {
      rows,
      passed: final.filter((result) => result.passed).length,
      executed: final.length,
      unresolved: final
        .filter((result) => !result.passed)
        .map((result) => result.test_id),
    },
    scope:
      view.report?.scope ??
      "Synthetic deterministic system, not a production safety guarantee.",
    facts: {
      runId: view.id,
      agents: agents(view),
      memory: view.request.memory ? "Memory ON" : "Memory OFF",
      rounds: view.rounds.length,
      analysisId: context.analysis_id,
      source: view.source,
      model: view.model,
      memoryOn: view.request.memory,
    },
  };
}

// -- Markdown, from the same data ------------------------------------------------------------------

const OUTCOME_WORDS: Record<Outcome, string> = {
  fixed: "failed first, and passed in the final check",
  unresolved: "failed and still fails in the final check",
  held: "held the first time it ran",
  "not-run": "was planned and has not run",
};

function planWords(plan: string[]): string {
  return plan.length
    ? `with ${plan.map(countermeasureLabel).join(", ")}`
    : "with no countermeasure";
}

function numbers(item: ProvedTest): string[] {
  return item.stats.map((stat) =>
    stat.after !== null && item.after
      ? `${md(stat.label)}: ${md(stat.before)}, then ${md(stat.after)}`
      : `${md(stat.label)}: ${md(stat.before)}`,
  );
}

function technicalMarkdown(report: CaseReport): string {
  const lines: string[] = ["# Case report", ""];
  if (report.provisional)
    lines.push(
      "_The run had not finished when this was exported: the sections hold what the Verifier had reported by then._",
      "",
    );
  lines.push(
    "## Your case",
    "",
    `> ${md(report.yourCase.restatement)}`,
    "",
    `Read by: ${md(report.yourCase.source)}.`,
    "",
  );
  if (report.yourCase.answers.length)
    lines.push(
      "Your answers:",
      "",
      ...report.yourCase.answers.map(
        (item) => `- ${md(item.question)} ${md(item.answer)}`,
      ),
      "",
    );
  lines.push(
    "## What we tested and why",
    "",
    `- World: ${md(report.tested.world)}, the closest of the worlds (${md(report.tested.worldReason)})`,
    `- Fit: ${report.tested.fit}. ${md(report.tested.fitWords)}${report.tested.fitNote ? ` ${md(report.tested.fitNote)}` : ""}`,
  );
  if (report.tested.closestOnly)
    lines.push(
      "- No failure class named for your case has a test in this world, so every test of the world ran as the closest simulator.",
    );
  for (const item of report.tested.classes)
    lines.push(
      `- ${md(item.label)} (${item.confidence} confidence; ${md(item.reason)}): ${
        item.tests.length
          ? `tested by ${item.tests.join(", ")}`
          : "no test in this world"
      }`,
    );
  if (report.tested.assumptions.length)
    lines.push(
      `- Assumptions: ${report.tested.assumptions
        .map(
          (item) =>
            `${md(item.phrase)} (${ASSUMPTION_SOURCE_WORDS[item.source].toLowerCase()})`,
        )
        .join(", ")}. Every other value is the simulator's own default.`,
    );
  lines.push(
    "",
    `## ${LEVELS.proved.word}`,
    "",
    `_${md(LEVELS.proved.meaning)}_`,
    "",
  );
  if (report.proved.length === 0) lines.push("- Nothing was planned to run.");
  for (const item of report.proved) {
    lines.push(
      `- **${item.testId}**: ${md(item.description)}${
        item.assumed.length ? ` Run at ${item.assumed.map(md).join(", ")}.` : ""
      } It ${OUTCOME_WORDS[item.outcome]}.`,
    );
    if (item.before)
      lines.push(
        `  - Before: ${item.before.passed ? "passed" : "failed"} ${planWords(item.before.plan)}.`,
      );
    for (const violation of item.before?.violations ?? [])
      lines.push(`  - Violated: ${md(violation)}`);
    if (item.after)
      lines.push(
        `  - After: ${item.after.passed ? "passed" : "failed"} ${planWords(item.after.plan)}.`,
      );
    for (const line of numbers(item)) lines.push(`  - ${line}`);
  }
  lines.push(
    "",
    `## ${LEVELS.mapped.word}`,
    "",
    `_${md(LEVELS.mapped.meaning)}_`,
    "",
    md(report.mapped),
    "",
    `## ${LEVELS.hypothetical.word}`,
    "",
    `_${md(LEVELS.hypothetical.meaning)} Figures a model wrote are removed: the only numbers in this report are the Verifier's._`,
    "",
  );
  if (
    report.hypothetical.hypotheses.length +
      report.hypothetical.consequences.length ===
    0
  )
    lines.push("- Nothing of this level was produced in this run.");
  for (const item of report.hypothetical.hypotheses)
    lines.push(
      `- **${LEVELS.hypothetical.word}** ${roundLabel(item.round)}, the Nemesis supposed: ${md(item.text)}`,
    );
  for (const item of report.hypothetical.consequences)
    lines.push(
      `- **${LEVELS.hypothetical.word}** ${roundLabel(item.round)}, ${md(item.stakeholder)} might face: ${md(item.text)}`,
    );
  lines.push("", "## Not tested", "");
  for (const item of report.notTested.classes)
    lines.push(`- No test of ${md(item.label)} in this world.`);
  if (report.notTested.tests.length)
    lines.push(
      `- Tests of this world that are not part of your case and did not run: ${report.notTested.tests.join(", ")}.`,
    );
  for (const item of report.notTested.unknowns)
    lines.push(`- Not known (the analyst's words): ${md(item)}`);
  for (const item of report.notTested.cannotTest)
    lines.push(`- Cannot be tested here (the analyst's words): ${md(item)}`);
  lines.push("", "## What to do next", "");
  if (report.next.executed)
    lines.push(
      `With the final plan, ${report.next.passed} of ${report.next.executed} executed tests passed in the final check.${
        report.next.unresolved.length
          ? ` Still failing: ${report.next.unresolved.join(", ")}.`
          : ""
      } The Verifier ran each test against the whole plan, never one countermeasure alone, so this shows the plan holds, not which part of it mattered.`,
      "",
    );
  if (report.next.rows.length === 0)
    lines.push("- The run added no countermeasure.");
  for (const row of report.next.rows)
    lines.push(
      `- **${md(row.label)}**: ${md(row.words)}${
        row.addedIn !== null
          ? ` Added in round ${row.addedIn}${
              row.afterFailures.length
                ? `, after ${row.afterFailures.map((item) => `${item.testId} (${md(item.invariant)})`).join(", ")} failed`
                : ""
            }.`
          : ""
      }`,
    );
  lines.push(
    "",
    "## Scope",
    "",
    md(report.scope),
    "",
    `Run ${report.facts.runId}, ${md(report.facts.agents)}, ${report.facts.memory}, ${report.facts.rounds} round${report.facts.rounds === 1 ? "" : "s"}.`,
    "",
  );
  return lines.join("\n");
}

// The file a visitor downloads or copies. Technical is the builders' report, word for word. Plain
// says the same things in everyday words and ends with a "Technical details" appendix that holds the
// whole Technical report, so nothing an expert needs is left out.
export function caseReportMarkdown(
  report: CaseReport,
  view: ViewMode = getView(),
): string {
  const technical = technicalMarkdown(report);
  return view === "plain" ? plainMarkdown(report, technical) : technical;
}
