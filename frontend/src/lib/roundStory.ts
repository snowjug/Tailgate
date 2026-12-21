import { mainMeasure, plainClause, type Words } from "../copy/words";
import { listOf } from "../narrator/narrate";
import type { Consequence } from "../types";
import { swarmState } from "./explain";
import type { RoundView, RunView, TestRow } from "./runView";
import { testStateOf, type TestState } from "./testState";

// One round of a run as a small story a stranger can follow: what was attacked, what happened to
// each situation (the number that broke next to what it should have been), and what the plan changed.
// Everything is read from the round's own record; the Crowd's lines are an AI's guess and are passed
// on as they are, to be shown under that label.

export interface StoryTest {
  id: string;
  title: string;
  state: TestState;
  happened: string;
  // The same situation after the plan changed; null until it was tried again.
  after: string | null;
}

export interface CrowdLine {
  who: string;
  says: string;
}

export interface RoundStory {
  number: number;
  headline: string;
  tests: StoryTest[];
  // What the Planner changed (the protections it added), or why nothing changed; null when unknown yet.
  changed: string | null;
  added: { id: string; name: string; does: string }[];
  crowd: CrowdLine[];
  // The Crowd was switched off for this run, so there is nothing to show (and no gap to explain).
  crowdOff: boolean;
  resumed: boolean;
}

const ofMany = (
  count: number,
  one: string,
  two: string,
  many: string,
): string => (count === 1 ? one : count === 2 ? two : many);

function headlineOf(tests: StoryTest[]): string {
  const judged = tests.filter((test) => test.state !== "running");
  if (judged.length < tests.length || tests.length === 0)
    return "The Referee is trying the situations.";
  const broke = judged.filter((test) => test.state !== "held").length;
  const n = tests.length;
  if (broke === 0)
    return ofMany(
      n,
      "The situation held.",
      "Both situations held.",
      `All ${n} situations held.`,
    );
  if (broke === n)
    return ofMany(
      n,
      "The situation broke the plan.",
      "Both situations broke the plan.",
      `All ${n} situations broke the plan.`,
    );
  return `${broke} of ${n} situations broke the plan.`;
}

function measureText(
  result: NonNullable<TestRow["result"]>,
  withShould = true,
): string | null {
  const row = mainMeasure(result);
  if (!row) return null;
  return `${row.label}: ${row.value}${withShould && row.should ? ` (it should be ${row.should})` : ""}`;
}

function storyTest(row: TestRow, words: Words): StoryTest {
  const state = testStateOf(row);
  const { result, rerun } = row;
  const title = words.test(row.testId).title;
  let happened = "The Referee is still trying this one.";
  if (result?.passed) {
    const measured = measureText(result);
    happened = measured ? `It held. ${measured}.` : "It held.";
  } else if (result) {
    const first = (result.violations ?? []).find(Boolean);
    happened = first
      ? (plainClause(row.testId, first) ?? `${first}.`)
      : "It broke the plan.";
  }
  let after: string | null = null;
  // Only a situation that broke is tried again for the story: one that held has nothing to compare.
  // What it should have been was said with the break, so the second look gives only the number.
  if (rerun && result && !result.passed) {
    const measured = measureText(rerun, false);
    after = `${rerun.passed ? "After the change it no longer breaks the plan" : "After the change it still breaks"}${measured ? ` (${measured})` : ""}.`;
  }
  return { id: row.testId, title, state, happened, after };
}

function changeOf(
  round: RoundView,
  view: RunView,
  tests: StoryTest[],
  added: RoundStory["added"],
): string | null {
  if (round.revision)
    return added.length
      ? `The Planner then added ${added.length} ${added.length === 1 ? "protection" : "protections"}: ${listOf(added.map((item) => item.name))}.`
      : "The Planner looked at the results and kept the plan as it was.";
  const judged =
    tests.length > 0 && tests.every((test) => test.state !== "running");
  if (!judged) return null;
  if (tests.every((test) => test.state === "held"))
    return "Nothing broke, so the plan did not need to change.";
  if (round.number >= view.request.max_rounds)
    return "This was the last round allowed, so the plan was not changed again.";
  return null;
}

export function roundStory(
  round: RoundView,
  view: RunView,
  words: Words,
): RoundStory {
  const tests = round.tests.map((row) => storyTest(row, words));
  const added = round.added.map((id) => ({ id, ...words.counter(id) }));
  const state = swarmState(view.request, round);
  const crowd =
    state === "shown"
      ? round.consequences.flatMap((item: Consequence) =>
          item.stakeholders.map((entry) => ({
            who: entry.stakeholder,
            says: entry.consequence,
          })),
        )
      : [];
  return {
    number: round.number,
    headline: headlineOf(tests),
    tests,
    changed: changeOf(round, view, tests, added),
    added,
    crowd,
    crowdOff: state === "off",
    resumed: round.resumedAfter !== null,
  };
}
