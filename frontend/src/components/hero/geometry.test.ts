import { describe, expect, it } from "vitest";
import {
  TALL,
  WIDE,
  crackPath,
  curve,
  edgeToward,
  hexPath,
  hexPoints,
  impactPoint,
  layerRadius,
  layerSlots,
  ringRadius,
} from "./geometry";

describe("hexagons", () => {
  it("are regular, pointy-top and centred", () => {
    const points = hexPoints({ x: 100, y: 100 }, 50);
    expect(points).toHaveLength(6);
    expect(points[0].x).toBeCloseTo(100);
    expect(points[0].y).toBeCloseTo(50);
    for (const point of points)
      expect(Math.hypot(point.x - 100, point.y - 100)).toBeCloseTo(50);
    expect(hexPath({ x: 0, y: 0 }, 10).startsWith("M0.0 -10.0L")).toBe(true);
    expect(hexPath({ x: 0, y: 0 }, 10).endsWith("Z")).toBe(true);
  });

  it("hold up to twelve items per layer: corners first, then edge middles", () => {
    const slots = layerSlots({ x: 0, y: 0 }, 100, 9);
    expect(slots).toHaveLength(9);
    expect(slots[0]).toEqual(hexPoints({ x: 0, y: 0 }, 100)[0]);
    expect(layerSlots({ x: 0, y: 0 }, 100, 40)).toHaveLength(12);
    expect(layerSlots({ x: 0, y: 0 }, 100, 0)).toHaveLength(0);
  });
});

describe("layouts", () => {
  it("keep every core and the whole Verifier ring inside the scene, for both layouts", () => {
    for (const layout of [WIDE, TALL]) {
      for (const layers of [0, 1, 2, 3, 4, 9]) {
        const ring = ringRadius(layout, layers);
        expect(layout.shield.x - ring).toBeGreaterThanOrEqual(0);
        expect(layout.shield.x + ring).toBeLessThanOrEqual(layout.width);
        expect(layout.shield.y - ring).toBeGreaterThanOrEqual(0);
        expect(layout.shield.y + ring).toBeLessThanOrEqual(layout.height);
      }
      for (const core of [
        layout.strategist,
        layout.nemesis,
        layout.hindsight,
      ]) {
        expect(core.x - layout.coreRadius).toBeGreaterThanOrEqual(0);
        expect(core.x + layout.coreRadius).toBeLessThanOrEqual(layout.width);
        expect(core.y - layout.coreRadius).toBeGreaterThanOrEqual(0);
        expect(core.y + layout.coreRadius).toBeLessThanOrEqual(layout.height);
      }
    }
  });

  it("keep the figures clear of the controls that float over the wide scene", () => {
    for (const layout of [WIDE, TALL]) {
      // Three rounds is the most a run has: its ring and every core stay inside the free band.
      const ring = ringRadius(layout, 3);
      expect(layout.shield.y - ring).toBeGreaterThanOrEqual(layout.safe.top);
      expect(layout.shield.y + ring).toBeLessThanOrEqual(layout.safe.bottom);
      for (const [core, radius] of [
        [layout.strategist, layout.coreRadius],
        [layout.nemesis, layout.coreRadius],
        [layout.hindsight, layout.coreRadius * 0.62],
      ] as const) {
        expect(core.y - radius).toBeGreaterThanOrEqual(layout.safe.top);
        expect(core.y + radius).toBeLessThanOrEqual(layout.safe.bottom);
      }
    }
  });

  it("grow outwards one gap per layer and put the ring just outside the last one", () => {
    expect(layerRadius(WIDE, 1) - layerRadius(WIDE, 0)).toBe(WIDE.layerGap);
    expect(ringRadius(WIDE, 3)).toBe(layerRadius(WIDE, 2) + 34);
    expect(ringRadius(WIDE, 12)).toBe(ringRadius(WIDE, 4));
  });

  it("meet the shield on the side that faces the attacker, spread apart", () => {
    const radius = ringRadius(WIDE, 2);
    const [a, b] = [0, 1].map((i) => impactPoint(WIDE, radius, i, 2));
    expect(a.x).toBeGreaterThan(WIDE.shield.x);
    expect(a.x).toBeCloseTo(b.x);
    expect(b.y - a.y).toBeGreaterThan(30);
    const tall = impactPoint(TALL, radius, 0, 1);
    expect(tall.y).toBeLessThan(TALL.shield.y);
  });
});

describe("beam and crack helpers", () => {
  it("start a beam on the visible edge of a core, towards its target", () => {
    const edge = edgeToward({ x: 0, y: 0 }, { x: 100, y: 0 }, 20);
    expect(edge).toEqual({ x: 20, y: 0 });
    expect(edgeToward({ x: 5, y: 5 }, { x: 5, y: 5 }, 10)).toEqual({
      x: 5,
      y: 5,
    });
  });

  it("draw a crack that is deterministic per test and different between tests", () => {
    const from = { x: 700, y: 330 };
    expect(crackPath("TK-A", from, 120)).toBe(crackPath("TK-A", from, 120));
    expect(crackPath("TK-A", from, 120)).not.toBe(crackPath("TK-B", from, 120));
    expect(crackPath("TK-A", from, 120).split("L")).toHaveLength(7);
  });

  it("walk a curve from its first to its last control point", () => {
    const points = curve(WIDE.recallPath, 10);
    expect(points).toHaveLength(11);
    expect(points[0]).toEqual(WIDE.recallPath[0]);
    expect(points[10].x).toBeCloseTo(WIDE.nemesis.x);
    expect(points[10].y).toBeCloseTo(WIDE.nemesis.y);
  });
});
