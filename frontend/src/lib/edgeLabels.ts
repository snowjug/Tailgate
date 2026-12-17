import type { EdgeKind } from "./graph";
import {
  inflate,
  overlaps,
  segmentBox,
  segmentsOf,
  snap4,
  touches,
  union,
  type Point,
  type Rect,
} from "./geometry";
import { measureText, type Font } from "./textMetrics";

export const LABEL_FONT: Font = { family: "sans", weight: 600, size: 13 };
const LABEL_HEIGHT = 20;
const LABEL_PAD = 12;

export const EDGE_LABEL: Record<EdgeKind, string> = {
  attack: "attacks",
  fix: "revises",
  memory: "recalls",
  reuse: "reused",
  store: "stores",
  converge: "passes",
  pending: "",
};

export interface LabelledEdge {
  kind: EdgeKind;
  bundle: string;
  points: Point[];
}

export interface EdgeLabel {
  bundle: string;
  kind: EdgeKind;
  text: string;
  rect: Rect;
}

function candidates(
  [a, b]: [Point, Point],
  width: number,
): { rect: Rect; cost: number }[] {
  const box = segmentBox([a, b]);
  const found: { rect: Rect; cost: number }[] = [];
  const vertical = box.width === 0;
  for (const share of [0.5, 0.3, 0.7]) {
    const cx = box.x + box.width * share;
    const cy = box.y + box.height * share;
    const cost = Math.abs(share - 0.5) * 10;
    found.push({
      rect: {
        x: snap4(cx - width / 2),
        y: snap4(cy - LABEL_HEIGHT / 2),
        width,
        height: LABEL_HEIGHT,
      },
      cost,
    });
    if (vertical) {
      for (const x of [cx + 6, cx - width - 6])
        found.push({
          rect: {
            x: snap4(x),
            y: snap4(cy - LABEL_HEIGHT / 2),
            width,
            height: LABEL_HEIGHT,
          },
          cost: cost + 3,
        });
    } else {
      for (const y of [cy - LABEL_HEIGHT - 4, cy + 4])
        found.push({
          rect: {
            x: snap4(cx - width / 2),
            y: snap4(y),
            width,
            height: LABEL_HEIGHT,
          },
          cost: cost + 3,
        });
    }
  }
  return found;
}

// Puts one label per kind of edge on a stretch of line where it covers no node, no other edge
// and no other label, keeping the drawing as small as it was.
export function placeLabels(edges: LabelledEdge[], nodes: Rect[]): EdgeLabel[] {
  const labels: EdgeLabel[] = [];
  const frame = inflate(union(nodes), 16);
  const bundles = new Map<string, LabelledEdge[]>();
  for (const edge of edges)
    if (EDGE_LABEL[edge.kind]) {
      const list = bundles.get(edge.bundle) ?? [];
      list.push(edge);
      bundles.set(edge.bundle, list);
    }
  // One label per kind says what a colour means; repeating it on every edge would only add noise.
  for (const [bundle, members] of bundles) {
    const kind = members[0].kind;
    if (labels.some((label) => label.kind === kind)) continue;
    const text = EDGE_LABEL[kind];
    const width = Math.ceil(measureText(text, LABEL_FONT)) + LABEL_PAD;
    const foreign = edges.filter((edge) => edge.bundle !== bundle);
    let best: { rect: Rect; cost: number } | null = null;
    for (const member of members)
      for (const segment of segmentsOf(member.points)) {
        const box = segmentBox(segment);
        const length = box.width + box.height;
        if (length < 16) continue;
        for (const { rect, cost } of candidates(segment, width)) {
          if (nodes.some((node) => overlaps(inflate(node, 4), rect))) continue;
          if (labels.some((label) => overlaps(inflate(label.rect, 4), rect)))
            continue;
          if (
            foreign.some((edge) =>
              segmentsOf(edge.points).some((other) =>
                touches(inflate(rect, 2), segmentBox(other)),
              ),
            )
          )
            continue;
          const outside =
            overlaps(frame, rect) &&
            rect.x >= frame.x &&
            rect.y >= frame.y &&
            rect.x + rect.width <= frame.x + frame.width &&
            rect.y + rect.height <= frame.y + frame.height
              ? 0
              : 50;
          const score = cost + outside - Math.min(length, 120) / 40;
          if (!best || score < best.cost) best = { rect, cost: score };
        }
      }
    if (best) labels.push({ bundle, kind, text, rect: best.rect });
  }
  return labels;
}
