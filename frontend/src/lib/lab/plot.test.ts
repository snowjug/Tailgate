import { describe, expect, it } from "vitest";
import type { Arm } from "../../types";
import { PLOT, axisOf, plotModel, scale, signOf } from "./plot";

const arm = (values: (number | null)[]): Arm => {
  const known = values.filter((value): value is number => value !== null);
  const whole = known.length === values.length && known.length > 0;
  return {
    values,
    mean: whole ? known.reduce((a, b) => a + b, 0) / known.length : null,
    minimum: whole ? Math.min(...known) : null,
    maximum: whole ? Math.max(...known) : null,
  };
};

describe("axisOf and scale", () => {
  it("spans the smallest to the largest value of both arms", () => {
    expect(axisOf([3, null, 5, 4])).toEqual({ lo: 3, hi: 5 });
    expect(axisOf([null, null])).toBeNull();
    const axis = { lo: 2, hi: 6 };
    expect(scale(axis, 2, 10, 110)).toBe(10);
    expect(scale(axis, 6, 10, 110)).toBe(110);
    expect(scale(axis, 4, 10, 110)).toBe(60);
  });

  it("puts a single-valued axis in the middle instead of dividing by zero", () => {
    expect(scale({ lo: 5, hi: 5 }, 5, 10, 110)).toBe(60);
  });
});

describe("signOf", () => {
  it("is better when ON moves the way the metric wants, worse when it does not", () => {
    expect(signOf("higher", 3, 4)).toBe("better");
    expect(signOf("higher", 4, 3)).toBe("worse");
    expect(signOf("lower", 3, 4)).toBe("worse");
    expect(signOf("lower", 4, 3)).toBe("better");
    expect(signOf("higher", 4, 4)).toBe("equal");
    expect(signOf("lower", 0, 0)).toBe("equal");
  });

  it("uses the server's subtraction, so a line and the sign-test count agree", () => {
    expect(signOf("higher", 0.8, 1)).toBe("better");
    expect(signOf("higher", 1, 0.8)).toBe("worse");
  });
});

describe("plotModel", () => {
  const model = plotModel("higher", arm([2, 3, 4]), arm([4, 3, 2]));

  it("maps the smallest value to the left end and the largest to the right end", () => {
    const [left, right] = model.span;
    expect(left).toBe(PLOT.left);
    expect(model.pairs[0].on.x).toBe(right);
    expect(model.pairs[0].off.x).toBe(left);
    expect(model.pairs[1].off.x).toBe(model.pairs[1].on.x);
    expect(model.gutter).toBeNull();
  });

  it("colours each repetition by what ON did to a metric that wants higher or lower", () => {
    expect(model.pairs.map((pair) => pair.sign)).toEqual([
      "better",
      "equal",
      "worse",
    ]);
    const lower = plotModel("lower", arm([2, 3, 4]), arm([4, 3, 2]));
    expect(lower.pairs.map((pair) => pair.sign)).toEqual([
      "worse",
      "equal",
      "better",
    ]);
  });

  it("puts every repetition on its own line, evenly spaced and centred", () => {
    const ys = model.pairs.map((pair) => pair.y);
    expect(ys[1] - ys[0]).toBe(ys[2] - ys[1]);
    expect((ys[0] + ys[2]) / 2).toBe(PLOT.height / 2);
    const one = plotModel("higher", arm([1]), arm([2]));
    expect(one.pairs[0].y).toBe(PLOT.height / 2);
  });

  it("marks each arm's mean with a tick at the mean's own position", () => {
    const spread = plotModel("higher", arm([2, 2, 2]), arm([4, 4, 4]));
    const [left, right] = spread.span;
    expect(spread.means.off).toBe(left);
    expect(spread.means.on).toBe(right);
  });

  it("parts two ticks that would hide each other", () => {
    const same = plotModel("higher", arm([2, 4]), arm([2, 4]));
    expect(same.means.on! - same.means.off!).toBe(3);
  });

  it("never guesses a position for a missing value: it goes to the gutter, OFF left of ON, with no line", () => {
    const partial = plotModel(
      "lower",
      arm([null, null, null]),
      arm([3, null, 3]),
    );
    const [, end] = partial.span;
    expect(partial.gutter).not.toBeNull();
    expect(end).toBeLessThan(partial.gutter!);
    const [first, second] = partial.pairs;
    expect(first.off.value).toBeNull();
    expect(first.off.x).toBeGreaterThan(end);
    expect(second.on.value).toBeNull();
    expect(second.off.x).toBeLessThan(second.on.x);
    expect(partial.pairs.every((pair) => pair.sign === null)).toBe(true);
    expect(first.on.x).toBeLessThanOrEqual(end);
    expect(partial.means).toEqual({ off: null, on: null });
  });

  it("has no axis at all when nothing was measured", () => {
    const none = plotModel("lower", arm([null, null]), arm([null, null]));
    expect(none.axis).toBeNull();
    expect(none.pairs.every((pair) => pair.off.value === null)).toBe(true);
  });

  it("gives a metric with no direction no colour, only positions", () => {
    const flat = plotModel(null, arm([1, 2]), arm([2, 1]));
    expect(flat.pairs.map((pair) => pair.sign)).toEqual([null, null]);
    expect(flat.pairs[0].on.x).toBeGreaterThan(flat.pairs[0].off.x);
  });
});
