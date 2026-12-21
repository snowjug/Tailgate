import { describe, expect, it } from "vitest";
import { gradeOf, longestSentence } from "../copy/readability";
import { wordsFor } from "../copy/words";
import { WORLD_DOMAINS, worldRun } from "../testing/worldRuns";
import type { Domain } from "../types";
import { learnedLine, resultMarkdown, resultOfRun } from "./result";
import { deriveRun } from "./runView";

const plain = wordsFor("plain");
const technical = wordsFor("technical");

const finished = (domain: Domain) => {
  const record = worldRun(domain);
  const view = deriveRun(record, record.events.length);
  if (!view) throw new Error("no view");
  return view;
};

describe.each(WORLD_DOMAINS)("the result of a run in %s", (domain) => {
  const view = finished(domain);
  const card = resultOfRun(view, plain);

  it("gives a verdict in words and counts what was tried", () => {
    expect(card.verdict).toBe("all");
    expect(card.headline).toBe("Nothing we tried breaks the plan now.");
    expect(card.summary).toMatch(
      /^We tried \d+ situations? in 3 rounds\. (It never broke the plan\.|Neither broke the plan\.|None of them broke the plan\.|(It|Both|All \d+|\d+) broke the plan along the way\. The plan was changed until nothing broke it\.)$/,
    );
    expect(card.tried.titles.length).toBe(card.tried.situations);
  });

  it("says what broke first, with the Referee's number and an example of what it could mean", () => {
    expect(card.firstBroke).not.toBeNull();
    expect(card.firstBroke?.text.length).toBeGreaterThan(10);
    expect(card.firstBroke?.text).not.toMatch(/[A-Z]{2}-[A-Z]{2}|_/);
    expect(card.firstBroke?.life.length).toBeGreaterThan(10);
  });

  it("lists the protections the plan ended with, in plain names", () => {
    expect(card.protections.length).toBeGreaterThan(0);
    for (const item of card.protections) {
      expect(item.name).not.toMatch(/_/);
      expect(item.does.length).toBeGreaterThan(10);
    }
  });

  it("reads easily and uses no code", () => {
    const text = [card.headline, card.summary, card.learned, card.limits].join(
      " ",
    );
    expect(gradeOf(text)).toBeLessThanOrEqual(9);
    expect(longestSentence(text).words).toBeLessThanOrEqual(25);
    expect(text).not.toMatch(
      /Hindsight|Verifier|Strategist|Nemesis|\bseed\b|plan v\d/,
    );
  });
});

describe("the verdict is the Referee's, not a mood", () => {
  it("says what still breaks when the plan is left with a failing check", () => {
    const record = worldRun("banking");
    const events = record.events.map((entry) => ({ ...entry }));
    // Make the final report say one test still fails, as a run that ran out of rounds would.
    const last = events[events.length - 1];
    const failing = record.final_regression.find(
      (entry) => entry.test_id === "BK-DUPLICATE-TRANSFER",
    );
    if (!failing)
      throw new Error("the banking run has no duplicate-transfer check");
    const broken = {
      ...failing,
      passed: false,
      violations: [
        "4 transfers were executed for one payment reference (limit 1)",
      ],
    };
    last.data = {
      ...last.data,
      report: {
        ...(last.data.report as object),
        unresolved: [failing.test_id],
      },
    };
    const others = record.final_regression.filter((entry) => entry !== failing);
    const view = deriveRun(
      { ...record, events, final_regression: [broken, ...others] },
      events.length,
    );
    const card = resultOfRun(view as NonNullable<typeof view>, plain);
    expect(card.verdict).toBe("most");
    expect(card.headline).toMatch(
      /^The plan still breaks in 1 of the \d+ situations we tried\.$/,
    );
    expect(card.stillBreaks).toHaveLength(1);
    expect(card.stillBreaks[0].text).toBe(
      "4 transfers went through for one payment. There should be 1.",
    );
    expect(card.summary).toMatch(
      /4 no longer break the plan, and 1 still does\.$/,
    );
  });

  it("gives no verdict for a run that has not finished", () => {
    const record = worldRun("devops");
    const view = deriveRun(record, 6);
    const card = resultOfRun(view as NonNullable<typeof view>, plain);
    expect(card.verdict).toBe("open");
    expect(card.headline).toMatch(/no verdict yet/);
  });
});

describe("what Memory did, in one sentence", () => {
  it("says it was off when the run did not use it", () => {
    expect(learnedLine(finished("banking"), plain)).toBe(
      "Memory was off, so this run learned nothing from earlier runs and saved nothing.",
    );
  });

  it("counts the lessons it had and the lessons it saved", () => {
    expect(learnedLine(finished("ecommerce"), plain)).toBe(
      "Memory had no earlier lessons for this, so the run started from scratch; 3 new lessons were saved.",
    );
    expect(learnedLine(finished("ticketing"), plain)).toMatch(
      /^Memory had \d+ earlier lessons? and used (it|them); \d+ new lessons? (was|were) saved\.$/,
    );
  });

  it("uses the builders' name in the Technical view", () => {
    expect(learnedLine(finished("ecommerce"), technical)).toMatch(
      /^Hindsight had no earlier lessons/,
    );
  });

  it("says when a recording was made, so that it is not read as what Memory holds now", () => {
    expect(learnedLine(finished("ecommerce"), plain, true)).toBe(
      "When this was recorded, on 17 December 2026, Memory had no earlier lessons for this, so the run started from scratch; 3 new lessons were saved.",
    );
    expect(resultOfRun(finished("ecommerce"), plain, true).learned).toMatch(
      /^When this was recorded, /,
    );
    expect(resultOfRun(finished("ecommerce"), plain).learned).not.toMatch(
      /recorded/,
    );
  });
});

describe("the summary a visitor can keep", () => {
  it("is Markdown with the technical record at the end", () => {
    const view = finished("logistics");
    const text = resultMarkdown(resultOfRun(view, plain), view, plain);
    expect(text.startsWith("# Nothing we tried breaks the plan now.")).toBe(
      true,
    );
    expect(text).toContain("## What broke first");
    expect(text).toContain("## Technical details");
    expect(text.indexOf("## The limits")).toBeLessThan(
      text.indexOf("## Technical details"),
    );
    expect(text).toContain("LG-");
    // Nothing above the technical section speaks in code.
    expect(text.slice(0, text.indexOf("## Technical details"))).not.toMatch(
      /LG-|_/,
    );
  });
});
