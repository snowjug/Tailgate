import type { Point } from "./geometry";

// A polyline as an SVG path with rounded corners. A corner never rounds wider than half of
// either segment, so two bends close together still read as two bends.
export function roundedPath(points: Point[], radius = 8): string {
  if (points.length < 2) return "";
  const parts = [`M${points[0].x} ${points[0].y}`];
  for (let index = 1; index < points.length - 1; index++) {
    const before = points[index - 1];
    const corner = points[index];
    const after = points[index + 1];
    const incoming = Math.hypot(corner.x - before.x, corner.y - before.y);
    const outgoing = Math.hypot(after.x - corner.x, after.y - corner.y);
    const round = Math.min(radius, incoming / 2, outgoing / 2);
    const enter = {
      x: corner.x - ((corner.x - before.x) / incoming) * round,
      y: corner.y - ((corner.y - before.y) / incoming) * round,
    };
    const leave = {
      x: corner.x + ((after.x - corner.x) / outgoing) * round,
      y: corner.y + ((after.y - corner.y) / outgoing) * round,
    };
    parts.push(
      `L${enter.x} ${enter.y}`,
      `Q${corner.x} ${corner.y} ${leave.x} ${leave.y}`,
    );
  }
  const last = points[points.length - 1];
  parts.push(`L${last.x} ${last.y}`);
  return parts.join(" ");
}
