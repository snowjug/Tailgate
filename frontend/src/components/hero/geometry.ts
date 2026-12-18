export interface Point {
  x: number;
  y: number;
}

// The scene is drawn in a fixed coordinate space and scaled to its box. The HUD (text, numerals,
// controls) is HTML placed by percentage, so it stays crisp and keeps its own type size.
export interface Layout {
  name: "wide" | "tall";
  width: number;
  height: number;
  strategist: Point;
  nemesis: Point;
  shield: Point;
  hindsight: Point;
  baseRadius: number;
  layerGap: number;
  coreRadius: number;
  // Anchor of the test chips: below the attacker, or under the shield on a tall screen.
  chips: Point;
  // Where the lessons drift when they are recalled for the attacker.
  recallPath: Point[];
  // The band of the scene that is free of the controls floating over it. The wide scene fills
  // the screen and the rail, the control line and the dock sit on top of it; the tall one sits
  // between them, so all of it is free.
  safe: { top: number; bottom: number };
}

export const WIDE: Layout = {
  name: "wide",
  width: 1280,
  height: 720,
  strategist: { x: 170, y: 366 },
  nemesis: { x: 1110, y: 366 },
  shield: { x: 640, y: 366 },
  hindsight: { x: 640, y: 600 },
  baseRadius: 56,
  layerGap: 36,
  coreRadius: 58,
  chips: { x: 1110, y: 500 },
  recallPath: [
    { x: 640, y: 600 },
    { x: 860, y: 570 },
    { x: 1010, y: 480 },
    { x: 1110, y: 366 },
  ],
  safe: { top: 128, bottom: 648 },
};

export const TALL: Layout = {
  name: "tall",
  width: 720,
  height: 980,
  strategist: { x: 130, y: 872 },
  nemesis: { x: 360, y: 176 },
  shield: { x: 360, y: 500 },
  hindsight: { x: 590, y: 872 },
  baseRadius: 54,
  layerGap: 38,
  coreRadius: 54,
  chips: { x: 360, y: 770 },
  recallPath: [
    { x: 590, y: 872 },
    { x: 690, y: 660 },
    { x: 560, y: 340 },
    { x: 360, y: 176 },
  ],
  safe: { top: 0, bottom: 980 },
};

export const MAX_LAYERS = 4;

// How far in from the stage's right edge the attacker's test chips end, as a percentage of the
// stage. The camera slides the stage while it follows an actor (see FOLLOW_PAN), so a chip nearer
// the edge than this would be cropped.
export const CHIPS_INSET = 7.5;

export const layerRadius = (layout: Layout, index: number): number =>
  layout.baseRadius + layout.layerGap * (index + 1);

// The Verifier ring hugs the outermost layer that exists, so the scan always surrounds the shield.
export const ringRadius = (layout: Layout, layers: number): number =>
  layerRadius(layout, Math.max(0, Math.min(layers, MAX_LAYERS) - 1)) + 34;

const pointyTop = (index: number): number =>
  (Math.PI / 3) * index - Math.PI / 2;

export function hexPoints(center: Point, radius: number): Point[] {
  return Array.from({ length: 6 }, (_, index) => ({
    x: center.x + radius * Math.cos(pointyTop(index)),
    y: center.y + radius * Math.sin(pointyTop(index)),
  }));
}

export function hexPath(center: Point, radius: number): string {
  const points = hexPoints(center, radius);
  return `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}Z`;
}

// Items of a layer sit on its corners first, then on the middle of its edges.
export function layerSlots(
  center: Point,
  radius: number,
  count: number,
): Point[] {
  const corners = hexPoints(center, radius);
  const middles = corners.map((from, index) => {
    const to = corners[(index + 1) % 6];
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  });
  return [...corners, ...middles].slice(0, Math.min(count, 12));
}

// A beam meets the shield on the side that faces the Nemesis.
export function impactPoint(
  layout: Layout,
  radius: number,
  index: number,
  total: number,
): Point {
  const spread = (index - (total - 1) / 2) * 34;
  return layout.name === "wide"
    ? { x: layout.shield.x + radius * 0.87, y: layout.shield.y + spread }
    : { x: layout.shield.x + spread, y: layout.shield.y - radius * 0.87 };
}

// Where a core's visible edge is, towards a target: beams start there, not at the centre.
export function edgeToward(from: Point, to: Point, radius: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return {
    x: from.x + (dx / length) * radius,
    y: from.y + (dy / length) * radius,
  };
}

// A deterministic zig-zag across a layer at the impact, different for every test id.
export function crackPath(seed: string, from: Point, length: number): string {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const random = () => {
    hash = (hash * 1103515245 + 12345) | 0;
    return ((hash >>> 8) & 0xffff) / 0xffff;
  };
  const steps = 6;
  let x = from.x;
  let y = from.y - length / 2;
  let path = `M${x.toFixed(1)} ${y.toFixed(1)}`;
  for (let step = 0; step < steps; step++) {
    x = from.x + (random() - 0.5) * 34;
    y += length / steps;
    path += `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return path;
}

// Points of a quadratic-ish curve through the given control points, for a flying shard.
export function curve(points: Point[], steps = 24): Point[] {
  const out: Point[] = [];
  for (let step = 0; step <= steps; step++) {
    const t = step / steps;
    let level = points;
    while (level.length > 1)
      level = level.slice(1).map((next, index) => ({
        x: level[index].x + (next.x - level[index].x) * t,
        y: level[index].y + (next.y - level[index].y) * t,
      }));
    out.push(level[0]);
  }
  return out;
}
