import type { Cluster, Layout, Point } from "../../lib/constellation";
import { classGlyph, domainGlyph } from "../../lib/glyphs";

// What the pointer or keyboard is on, and which nodes that lights up.
export interface Focus {
  active: string | null;
  related: Set<string> | null;
  selected: string | null;
}

export interface Handlers {
  onOpen: (key: string, opener: Element) => void;
  onHover: (key: string | null) => void;
  onFocusKey: (key: string | null) => void;
}

export interface Tip {
  x: number;
  y: number;
  text: string;
  sub: string;
}

export function pointOf(cluster: Cluster, point: Point) {
  return {
    x: cluster.x + (cluster.cx + point.x) * cluster.scale,
    y: cluster.y + (cluster.cy + point.y) * cluster.scale,
  };
}

// What the hover card says about every node of the map, by key.
export function tipsOf(layout: Layout): Map<string, Tip> {
  const found = new Map<string, Tip>();
  for (const cluster of layout.clusters) {
    const klass = classGlyph(cluster.failureClass).label;
    for (const node of cluster.lessons)
      found.set(node.key, {
        ...pointOf(cluster, node),
        text: node.lesson.text,
        sub: `${domainGlyph(node.lesson.domain).label} · ${klass}`,
      });
    for (const node of cluster.observations)
      found.set(node.key, {
        ...pointOf(cluster, node),
        text: node.observation.text,
        sub: "Observation",
      });
    for (const chip of cluster.chips)
      found.set(chip.key, {
        ...pointOf(cluster, chip),
        text: chip.testId,
        sub: domainGlyph(chip.domain).label,
      });
    for (const tile of cluster.tiles)
      found.set(tile.key, {
        ...pointOf(cluster, tile),
        text: domainGlyph(tile.domain).label,
        sub: klass,
      });
  }
  return found;
}
