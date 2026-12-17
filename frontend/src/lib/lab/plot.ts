import type { Arm, Direction } from "../../types";

// The plot is drawn in this fixed box and scaled by the browser, so circles stay circles.
export const PLOT = {
  width: 400,
  height: 68,
  left: 14,
  right: 14,
  top: 12,
  bottom: 12,
  gutter: 30,
  step: 10,
} as const;

export type Sign = "better" | "equal" | "worse";

export interface Axis {
  lo: number;
  hi: number;
}

// From the smallest to the largest value of both arms; null when nothing was measured.
export function axisOf(values: (number | null)[]): Axis | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length
    ? { lo: Math.min(...known), hi: Math.max(...known) }
    : null;
}

// A linear map onto [from, to]. An axis with a single value has no span, so it sits in the middle.
export function scale(
  axis: Axis,
  value: number,
  from: number,
  to: number,
): number {
  if (axis.hi === axis.lo) return (from + to) / 2;
  return from + ((value - axis.lo) / (axis.hi - axis.lo)) * (to - from);
}

// The same subtraction the server uses for its sign test, so a line and its count never disagree.
export function signOf(direction: Direction, off: number, on: number): Sign {
  const difference = on - off;
  if (difference === 0) return "equal";
  return difference > 0 === (direction === "higher") ? "better" : "worse";
}

export interface Dot {
  value: number | null;
  x: number;
}

export interface PlotPair {
  repetition: number;
  y: number;
  off: Dot;
  on: Dot;
  // Only a repetition measured in both arms, on a metric with a direction, has a sign.
  sign: Sign | null;
}

export interface PlotModel {
  axis: Axis | null;
  // Where the axis starts and ends; a column to its right holds the dots that have no value.
  span: [number, number];
  gutter: number | null;
  pairs: PlotPair[];
  means: { off: number | null; on: number | null };
}

export function plotModel(
  direction: Direction | null,
  off: Arm,
  on: Arm,
): PlotModel {
  const values = [...off.values, ...on.values];
  const axis = axisOf(values);
  const missing = values.some((value) => value === null);
  const right = PLOT.width - PLOT.right;
  const end = missing ? right - PLOT.gutter : right;
  const gutter = missing ? right - PLOT.gutter / 2 : null;
  // A dot with no value sits in the gutter, the OFF one left of the ON one, never on the axis.
  const place = (value: number | null, side: -1 | 1): Dot => ({
    value,
    x:
      value === null || axis === null
        ? (gutter ?? right) + side * (PLOT.gutter / 5)
        : scale(axis, value, PLOT.left, end),
  });
  const count = Math.max(off.values.length, on.values.length);
  const step =
    count > 1
      ? Math.min(
          PLOT.step,
          (PLOT.height - PLOT.top - PLOT.bottom) / (count - 1),
        )
      : 0;
  const first = (PLOT.height - step * (count - 1)) / 2;
  const pairs = Array.from({ length: count }, (_, index): PlotPair => {
    const a = off.values[index] ?? null;
    const b = on.values[index] ?? null;
    return {
      repetition: index + 1,
      y: first + step * index,
      off: place(a, -1),
      on: place(b, 1),
      sign:
        direction !== null && a !== null && b !== null
          ? signOf(direction, a, b)
          : null,
    };
  });
  const mean = (value: number | null) =>
    value === null || axis === null ? null : scale(axis, value, PLOT.left, end);
  const offMean = mean(off.mean);
  const onMean = mean(on.mean);
  // Two means at the same place would hide one tick, so they part by a hair.
  const together =
    offMean !== null && onMean !== null && Math.abs(offMean - onMean) < 3;
  return {
    axis,
    span: [PLOT.left, end],
    gutter,
    pairs,
    means: {
      off: together ? offMean - 1.5 : offMean,
      on: together ? onMean + 1.5 : onMean,
    },
  };
}
