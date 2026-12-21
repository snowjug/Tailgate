import { vaultWords } from "../../copy/vault";
import type { ViewMode } from "../../copy/view";
import type { Cluster, Layout, Point } from "../../lib/constellation";
import { classLabel, lessonSentence, situationLabel, testLabel } from "./words";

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
  // The text was written by an AI: the card says so, and is marked for it.
  ai: boolean;
}

export function pointOf(cluster: Cluster, point: Point) {
  return {
    x: cluster.x + (cluster.cx + point.x) * cluster.scale,
    y: cluster.y + (cluster.cy + point.y) * cluster.scale,
  };
}

// What the hover card says about every node of the map, by key.
export function tipsOf(layout: Layout, view: ViewMode): Map<string, Tip> {
  const found = new Map<string, Tip>();
  const words = vaultWords(view);
  for (const cluster of layout.clusters) {
    const klass = classLabel(view, cluster.failureClass);
    for (const node of cluster.lessons)
      found.set(node.key, {
        ...pointOf(cluster, node),
        text: lessonSentence(view, node.lesson),
        sub: `${situationLabel(view, node.lesson.domain)} · ${klass}`,
        ai: false,
      });
    for (const node of cluster.observations)
      found.set(node.key, {
        ...pointOf(cluster, node),
        text: node.observation.text,
        sub: words.tip.pattern,
        ai: true,
      });
    for (const chip of cluster.chips)
      found.set(chip.key, {
        ...pointOf(cluster, chip),
        text: testLabel(view, chip.testId),
        sub: situationLabel(view, chip.domain),
        ai: false,
      });
    for (const tile of cluster.tiles)
      found.set(tile.key, {
        ...pointOf(cluster, tile),
        text: situationLabel(view, tile.domain),
        sub: klass,
        ai: false,
      });
  }
  return found;
}
