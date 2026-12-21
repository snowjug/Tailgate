import {
  ASSUMPTIONS,
  CARD,
  FILE,
  FIT_COPY,
  MATCH,
  MEASURES,
  NEXT,
  NOTE_TAGS,
  NOTHING_COMPARED,
  OUTCOME_COPY,
  REPORT,
  SCOPE,
  SOURCE_COPY,
  comparedLine,
  levelWords,
  planPhrase,
  type Author,
} from "../copy/cases";
import { plainClause, wordsFor } from "../copy/words";
import type { AnalysisSource, CaseAnswer, CaseTest, Fit } from "../types";
import type { CaseReport, Outcome } from "./caseReport";
import { md, roundLabel } from "./caseText";
import { confidenceWords, keywordLine, kindName, testTitle } from "./cases";
import { sentence } from "./labels";

// The Case report in everyday words: the same data as the technical report, said again for someone
// who has never written code. The sheet draws this and the Markdown file prints it, so the two say
// the same. Every number in it is one the Referee measured; what an AI or a fixed script wrote is
// kept apart, under a label that says who wrote it and that it was not tested.

export interface PlainMeasure {
  label: string;
  before: string;
  after: string | null;
  // The final check measured the same: it is said so, not repeated.
  same: boolean;
  // What it should have been, or null for a number that is only there for context.
  should: string | null;
}

export interface PlainTest {
  id: string;
  title: string;
  rule: string;
  outcome: Outcome;
  outcomeText: string;
  // The numbers the Referee tried this with, when the visitor set some.
  assumed: string[];
  atFirst: string | null;
  atTheEnd: string | null;
  broke: string | null;
  measures: PlainMeasure[];
}

export interface PlainKind {
  name: string;
  reason: string;
  confidence: string;
  tests: string[];
}

export interface PlainGuess {
  // "First round. The Attacker guessed": who said it, in words.
  lead: string;
  stakeholder: string | null;
  text: string;
}

export interface PlainProtection {
  id: string;
  name: string;
  does: string;
  // "Added in round 1, after Two people book the last seat broke", or "".
  added: string;
}

export interface PlainReport {
  provisional: boolean;
  // Who wrote the lines that were not tested.
  author: Author;
  yourCase: {
    restatement: string;
    label: string;
    kind: AnalysisSource;
    readSentence: string;
    answers: CaseAnswer[];
  };
  checked: {
    world: string;
    situation: string;
    fit: Fit;
    fitWord: string;
    fitMeaning: string;
    lowered: string;
    closestOnly: boolean;
    noKinds: boolean;
    worldReason: string;
    kinds: PlainKind[];
  };
  held: PlainTest[];
  means: string;
  guess: { heading: string; intro: string; lines: PlainGuess[] };
  cannot: {
    kinds: string[];
    notRun: string[];
    unknowns: string[];
    cannotTest: string[];
  };
  numbers: { phrase: string; source: "suggested" | "visitor" }[];
  next: { held: string; stillBreaks: string; rows: PlainProtection[] };
  played: string;
  memory: string;
}

const listOf = (items: string[]): string =>
  items.length <= 1
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

const lower = (text: string): string =>
  text.charAt(0).toLowerCase() + text.slice(1);

export function plainReportOf(report: CaseReport): PlainReport {
  const words = wordsFor("plain");
  const planned: CaseTest[] = report.proved.map((item) => ({
    id: item.testId,
    failure_class: item.failureClass,
    description: item.description,
  }));
  const title = (id: string): string => testTitle(id, planned, "plain") || id;
  // A title is a whole sentence ("Two people book the last seat"), so inside a sentence it is quoted.
  const quoted = (id: string): string => `“${title(id)}”`;
  const protections = (ids: string[]): string[] =>
    ids.map((id) => words.counter(id).name);
  const author: Author = report.facts.source === "scripted" ? "script" : "ai";
  const kind = report.yourCase.sourceKind;
  const world = words.world(report.tested.worldId);
  const fit = FIT_COPY.plain[report.tested.fit];

  const held: PlainTest[] = report.proved.map((item) => {
    const copy = words.test(item.testId);
    const clause = item.before?.violations.find(Boolean);
    const first = item.before;
    const last = item.after;
    return {
      id: item.testId,
      title: copy.known ? copy.title : sentence(item.description),
      rule: copy.known ? copy.rule : "",
      outcome: item.outcome,
      outcomeText: OUTCOME_COPY[item.outcome],
      assumed: item.assumedPlain,
      atFirst: first
        ? `${MEASURES.atFirst}, it ${first.passed ? "held" : "broke"} ${planPhrase(protections(first.plan))}.`
        : null,
      atTheEnd: last
        ? `${MEASURES.atTheEnd}, it ${last.passed ? "held" : "broke"} ${planPhrase(protections(last.plan))}.`
        : null,
      broke:
        first && !first.passed && clause
          ? (plainClause(item.testId, clause) ?? `${clause}.`)
          : null,
      measures: (item.measures.length
        ? item.measures.map((row) => ({
            label: row.label,
            before: row.before,
            after: row.after,
            should: row.should,
          }))
        : item.stats.map((stat) => ({
            label: stat.label,
            before: stat.before,
            after: item.after ? stat.after : null,
            should: null,
          }))
      ).map((row) => ({
        ...row,
        same: row.after !== null && row.after === row.before,
      })),
    };
  });

  const who =
    author === "ai" ? "The Attacker guessed" : "The fixed script said";
  const crowd = author === "ai" ? "The Crowd guessed" : "The fixed script said";
  const lines: PlainGuess[] = [
    ...report.hypothetical.hypotheses.map((item) => ({
      lead: `${roundLabel(item.round)}. ${who}`,
      stakeholder: null,
      text: item.text,
    })),
    ...report.hypothetical.consequences.map((item) => ({
      lead: `${roundLabel(item.round)}. ${crowd}`,
      stakeholder: item.stakeholder,
      text: item.text,
    })),
  ];

  const ran = report.proved.some((item) => item.outcome !== "not-run");
  const stillBreaking = report.next.unresolved.map(quoted);

  return {
    provisional: report.provisional,
    author,
    yourCase: {
      restatement: report.yourCase.restatement,
      label: CARD.restatement[kind],
      kind,
      readSentence: SOURCE_COPY.plain[kind].sentence,
      answers: report.yourCase.answers,
    },
    checked: {
      world: world.title,
      situation: world.situation,
      fit: report.tested.fit,
      fitWord: fit.word,
      fitMeaning: fit.meaning,
      lowered:
        report.tested.analystFit !== report.tested.fit
          ? MATCH.loweredWords(
              lower(FIT_COPY.plain[report.tested.analystFit].word),
            )
          : "",
      closestOnly: report.tested.closestOnly,
      noKinds: report.tested.classes.length === 0,
      worldReason: report.tested.worldReason,
      kinds: report.tested.classes.map((row) => ({
        name: kindName(row.failureClass, "plain"),
        reason: row.reason,
        confidence: confidenceWords(row.confidence, "plain"),
        tests: row.tests.map(title),
      })),
    },
    held,
    means: ran
      ? comparedLine(
          world.title,
          lower(fit.word),
          report.mappedFrom.kinds,
          report.mappedFrom.stated,
        )
      : NOTHING_COMPARED,
    guess: {
      heading: REPORT.guessHeading[author],
      intro: REPORT.guessIntro[author],
      lines,
    },
    cannot: {
      kinds: report.notTested.classes.map((item) =>
        kindName(item.failureClass, "plain"),
      ),
      notRun: report.notTested.tests.map(title),
      unknowns: report.notTested.unknowns.map((line) =>
        keywordLine(line, "plain"),
      ),
      cannotTest: report.notTested.cannotTest.map((line) =>
        keywordLine(line, "plain"),
      ),
    },
    numbers: report.tested.assumptionsPlain,
    next: {
      held: report.next.executed
        ? NEXT.held(report.next.passed, report.next.executed)
        : "",
      stillBreaks: stillBreaking.length
        ? NEXT.stillBreaks(listOf(stillBreaking))
        : "",
      rows: report.next.rows.map((row) => ({
        id: row.id,
        name: words.counter(row.id).name,
        does: words.counter(row.id).does,
        added:
          row.addedIn === null
            ? ""
            : `${NEXT.added(row.addedIn)}${
                row.afterFailures.length
                  ? `, ${NEXT.after(listOf(row.afterFailures.map((item) => quoted(item.testId))))}`
                  : ""
              }.`,
      })),
    },
    played:
      report.facts.source === "scripted"
        ? REPORT.played.scripted
        : REPORT.played.real,
    memory: report.facts.memoryOn ? REPORT.memory.on : REPORT.memory.off,
  };
}

// -- Markdown, from the same data ------------------------------------------------------------------

// Whatever the visitor, an AI or a fixed script wrote is in a quoted line, under the label of its
// author, so that it can never be read as one of this report's own sentences.
const quote = (tag: string, text: string): string => `> **${tag}.** ${text}`;

export function plainMarkdown(report: CaseReport, technical: string): string {
  const plain = plainReportOf(report);
  const proved = levelWords("plain", "proved");
  const mapped = levelWords("plain", "mapped");
  const guess = levelWords("plain", "hypothetical", plain.author);
  const analysisTag =
    plain.yourCase.kind === "model" ? NOTE_TAGS.ai : NOTE_TAGS.keywords;
  const lines: string[] = [`# ${REPORT.title}`, ""];
  if (plain.provisional) lines.push(FILE.provisional, "");

  lines.push(
    `## ${REPORT.keyHeading}`,
    "",
    `- **${proved.word}.** ${proved.meaning}`,
    `- **${mapped.word}.** ${mapped.meaning}`,
    `- **${guess.word}.** ${guess.meaning}`,
    "",
    `## ${REPORT.yourCase}`,
    "",
    `> ${md(plain.yourCase.restatement)}`,
    "",
    `${plain.yourCase.label}. ${plain.yourCase.readSentence}`,
    "",
  );
  if (plain.yourCase.answers.length)
    lines.push(
      `${REPORT.yourAnswers}:`,
      "",
      ...plain.yourCase.answers.map(
        (item) => `- ${md(item.question)} ${md(item.answer)}`,
      ),
      "",
    );

  const checked = plain.checked;
  lines.push(
    `## ${REPORT.checkedHeading}`,
    "",
    `${REPORT.worldIs}: **${md(checked.world)}**. ${md(checked.situation)}`,
    "",
    `**${checked.fitWord}.** ${checked.fitMeaning}${checked.lowered ? ` ${checked.lowered}` : ""}`,
    "",
  );
  if (checked.fit === "weak") lines.push(MATCH.weak, "");
  if (checked.closestOnly)
    lines.push(checked.noKinds ? MATCH.noKinds : MATCH.closestOnly, "");
  lines.push(
    quote(analysisTag, `${MATCH.aiWorld}: ${md(checked.worldReason)}`),
    "",
  );
  if (checked.kinds.length) {
    lines.push(`${REPORT.kindsLead}:`, "");
    for (const item of checked.kinds)
      lines.push(
        `- **${md(item.name)}.** ${
          item.tests.length
            ? `${REPORT.testedWith}: ${item.tests.map(md).join(", ")}.`
            : REPORT.noTestThere
        }`,
        `  ${quote(analysisTag, `${md(item.reason)} (${item.confidence}.)`)}`,
      );
    lines.push("");
  }

  lines.push(
    `## ${REPORT.heldHeading}`,
    "",
    `**${proved.word}.** ${proved.meaning}`,
    "",
  );
  if (plain.held.length === 0) lines.push(`- ${REPORT.nothingPlanned}`);
  for (const item of plain.held) {
    lines.push(`- **${md(item.title)}.** ${item.outcomeText}`);
    if (item.rule) lines.push(`  - ${CARD.rule}: ${md(item.rule)}`);
    if (item.assumed.length)
      lines.push(
        `  - ${MEASURES.triedWith}: ${item.assumed.map(md).join(", ")}.`,
      );
    if (item.broke) lines.push(`  - ${MEASURES.broke}: ${md(item.broke)}`);
    if (item.atFirst)
      lines.push(
        `  - ${item.atFirst}${item.atTheEnd ? ` ${item.atTheEnd}` : ""}`,
      );
    for (const row of item.measures)
      lines.push(
        `  - ${md(row.label)}: ${md(row.before)}${
          row.same
            ? `, ${MEASURES.same}`
            : row.after === null
              ? ""
              : `, ${MEASURES.then} ${md(row.after)}`
        }.${row.should ? ` ${MEASURES.should} ${md(row.should)}.` : ""}`,
      );
  }

  lines.push(
    "",
    `## ${REPORT.meansHeading}`,
    "",
    `**${mapped.word}.** ${md(plain.means)}`,
    "",
    `## ${plain.guess.heading}`,
    "",
    `**${guess.word}.** ${plain.guess.intro}`,
    "",
  );
  if (plain.guess.lines.length === 0) lines.push(`- ${REPORT.noGuess}`, "");
  for (const item of plain.guess.lines)
    lines.push(
      quote(
        guess.word,
        `${item.lead}${item.stakeholder ? ` about “${md(item.stakeholder)}”` : ""}: ${md(item.text)}`,
      ),
      "",
    );

  const cannot = plain.cannot;
  lines.push(`## ${REPORT.cannotHeading}`, "");
  for (const kind of cannot.kinds) lines.push(`- ${CARD.noTestHere(md(kind))}`);
  if (cannot.notRun.length)
    lines.push(`- ${REPORT.notRun}: ${cannot.notRun.map(md).join(", ")}.`);
  if (cannot.unknowns.length + cannot.cannotTest.length > 0) lines.push("");
  for (const line of cannot.unknowns)
    lines.push(quote(analysisTag, `${CARD.unknowns}: ${md(line)}`), "");
  for (const line of cannot.cannotTest)
    lines.push(quote(analysisTag, `${CARD.cannotTest}: ${md(line)}`), "");
  lines.push(`- ${CARD.never}`, "", `## ${REPORT.numbersHeading}`, "");
  if (plain.numbers.length === 0) lines.push(REPORT.numbersNone);
  else
    lines.push(
      REPORT.numbersIntro,
      "",
      ...plain.numbers.map(
        (item) =>
          `- ${md(item.phrase)} (${lower(ASSUMPTIONS.plain[item.source])})`,
      ),
    );

  lines.push("", `## ${REPORT.nextHeading}`, "");
  const next = plain.next;
  if (next.held)
    lines.push(
      `${next.held}${next.stillBreaks ? ` ${md(next.stillBreaks)}` : ""} ${NEXT.oneAtATime}`,
      "",
    );
  if (next.rows.length === 0) lines.push(`- ${NEXT.none}`);
  else
    lines.push(
      NEXT.intro,
      "",
      ...next.rows.map(
        (row) =>
          `- **${md(row.name)}.** ${md(row.does)}${row.added ? ` ${md(row.added)}` : ""}`,
      ),
    );

  lines.push(
    "",
    `## ${REPORT.aboutHeading}`,
    "",
    SCOPE,
    "",
    `${plain.played} ${plain.memory}`,
    "",
    `## ${REPORT.technical}`,
    "",
    FILE.technicalLead,
    "",
    // Everything the technical report prints, one heading level down.
    ...technical
      .split("\n")
      .slice(2)
      .map((line) => (line.startsWith("## ") ? `#${line}` : line)),
  );
  return lines.join("\n");
}
