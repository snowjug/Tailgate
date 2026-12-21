import { describe, expect, it } from "vitest";
import { LAB, MEASURES } from "../../copy/lab";
import { longestSentence } from "../../copy/readability";
import { analysis } from "../../testing/manifests";
import {
  REGISTERED,
  directionNote,
  directionSentence,
  formatArm,
  formatSigned,
  outcomeWord,
  shortLabel,
} from "./metrics";

describe("the plain words for the measures", () => {
  it("has a plain name and a plain sentence for every registered measure", () => {
    expect(REGISTERED).toHaveLength(7);
    for (const key of REGISTERED) {
      const copy = MEASURES[key]?.plain;
      expect(copy, `${key} has no plain entry`).toBeDefined();
      expect(copy.name.trim(), key).not.toBe("");
      expect(copy.what.trim(), key).not.toBe("");
      // One sentence of what it counts, short enough to read at a glance.
      expect(longestSentence(copy.what).words, key).toBeLessThanOrEqual(25);
      expect(copy.what.split(/(?<=[.!?])\s+/), key).toHaveLength(1);
    }
  });

  it("gives every measure of a published analysis a plain name, the registered ones and the exploratory ones", () => {
    const published = analysis();
    for (const row of [...published.metrics, ...published.exploratory]) {
      expect(MEASURES[row.key], row.key).toBeDefined();
      expect(shortLabel(row.key, row.label, "plain"), row.key).toBe(
        MEASURES[row.key].plain.name,
      );
    }
  });

  it("names each measure differently, so two tiles are never the same words", () => {
    const names = Object.values(MEASURES).map(({ plain }) => plain.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps the Technical names exactly as the Lab has always said them", () => {
    expect(
      REGISTERED.map((key) =>
        shortLabel(key, "the server's label", "technical"),
      ),
    ).toEqual([
      "Failures",
      "Detection",
      "Repeats",
      "Valid tests",
      "Regressions",
      "Rounds",
      "Transfer",
    ]);
    expect(shortLabel("redundant_selections", "x", "technical")).toBe(
      "Redundant",
    );
    expect(shortLabel("distinct_tests_selected", "x", "technical")).toBe(
      "Distinct",
    );
    // A metric the server adds later falls back to its own label, in either view.
    expect(shortLabel("new_metric", "Brand new (exploratory)", "plain")).toBe(
      "Brand new",
    );
  });

  it("says which way is better from the direction the server gave, not from the copy", () => {
    expect(directionSentence("higher", "plain")).toBe("More is better.");
    expect(directionSentence("lower", "plain")).toBe("Fewer is better.");
    expect(directionSentence("higher", "technical")).toBe("Higher is better.");
    expect(directionNote("lower", "plain")).toBe("fewer is better");
    expect(directionNote("lower", "technical")).toBe("lower is better");
  });

  it("explains the one measure that cannot show a benefit, and says what it checks instead", () => {
    const note = MEASURES.cross_domain_transfer.plain.note;
    expect(note).toMatch(/Memory off starts with no lessons/);
    expect(note).toMatch(/not that they helped/);
  });

  it("says each outcome in words, in both views", () => {
    expect(outcomeWord("better", "plain")).toBe("Memory did better");
    expect(outcomeWord("equal", "plain")).toBe("No difference");
    expect(outcomeWord("worse", "plain")).toBe("Memory did worse");
    expect(outcomeWord("unmeasurable", "plain")).toBe("Could not be compared");
    expect(outcomeWord("unmeasurable", "technical")).toBe("Not compared");
    expect(Object.keys(LAB.plain.outcome)).toEqual(
      Object.keys(LAB.technical.outcome),
    );
  });
});

describe("the numbers, in either view", () => {
  const rounds = analysis().metrics.find(
    (row) => row.key === "rounds_required",
  )!;
  const rate = analysis().metrics.find(
    (row) => row.key === "failure_detection_rate",
  )!;

  it("says the middle of the tries that finished as the middle one in Plain, and as the median in Technical", () => {
    expect(formatArm("rounds_required", rounds.on, "technical")).toBe(
      "3 of 5 finished, median 3",
    );
    expect(formatArm("rounds_required", rounds.on, "plain")).toBe(
      "3 of 5 finished, the middle one was 3",
    );
    expect(formatArm("rounds_required", rounds.off, "plain")).toBe(
      "0 of 5 finished",
    );
  });

  it("says a difference of two rates in points in Plain and in pp in Technical", () => {
    expect(formatSigned(rate.key, -0.2, "technical")).toBe("−20 pp");
    expect(formatSigned(rate.key, -0.2, "plain")).toBe("−20 points");
    expect(formatSigned("known_failure_modes", -1.4, "plain")).toBe("−1.4");
  });
});
