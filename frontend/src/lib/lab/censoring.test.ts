import { describe, expect, it } from "vitest";
import { analysis } from "../../testing/manifests";
import {
  anyCensored,
  finishedCount,
  finishedOf,
  finishedShort,
  hasCensored,
  medianOf,
} from "./censoring";

// Rounds required as published: v1 (both arms) and v2 Memory OFF never finished a repetition, v2
// Memory ON finished 3 of 5.
const NONE_FINISHED = [null, null, null, null, null];
const V2_ON = [3, null, 3, 3, null];

describe("a repetition that did not finish is counted, never averaged", () => {
  it("says the published benchmarks in the words tailgate/censoring.py says them", () => {
    expect(finishedShort(NONE_FINISHED)).toBe("0 of 5 finished");
    expect(finishedShort(V2_ON)).toBe("3 of 5 finished, median 3");
  });

  it("takes the median over the repetitions that finished and averages the two middle ones", () => {
    expect(finishedShort([4, 5, null, 5, 4])).toBe(
      "4 of 5 finished, median 4.5",
    );
    expect(finishedShort([3, 3, 4, null, 3])).toBe("4 of 5 finished, median 3");
    expect(finishedShort([2, 3, null])).toBe("2 of 3 finished, median 2.5");
    expect(finishedShort([5, 1, 3])).toBe("3 of 3 finished, median 3");
  });

  it("writes the median to three significant digits, like every other number in the Lab", () => {
    expect(finishedShort([0.1, 0.2, null])).toBe(
      "2 of 3 finished, median 0.15",
    );
    expect(finishedShort([10, 10, null])).toBe("2 of 3 finished, median 10");
  });

  it("counts without a median when only the count is asked for", () => {
    expect(finishedCount(V2_ON)).toBe("3 of 5 finished");
    expect(finishedCount(NONE_FINISHED)).toBe("0 of 5 finished");
    expect(finishedCount([1, 2])).toBe("2 of 2 finished");
  });

  it("keeps the repetitions that finished, in order, and leaves its input alone", () => {
    const values = [4, null, 2, 3];
    expect(finishedOf(values)).toEqual([4, 2, 3]);
    expect(medianOf(finishedOf(values))).toBe(3);
    expect(values).toEqual([4, null, 2, 3]);
    expect(medianOf([])).toBeNull();
  });

  it("knows whether any repetition did not finish", () => {
    expect(hasCensored(V2_ON)).toBe(true);
    expect(hasCensored([3, 3, 4])).toBe(false);
    expect(hasCensored([])).toBe(false);
  });

  it("finds a censored repetition anywhere in an analysis, and none when there is none", () => {
    const published = analysis();
    expect(anyCensored(published)).toBe(true);
    expect(
      anyCensored({
        ...published,
        metrics: published.metrics.filter(
          (row) => row.key !== "rounds_required",
        ),
      }),
    ).toBe(false);
  });
});
