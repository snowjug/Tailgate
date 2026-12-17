import {
  inflate,
  overlaps,
  segmentBox,
  segmentsOf,
  type Point,
  type Rect,
} from "../lib/geometry";
import { SPACE, type Layout } from "../lib/layout";
import { CLEAR } from "../lib/routing";

const rect = (node: Layout["nodes"][number]): Rect => ({
  x: node.x,
  y: node.y,
  width: node.width,
  height: node.height,
});

const inside = (outer: Rect, point: Point) =>
  point.x >= outer.x &&
  point.x <= outer.x + outer.width &&
  point.y >= outer.y &&
  point.y <= outer.y + outer.height;

const contains = (outer: Rect, inner: Rect) =>
  inside(outer, inner) &&
  inside(outer, { x: inner.x + inner.width, y: inner.y + inner.height });

// Two straight runs on one line that share more than a point.
export function runsAlong(a: [Point, Point], b: [Point, Point]): boolean {
  const flat = (s: [Point, Point]) => s[0].y === s[1].y;
  if (flat(a) !== flat(b)) return false;
  const axis = flat(a) ? "x" : "y";
  const line = flat(a) ? "y" : "x";
  if (a[0][line] !== b[0][line]) return false;
  const [a1, a2] = [a[0][axis], a[1][axis]].sort((p, q) => p - q);
  const [b1, b2] = [b[0][axis], b[1][axis]].sort((p, q) => p - q);
  return Math.min(a2, b2) - Math.max(a1, b1) > 0;
}

// Every rule a drawing has to keep, as readable sentences. Empty means the layout is sound.
export function layoutViolations(layout: Layout): string[] {
  const problems: string[] = [];
  const boxes = layout.nodes.map((node) => ({ id: node.id, rect: rect(node) }));

  for (const node of layout.nodes)
    for (const key of ["x", "y", "width", "height"] as const)
      if (node[key] % 4 !== 0)
        problems.push(`${node.id}.${key} is ${node[key]}`);

  for (let first = 0; first < boxes.length; first++)
    for (let second = first + 1; second < boxes.length; second++) {
      const a = boxes[first].rect;
      const b = boxes[second].rect;
      const dx = Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width);
      const dy = Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height);
      const pair = `${boxes[first].id} and ${boxes[second].id}`;
      if (dx < 0 && dy < 0) problems.push(`${pair} overlap`);
      else if (dx < 0 && dy < SPACE.gap)
        problems.push(`${pair} are ${dy}px apart vertically`);
      else if (dy < 0 && dx < SPACE.gutter)
        problems.push(`${pair} are ${dx}px apart horizontally`);
      else if (dx < SPACE.gutter && dy < SPACE.gap)
        problems.push(`${pair} are closer than a column and a row apart`);
    }

  for (const edge of layout.edges) {
    if (!edge.clean) problems.push(`${edge.id} had to share a segment`);
    for (const segment of segmentsOf(edge.points)) {
      if (segment[0].x !== segment[1].x && segment[0].y !== segment[1].y)
        problems.push(`${edge.id} has a diagonal segment`);
      for (const box of boxes) {
        const ends = box.id === edge.source || box.id === edge.target;
        if (overlaps(segmentBox(segment), box.rect))
          problems.push(`${edge.id} passes through ${box.id}`);
        else if (
          !ends &&
          overlaps(segmentBox(segment), inflate(box.rect, CLEAR - 1))
        )
          problems.push(`${edge.id} runs closer than ${CLEAR}px to ${box.id}`);
      }
    }
    for (const point of edge.points)
      if (!inside(layout.bounds, point))
        problems.push(`${edge.id} leaves the bounds`);
  }

  for (let first = 0; first < layout.edges.length; first++)
    for (let second = first + 1; second < layout.edges.length; second++) {
      const a = layout.edges[first];
      const b = layout.edges[second];
      if (a.bundle === b.bundle) continue;
      for (const one of segmentsOf(a.points))
        for (const other of segmentsOf(b.points))
          if (runsAlong(one, other))
            problems.push(`${a.id} and ${b.id} run along each other`);
    }

  for (const box of boxes)
    if (!contains(layout.bounds, box.rect))
      problems.push(`${box.id} is outside the bounds`);

  layout.labels.forEach((label, index) => {
    for (const box of boxes)
      if (overlaps(label.rect, box.rect))
        problems.push(`the ${label.text} label covers ${box.id}`);
    for (const other of layout.labels.slice(index + 1))
      if (overlaps(label.rect, other.rect))
        problems.push(`the ${label.text} and ${other.text} labels overlap`);
    if (!contains(layout.bounds, label.rect))
      problems.push(`the ${label.text} label is outside the bounds`);
  });
  return problems;
}
