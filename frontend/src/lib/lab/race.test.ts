import { describe, expect, it } from "vitest";
import { analysis } from "../../testing/manifests";
import type { RepetitionSequence } from "../../types";
import { buildRace, laneStats } from "./race";

const [first, second, third] = analysis().sequences;

describe("buildRace", () => {
  it("lines the two lanes up round by round", () => {
    const race = buildRace(first);
    expect(race.repetition).toBe(1);
    expect(race.seed).toBe(42);
    expect(race.columns.map((column) => column.round)).toEqual([1, 2, 3]);
    expect(race.columns[0].off.map((attack) => attack.test_id)).toEqual([
      "TK-DUP-ALLOCATION",
      "TK-PAID-NO-SEAT",
    ]);
    expect(race.columns[0].on.map((attack) => attack.test_id)).toEqual([
      "TK-PAY-AFTER-EXPIRY",
      "TK-PAID-NO-SEAT",
    ]);
  });

  it("leaves a lane empty in a round it did not play, rather than inventing one", () => {
    const race = buildRace(third);
    expect(race.columns).toHaveLength(3);
    expect(race.columns[2].off).toEqual([]);
    expect(race.columns[2].on).toHaveLength(1);
  });

  it("orders rounds by number even when the server lists them otherwise", () => {
    const shuffled: RepetitionSequence = {
      ...first,
      off: [...first.off].reverse(),
      on: [...first.on].reverse(),
    };
    expect(buildRace(shuffled).columns.map((column) => column.round)).toEqual([
      1, 2, 3,
    ]);
  });
});

describe("laneStats", () => {
  it("counts attacks, proved failures and transferred attacks from the sequence", () => {
    const race = buildRace(first);
    expect(laneStats(race, "off")).toEqual({
      attacks: 4,
      failures: 4,
      transferred: 1,
      firstTransfer: 2,
    });
    expect(laneStats(race, "on")).toEqual({
      attacks: 5,
      failures: 3,
      transferred: 2,
      firstTransfer: 1,
    });
  });

  it("only counts the rounds revealed so far", () => {
    const race = buildRace(first);
    expect(laneStats(race, "off", 0)).toEqual({
      attacks: 0,
      failures: 0,
      transferred: 0,
      firstTransfer: null,
    });
    expect(laneStats(race, "off", 1).firstTransfer).toBeNull();
    expect(laneStats(race, "off", 2).firstTransfer).toBe(2);
    expect(laneStats(race, "on", 1).transferred).toBe(1);
  });

  it("reports no transfer for a lane that never attacked the transferred class", () => {
    const race = buildRace(second);
    expect(laneStats(race, "off")).toMatchObject({
      transferred: 0,
      firstTransfer: null,
    });
    expect(laneStats(race, "on").firstTransfer).toBe(1);
  });
});
