import { keyStatOf } from "./headline";
import type { RoundView, RunView, TestRow } from "./runView";

// What changed in a run, said in plain sentences and built only from the run's structured data:
// the ids the Nemesis chose, the verdicts and numbers the Verifier produced, and the countermeasures
// of each plan. No sentence here comes from, or repeats, anything a model wrote.

// A sentence is a list of parts; an id (a test, a countermeasure) is set apart so the page can show
// it as code, and `plain` is the same sentence as text.
export type Part = string | { id: string };
export type ChangeKind = "attacked" | "proved" | "plan";

export interface ChangeLine {
  kind: ChangeKind;
  parts: Part[];
}

export interface RoundChange {
  round: number;
  lines: ChangeLine[];
}

export const plain = (parts: Part[]): string =>
  parts.map((part) => (typeof part === "string" ? part : part.id)).join("");

// "A", "A and B", "A, B and C".
export function listOf(ids: string[]): Part[] {
  return ids.flatMap((id, index): Part[] => [
    index === 0 ? "" : index === ids.length - 1 ? " and " : ", ",
    { id },
  ]);
}

const lowerFirst = (text: string) =>
  /^[A-Z][a-z]/.test(text)
    ? text.charAt(0).toLowerCase() + text.slice(1)
    : text;

// The failed test, the number it failed at, and what the Verifier found when it ran it again.
function provedLine(row: TestRow, settled: boolean): ChangeLine {
  const stat = keyStatOf(row);
  const parts: Part[] = [{ id: row.testId }, " failed"];
  if (stat) parts.push(` (${lowerFirst(stat.label)}: ${stat.before})`);
  const changed = stat && stat.after !== null && stat.changed;
  const after = changed ? ` (${stat.after})` : "";
  if (row.rerun)
    parts.push(
      row.rerun.passed ? ` and now passes${after}` : ` and still fails${after}`,
    );
  else
    parts.push(
      settled ? " and was not re-run" : "; the Verifier has not re-run it yet",
    );
  parts.push(".");
  return { kind: "proved", parts };
}

// One round: what the Nemesis attacked, what the Verifier proved and the numbers before and after,
// and how the plan changed. `settled` says that nothing more will arrive for it (the run is over).
export function roundChange(round: RoundView, settled = false): RoundChange {
  const lines: ChangeLine[] = [];
  if (round.tests.length)
    lines.push({
      kind: "attacked",
      parts: [
        "Attacked ",
        ...listOf(round.tests.map((row) => row.testId)),
        ".",
      ],
    });
  const failed = round.tests.filter((row) => row.result && !row.result.passed);
  for (const row of failed) lines.push(provedLine(row, settled));
  if (
    round.tests.length &&
    failed.length === 0 &&
    round.tests.every((row) => row.result)
  )
    lines.push({
      kind: "proved",
      parts: ["Nothing broke: every attacked test held."],
    });
  if (round.revision) {
    const before = new Set(round.plan.countermeasures);
    const after = new Set(round.revision.countermeasures);
    const added = round.revision.countermeasures.filter(
      (id) => !before.has(id),
    );
    const removed = round.plan.countermeasures.filter((id) => !after.has(id));
    const parts: Part[] = [];
    if (added.length) parts.push("Added ", ...listOf(added), ". ");
    if (removed.length) parts.push("Removed ", ...listOf(removed), ". ");
    if (!parts.length) parts.push("Added nothing: the plan did not change.");
    else parts[parts.length - 1] = ".";
    lines.push({ kind: "plan", parts });
  }
  return { round: round.number, lines };
}

export function runChanges(view: RunView): RoundChange[] {
  const settled = view.phase !== "running" && view.phase !== "queued";
  return view.rounds.map((round) => roundChange(round, settled));
}

// The tests the Verifier proved failing, each once, in the order they first failed.
export function provedTests(view: RunView): string[] {
  return [
    ...new Set(
      view.rounds
        .flatMap((round) => round.tests)
        .filter((row) => row.result && !row.result.passed)
        .map((row) => row.testId),
    ),
  ];
}
