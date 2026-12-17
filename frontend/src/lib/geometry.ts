export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Side = "left" | "right" | "top" | "bottom";

export const snap4 = (value: number) => Math.round(value / 4) * 4;

export function segmentsOf(points: Point[]): [Point, Point][] {
  return points.slice(1).map((point, index) => [points[index], point]);
}

// The thin rectangle a straight segment occupies.
export function segmentBox([a, b]: [Point, Point]): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

// True when the two rectangles share area.
export function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

// True when the rectangles share area or merely touch, which is how a line meets a box.
export function touches(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  );
}

export function inflate(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + 2 * by,
    height: rect.height + 2 * by,
  };
}

export function union(rects: Rect[]): Rect {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// How many times two routes cross each other at right angles.
export function crossings(a: Point[], b: Point[]): number {
  let count = 0;
  for (const [a1, a2] of segmentsOf(a))
    for (const [b1, b2] of segmentsOf(b)) {
      const horizontal = a1.y === a2.y ? [a1, a2] : [b1, b2];
      const vertical = a1.y === a2.y ? [b1, b2] : [a1, a2];
      if (horizontal[0].y !== horizontal[1].y) continue;
      if (vertical[0].x !== vertical[1].x) continue;
      const x = vertical[0].x;
      const y = horizontal[0].y;
      const [left, right] = [horizontal[0].x, horizontal[1].x].sort(
        (p, q) => p - q,
      );
      const [top, bottom] = [vertical[0].y, vertical[1].y].sort(
        (p, q) => p - q,
      );
      if (x > left && x < right && y > top && y < bottom) count++;
    }
  return count;
}
