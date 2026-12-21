import {
  capitalised,
  mainMeasure,
  plainClause,
  type Words,
} from "../copy/words";
import { listOf } from "../narrator/narrate";
import type { RunView } from "./runView";
import type { TestResult } from "../types";

// The result of a finished run, in words a stranger can act on. Everything here is read from the run:
// the Referee's final checks, the report, the plan, the notebook calls. Nothing is guessed, and the
// card never says a protection fixed a thing the run cannot show: it says what the plan now includes,
// and that nothing broke it once the protections were in.

export type Verdict = "all" | "most" | "work" | "open";
export type Tone = "good" | "mixed" | "bad" | "neutral";

export interface Situation {
  id: string;
  title: string;
  // What broke, in the Referee's numbers, in everyday words (empty when it held).
  text: string;
  life: string;
}

export interface Protection {
  id: string;
  name: string;
  does: string;
}

export interface ResultCard {
  verdict: Verdict;
  tone: Tone;
  headline: string;
  summary: string;
  tried: { situations: number; rounds: number; titles: string[] };
  firstBroke: Situation | null;
  protections: Protection[];
  stillBreaks: Situation[];
  notTried: string[];
  learned: string;
  limits: string;
}

const plural = (count: number, one: string, many: string): string =>
  count === 1 ? one : many;

const lower = (text: string): string =>
  text.charAt(0).toLowerCase() + text.slice(1);

function situationOf(words: Words, result: TestResult): Situation {
  const first = (result.violations ?? []).find(Boolean);
  const copy = words.test(result.test_id);
  const text = first
    ? words.view === "technical"
      ? `${first}.`
      : (plainClause(result.test_id, first) ?? `${first}.`)
    : "";
  return { id: result.test_id, title: copy.title, text, life: copy.life };
}

export const LIMITS_PLAIN =
  "This is a practice world with simplified rules. It shows how this kind of problem behaves. It is not a guarantee about your real system.";

// The same notice for the Technical view, in the name it has always had.
export const LIMITS_TECHNICAL =
  "A synthetic, deterministic model: it shows how this class of failure behaves, not a guarantee about a production system.";

const day = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});

// A run that is played back says when it was made, from its own record, so that what Memory held then
// is not read as what it holds now.
export function learnedLine(
  view: RunView,
  words: Words,
  recorded = false,
): string {
  const line = learnedNow(view, words);
  if (!recorded) return line;
  const made = view.createdAt ? new Date(view.createdAt) : null;
  const on =
    made && !Number.isNaN(made.getTime()) ? `, on ${day.format(made)},` : "";
  return `When this was recorded${on} ${line}`;
}

function learnedNow(view: RunView, words: Words): string {
  const memory = words.role("memory");
  const name = capitalised(memory.name);
  if (!view.request.memory)
    return `${name} was off, so this run learned nothing from earlier runs and saved nothing.`;
  const recalled = new Set(
    (view.recalled?.lessons ?? []).map((lesson) => lesson.id),
  ).size;
  const saved = view.retained.length;
  if (view.readOnly)
    return view.readOnlyReason === "assumptions"
      ? `${name} had ${recalled} earlier ${plural(recalled, "lesson", "lessons")}. You changed the numbers, so nothing from this run was saved.`
      : `${name} was open for reading only. It had ${recalled} earlier ${plural(recalled, "lesson", "lessons")}, and nothing from this run was saved.`;
  const used =
    recalled > 0
      ? `${name} had ${recalled} earlier ${plural(recalled, "lesson", "lessons")} and used ${plural(recalled, "it", "them")}`
      : `${name} had no earlier lessons for this, so the run started from scratch`;
  return `${used}; ${saved} new ${plural(saved, "lesson was", "lessons were")} saved.`;
}

export function resultOfRun(
  view: RunView,
  words: Words,
  recorded = false,
): ResultCard {
  const finals = view.finalRegression;
  const unresolvedIds: string[] = Array.isArray(view.report?.unresolved)
    ? (view.report?.unresolved as string[])
    : finals.filter((result) => !result.passed).map((result) => result.test_id);
  const seen = [
    ...new Set(
      view.rounds.flatMap((round) => round.tests.map((row) => row.testId)),
    ),
  ];
  const rounds = view.rounds.length;
  const stillBreaks = finals
    .filter((result) => unresolvedIds.includes(result.test_id))
    .map((result) => situationOf(words, result));
  const held = Math.max(0, seen.length - stillBreaks.length);

  const firstRow = view.rounds
    .flatMap((round) => round.tests)
    .find((row) => row.result && !row.result.passed);
  const firstBroke = firstRow?.result
    ? situationOf(words, firstRow.result)
    : null;

  const plan = view.finalPlan?.countermeasures ?? [];
  const protections = plan.map((id) => ({ id, ...words.counter(id) }));

  const ended = view.phase === "completed" || view.phase === "failed";
  const broke = stillBreaks.length;
  const verdict: Verdict =
    !ended || seen.length === 0 || view.phase === "failed"
      ? "open"
      : broke === 0
        ? "all"
        : held >= broke
          ? "most"
          : "work";

  // The words are about breaking, which is what a stranger watched happen, not about holding.
  const of = (count: number, total: number): string =>
    count !== total
      ? String(count)
      : total === 1
        ? "It"
        : total === 2
          ? "Both"
          : `All ${total}`;
  const situations = plural(seen.length, "situation", "situations");
  const brokeAtFirst = new Set(
    view.rounds.flatMap((round) =>
      round.tests
        .filter((row) => row.result && !row.result.passed)
        .map((row) => row.testId),
    ),
  ).size;

  const headline = {
    all: "Nothing we tried breaks the plan now.",
    most: `The plan still breaks in ${broke} of the ${seen.length} ${situations} we tried.`,
    work: `The plan needs more work: it still breaks in ${broke} of the ${seen.length} ${situations} we tried.`,
    open: "There is no verdict yet, because the run did not finish.",
  }[verdict];

  const middle =
    broke === 0
      ? brokeAtFirst === 0
        ? seen.length === 1
          ? "It never broke the plan."
          : seen.length === 2
            ? "Neither broke the plan."
            : "None of them broke the plan."
        : `${of(brokeAtFirst, seen.length)} broke the plan along the way. The plan was changed until nothing broke it.`
      : held === 0
        ? seen.length === 1
          ? "It still breaks the plan."
          : `All ${seen.length} still break the plan.`
        : `${held} no longer ${plural(held, "breaks", "break")} the plan, and ${broke} still ${plural(broke, "does", "do")}.`;
  const summary =
    verdict === "open"
      ? "Everything the Referee proved before it stopped is saved and shown here."
      : `We tried ${seen.length} ${situations} in ${rounds} ${plural(rounds, "round", "rounds")}. ${middle}`;

  const caseTests = view.case?.plan.tests.map((test) => test.id) ?? null;
  const reportUntested: string[] = Array.isArray(view.report?.untested)
    ? (view.report?.untested as string[])
    : [];
  const untested = caseTests
    ? caseTests.filter((id) => !seen.includes(id))
    : reportUntested;

  return {
    verdict,
    tone: { all: "good", most: "mixed", work: "bad", open: "neutral" }[
      verdict
    ] as Tone,
    headline,
    summary,
    tried: {
      situations: seen.length,
      rounds,
      titles: seen.map((id) => words.test(id).title),
    },
    firstBroke,
    protections,
    stillBreaks,
    notTried: untested.map((id) => words.test(id).title),
    learned: learnedLine(view, words, recorded),
    limits: words.view === "plain" ? LIMITS_PLAIN : LIMITS_TECHNICAL,
  };
}

// The same card as a Markdown file a visitor can keep, with the technical record at the end.
export function resultMarkdown(
  card: ResultCard,
  view: RunView,
  words: Words,
): string {
  const lines: string[] = [`# ${card.headline}`, "", card.summary, ""];
  if (card.firstBroke)
    lines.push(
      "## What broke first",
      "",
      `**${card.firstBroke.title}.** ${card.firstBroke.text}`,
      "",
      `In real life this could mean: ${lower(card.firstBroke.life)}`,
      "",
    );
  if (card.protections.length)
    lines.push(
      "## What the plan now includes",
      "",
      ...card.protections.map((item) => `- **${item.name}.** ${item.does}`),
      "",
    );
  if (card.stillBreaks.length)
    lines.push(
      "## What still breaks",
      "",
      ...card.stillBreaks.map((item) => `- **${item.title}.** ${item.text}`),
      "",
    );
  if (card.notTried.length)
    lines.push(
      "## What was not tried",
      "",
      `Not tried: ${listOf(card.notTried)}.`,
      "",
    );
  lines.push(
    "## What was learned",
    "",
    card.learned,
    "",
    "## The limits",
    "",
    card.limits,
    "",
  );
  lines.push("## Technical details", "");
  lines.push(
    `- Run: ${view.id}`,
    `- World: ${words.world(view.request.domain).brand}`,
  );
  for (const result of view.finalRegression) {
    const main = mainMeasure(result);
    lines.push(
      `- ${result.test_id}: ${result.passed ? "passes" : "fails"}${main ? ` (${main.label}: ${main.value})` : ""}`,
    );
  }
  return `${lines.join("\n")}\n`;
}
