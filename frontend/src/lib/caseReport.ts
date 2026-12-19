import type {
  CaseAnswer,
  CaseContext,
  Confidence,
  Fit,
  TestResult,
} from "../types";
import { countermeasureWords } from "./countermeasures";
import {
  ASSUMPTION_SOURCE_WORDS,
  FIT_WORDS,
  LEVELS,
  sourceLine,
} from "./cases";
import { evidenceStats, type EvidenceStat } from "./explain";
import { countermeasureLabel, domainLabel, failureClassLabel } from "./labels";
import type { RunView } from "./runView";
import { testsOfDomain } from "./scene";

// The Case report: everything the page says about a visitor's own case after a run, as data. The
// sheet draws it and the Markdown export prints it, so both say the same, labels included. Numbers
// come only from the Verifier's events (`TestResult.evidence`); the words of the analyst, the
// Nemesis and the Swarm are labelled as theirs, and the ones that are not executed carry no figures.

export type Outcome = "fixed" | "unresolved" | "held" | "not-run";

export interface ProvedTest {
  testId: string;
  failureClass: string;
  description: string;
  outcome: Outcome;
  // The assumptions the Verifier ran this test under, in words ("3x load"); empty at the defaults.
  assumed: string[];
  // What the Verifier executed first (the failing run when there was one) and in its final check.
  before: RunFacts | null;
  after: RunFacts | null;
  stats: EvidenceStat[];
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
  };
  tested: {
    world: string;
    worldReason: string;
    fit: Fit;
    fitWords: string;
    fitNote: string;
    closestOnly: boolean;
    classes: ClassRow[];
    assumptions: AssumedRow[];
  };
  proved: ProvedTest[];
  mapped: string;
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
  };
}

// Characters a person cannot see but a renderer obeys (bidirectional overrides, zero-width joiners,
// controls) are dropped from what a model wrote: they could reorder or hide words in the sheet and
// in the exported file. Whitespace of any kind becomes one space first.
const HIDDEN = /[\p{Cf}\p{Cc}\p{Cs}\p{Co}]/gu;
export const visible = (text: string): string =>
  text.replace(/\s+/g, " ").replace(HIDDEN, "");

// A model's sentence without its figures: a number a model wrote was not executed, so no number
// of an unexecuted level reaches the report. Each token that holds a digit becomes an ellipsis.
export function withoutFigures(text: string): string {
  return visible(text)
    .split(" ")
    .filter(Boolean)
    .map((word) => (/\d/.test(word) ? "…" : word))
    .join(" ");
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

// The numbers a result was executed under, in the words the server gave each one ("3x load"). A
// result at the defaults has none.
function assumedWords(
  result: TestResult | null,
  context: CaseContext,
): string[] {
  return Object.entries(result?.assumptions ?? {}).map(
    ([knob, value]) =>
      context.assumptions?.find(
        (item) => item.knob === knob && item.value === value,
      )?.phrase ?? `${knob} ${value}`,
  );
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

const ROUND_WORDS = [
  "First",
  "Second",
  "Third",
  "Fourth",
  "Fifth",
  "Sixth",
  "Seventh",
  "Eighth",
  "Ninth",
  "Tenth",
];

// The unexecuted level carries no digit at all, its round labels included: they are words.
export const roundLabel = (round: number): string =>
  `${ROUND_WORDS[round - 1] ?? "A later"} round`;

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
      assumed: assumedWords(before ?? final, context),
      before: facts(before),
      after: facts(after),
      stats: before ? evidenceStats(before, after, 3) : [],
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
      source: sourceLine(context.source, context.model),
      answers: context.answers,
    },
    tested: {
      world: domainLabel(plan.world),
      worldReason: plan.world_reason,
      fit: plan.fit,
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
    },
    proved,
    mapped,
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
    },
  };
}

// -- Markdown, from the same data ------------------------------------------------------------------

// Free text from a visitor or a model, made safe to put in a Markdown line: one line, and every
// character that could start markup, a link, an image, a table or HTML is escaped.
export function md(text: string): string {
  return visible(text)
    .trim()
    .replace(/[\\`*_{}[\]()<>#+!|~&]/g, (char) => `\\${char}`);
}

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

export function caseReportMarkdown(report: CaseReport): string {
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
