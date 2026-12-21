import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bannedPatterns } from "../../scripts/plain-language.mjs";
import { wordsFor } from "../copy/words";
import { withStillFailing } from "../testing/records";
import { WORLD_DOMAINS, worldRun } from "../testing/worldRuns";
import { roundStory, type RoundStory } from "./roundStory";
import { deriveRun } from "./runView";

const plain = wordsFor("plain");
const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

const storiesOf = (record = worldRun("ecommerce")) => {
  const view = deriveRun(record, record.events.length);
  if (!view) throw new Error("no view");
  return {
    view,
    stories: view.rounds.map((round) => roundStory(round, view, plain)),
  };
};

const sayings = (story: RoundStory): string[] => [
  story.headline,
  story.changed ?? "",
  ...story.tests.flatMap((test) => [
    test.title,
    test.happened,
    test.after ?? "",
  ]),
];

describe.each(WORLD_DOMAINS)("the round stories of the %s world", (domain) => {
  const { view, stories } = storiesOf(worldRun(domain));

  it("tells one story per round, with each situation of the round once", () => {
    expect(stories.map((story) => story.number)).toEqual(
      view.rounds.map((round) => round.number),
    );
    stories.forEach((story, index) =>
      expect(story.tests.map((test) => test.id)).toEqual(
        view.rounds[index].tests.map((row) => row.testId),
      ),
    );
  });

  it("counts what broke the way the Referee's results do", () => {
    stories.forEach((story, index) => {
      const rows = view.rounds[index].tests;
      const broke = rows.filter(
        (row) => row.result && !row.result.passed,
      ).length;
      const states = story.tests.filter((test) => test.state !== "held");
      expect(states).toHaveLength(broke);
      if (broke === 0) expect(story.headline).toMatch(/held\.$/);
      else if (broke === rows.length)
        expect(story.headline).toMatch(/broke the plan\.$/);
      else
        expect(story.headline).toBe(
          `${broke} of ${rows.length} situations broke the plan.`,
        );
    });
  });

  it("looks again only at a situation that broke, and says whether it holds now", () => {
    for (const story of stories)
      for (const test of story.tests) {
        if (test.state === "held") expect(test.after).toBeNull();
        if (test.state === "fixed")
          expect(test.after).toMatch(
            /^After the change it no longer breaks the plan/,
          );
        if (test.state === "unresolved")
          expect(test.after).toMatch(/^After the change it still breaks/);
      }
  });

  it("names the protections the Planner added, and none that it did not", () => {
    stories.forEach((story, index) => {
      const added = view.rounds[index].added;
      expect(story.added.map((item) => item.id)).toEqual(added);
      for (const item of story.added)
        expect(story.changed).toContain(item.name);
      if (added.length === 0)
        expect(story.changed ?? "").not.toMatch(/added \d/);
    });
  });

  it("speaks no code, no id and none of the builders' words", () => {
    const found = stories.flatMap((story) =>
      sayings(story).flatMap((text) =>
        BANNED.filter(({ re }) => re.test(text)).map(
          ({ term }) => `${term}: ${text}`,
        ),
      ),
    );
    expect(found).toEqual([]);
  });
});

describe("the numbers in a story are the Referee's", () => {
  it("shows the measured value next to what it should have been", () => {
    const { view, stories } = storiesOf();
    const first = view.rounds[0].tests.find(
      (row) => row.result && !row.result.passed,
    );
    expect(first).toBeDefined();
    const story = stories[0].tests.find((test) => test.id === first?.testId);
    // The sentence carries the evidence's own numbers: it can be found in the run's violation.
    const numbers =
      (first?.result?.violations?.[0] ?? "").match(/\d[\d,.]*/g) ?? [];
    expect(numbers.length).toBeGreaterThan(0);
    for (const value of numbers) expect(story?.happened).toContain(value);
  });

  it("says a situation still breaks when the last check fails", () => {
    const record = worldRun("ecommerce");
    const view = deriveRun(record, record.events.length);
    const failing = view?.finalRegression[0]?.test_id;
    expect(failing).toBeDefined();
    const broken = withStillFailing(record, failing ?? "");
    const { stories } = storiesOf(broken);
    const told = stories
      .flatMap((story) => story.tests)
      .filter((test) => test.state === "unresolved");
    expect(told.length).toBeGreaterThan(0);
    expect(told.every((test) => /still breaks/.test(test.after ?? ""))).toBe(
      true,
    );
  });
});
