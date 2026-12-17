import type { EdgeKind, Graph, GraphEdge, GraphNode } from "./graph";
import { nodeHeight, NODE } from "./face";
import { placeLabels, type EdgeLabel } from "./edgeLabels";
import { union, type Point, type Rect } from "./geometry";
import {
  CLEAR,
  PITCH,
  Router,
  type PortOption,
  type RouteRequest,
} from "./routing";

export const SPACE = { gap: 48, gutter: 72 } as const;

const LANE_PAD = 12;
const LANE_HEAD = 28;
const LANE_TITLE = { inset: 12, width: 132, height: 28 } as const;
const MAX_WIDENINGS = 6;

export interface PlacedNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  column: number;
}

export interface PlacedEdge {
  id: string;
  kind: EdgeKind;
  source: string;
  target: string;
  bundle: string;
  points: Point[];
  clean: boolean;
}

export interface Lane {
  id: "historian";
  rect: Rect;
  // The caption in the lane's corner; edges keep clear of it.
  title: Rect;
}

export interface Layout {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  labels: EdgeLabel[];
  lanes: Lane[];
  bounds: Rect;
}

interface Slot {
  node: GraphNode;
  rect: Rect;
  column: number;
}

// Columns follow the plans: version 1 is column 0. A placeholder whose plan is not known yet
// opens a column of its own, to the right of the last plan. A plan that no round attacks (the
// revision after the last round) has nothing to put under it, so it joins the stack of the
// column before instead of widening the drawing by a whole column.
function columnsOf(graph: Graph): Map<string, number> {
  const columns = new Map<string, number>();
  const faced = new Set<number>();
  for (const node of graph.nodes)
    if (node.kind !== "plan" && node.kind !== "memory" && node.ref.version)
      faced.add(node.ref.version);
  const plans = graph.nodes.filter((node) => node.kind === "plan");
  const trailing = new Set(
    plans
      .filter(
        (node) =>
          (node.ref.version ?? 1) > 1 && !faced.has(node.ref.version ?? 1),
      )
      .map((node) => node.id),
  );
  let open = Math.max(
    1,
    ...plans
      .filter((node) => !trailing.has(node.id))
      .map((node) => node.ref.version ?? 1),
  );
  for (const node of graph.nodes) {
    if (node.kind === "memory") columns.set(node.id, 0);
    else if (node.kind === "pending" && node.ref.version === undefined)
      columns.set(node.id, open++);
    else if (node.kind !== "lesson")
      columns.set(
        node.id,
        (node.ref.version ?? 1) - (trailing.has(node.id) ? 2 : 1),
      );
  }
  return columns;
}

function place(graph: Graph, gap: number, gutter: number) {
  const columns = columnsOf(graph);
  const count = Math.max(0, ...columns.values()) + 1;
  const left = (column: number) => column * (NODE.width + gutter);
  const slots = new Map<string, Slot>();
  // A plan comes first in its column, except one that follows the last round's tests.
  const rank = (node: GraphNode) =>
    node.kind === "plan"
      ? Number(columns.get(node.id) !== (node.ref.version ?? 1) - 1) * 5
      : ({ test: 1, outcome: 2, pending: 3 }[node.kind as string] ?? 4);

  const memory = graph.nodes.find((node) => node.kind === "memory");
  const memoryHeight = memory ? nodeHeight(memory) : 0;
  const top = memory ? memoryHeight + gap : 0;
  if (memory)
    slots.set(memory.id, {
      node: memory,
      column: 0,
      rect: { x: 0, y: 0, width: NODE.width, height: memoryHeight },
    });

  let bottom = top;
  for (let column = 0; column < count; column++) {
    const stack = graph.nodes
      .filter(
        (node) =>
          columns.get(node.id) === column &&
          node.kind !== "memory" &&
          node.kind !== "lesson",
      )
      .sort((a, b) => rank(a) - rank(b));
    let y = top;
    for (const node of stack) {
      const height = nodeHeight(node);
      slots.set(node.id, {
        node,
        column,
        rect: { x: left(column), y, width: NODE.width, height },
      });
      y += height + gap;
    }
    bottom = Math.max(bottom, y - gap);
  }

  const lessons = graph.nodes.filter((node) => node.kind === "lesson");
  let lane: Lane | null = null;
  if (lessons.length) {
    const source = (lesson: GraphNode) =>
      slots.get(
        graph.edges.find(
          (edge) => edge.kind === "store" && edge.target === lesson.id,
        )?.source ?? "",
      );
    // A lesson sits under the column of the test that produced it. Listing the lowest test's
    // lesson first lets the "stores" edges nest instead of crossing.
    const grouped = new Map<number, GraphNode[]>();
    for (const lesson of lessons) {
      const column = source(lesson)?.column ?? 0;
      grouped.set(column, [...(grouped.get(column) ?? []), lesson]);
    }
    for (const list of grouped.values())
      list.sort((a, b) => (source(b)?.rect.y ?? 0) - (source(a)?.rect.y ?? 0));
    const first = Math.min(...grouped.keys());
    const last = Math.max(...grouped.keys());
    const laneTop = bottom + gap - LANE_PAD - LANE_HEAD;
    let end = bottom + gap;
    for (const [column, list] of grouped) {
      let y = bottom + gap;
      for (const node of list) {
        const height = nodeHeight(node);
        slots.set(node.id, {
          node,
          column,
          rect: { x: left(column), y, width: NODE.width, height },
        });
        y += height + gap;
      }
      end = Math.max(end, y - gap);
    }
    const rect = {
      x: left(first) - LANE_PAD,
      y: laneTop,
      width: left(last) - left(first) + NODE.width + 2 * LANE_PAD,
      height: end + LANE_PAD - laneTop,
    };
    lane = {
      id: "historian",
      rect,
      title: {
        x: rect.x + LANE_TITLE.inset,
        y: rect.y + LANE_TITLE.inset,
        width: LANE_TITLE.width,
        height: LANE_TITLE.height,
      },
    };
  }
  return { slots, lane };
}

function option(
  node: string,
  side: PortOption["side"],
  offset: number,
  penalty = 0,
  lane = 0,
): PortOption {
  return { node, side, offset, penalty, lane };
}

function requestFor(
  edge: GraphEdge,
  slots: Map<string, Slot>,
): RouteRequest | null {
  const source = slots.get(edge.source);
  const target = slots.get(edge.target);
  if (!source || !target) return null;
  const sameColumn = source.column === target.column;
  const [from, to]: [PortOption[], PortOption[]] = (() => {
    switch (edge.kind) {
      case "attack":
        return [
          [option(edge.source, "left", 8)],
          [option(edge.target, "left", 0)],
        ];
      case "converge":
        return [
          [option(edge.source, "left", 16, 0, 1)],
          [option(edge.target, "left", 0)],
        ];
      case "fix":
        return [
          [
            option(edge.source, "right", -8),
            ...(sameColumn ? [option(edge.source, "bottom", 0)] : []),
          ],
          sameColumn
            ? [
                option(edge.target, "top", 0),
                option(edge.target, "right", 0, 24),
              ]
            : [option(edge.target, "left", -8)],
        ];
      case "memory":
        return [
          [option(edge.source, "bottom", 0)],
          [option(edge.target, "top", 0)],
        ];
      case "reuse":
        return [
          [option(edge.source, "right", 0)],
          [
            option(edge.target, "right", -16),
            option(edge.target, "left", 16, 60),
          ],
        ];
      case "store":
        return [
          [option(edge.source, "right", 8)],
          [
            option(edge.target, "top", 0),
            option(edge.target, "left", 0, 8),
            option(edge.target, "right", 0, 8),
          ],
        ];
      case "pending":
        return sameColumn
          ? [[option(edge.source, "left", 8)], [option(edge.target, "left", 0)]]
          : [
              [option(edge.source, "right", 0)],
              [
                option(edge.target, "left", 0),
                option(edge.target, "top", 0, 20),
              ],
            ];
    }
  })();
  return { id: edge.id, bundle: edge.bundle, from, to };
}

const PRIORITY: Record<EdgeKind, number> = {
  memory: 0,
  attack: 1,
  converge: 2,
  fix: 3,
  store: 4,
  reuse: 5,
  pending: 6,
};

function route(
  graph: Graph,
  slots: Map<string, Slot>,
  keepClear: Rect[],
  gap: number,
  gutter: number,
) {
  const requests = [...graph.edges]
    .map((edge, index) => ({ edge, index }))
    .sort(
      (a, b) =>
        PRIORITY[a.edge.kind] - PRIORITY[b.edge.kind] ||
        (slots.get(a.edge.source)?.column ?? 0) -
          (slots.get(b.edge.source)?.column ?? 0) ||
        a.index - b.index,
    )
    .flatMap(({ edge }) => {
      const request = requestFor(edge, slots);
      return request ? [{ edge, request }] : [];
    });
  const router = new Router(
    [
      ...[...slots.entries()].map(([id, slot]) => ({ id, rect: slot.rect })),
      ...keepClear.map((rect, index) => ({ id: `clear-${index}`, rect })),
    ],
    requests.map((item) => item.request),
    {
      x: Math.floor((gutter - 2 * CLEAR) / PITCH) + 1,
      y: Math.floor((gap - 2 * CLEAR) / PITCH) + 1,
    },
  );
  const edges: PlacedEdge[] = [];
  let clean = true;
  for (const { edge, request } of requests) {
    const routed = router.route(request);
    if (!routed) {
      clean = false;
      continue;
    }
    clean &&= routed.clean;
    edges.push({
      id: edge.id,
      kind: edge.kind,
      source: edge.source,
      target: edge.target,
      bundle: edge.bundle,
      points: routed.points,
      clean: routed.clean,
    });
  }
  return { edges, clean };
}

export function layoutGraph(graph: Graph): Layout {
  if (!graph.nodes.length)
    return {
      nodes: [],
      edges: [],
      labels: [],
      lanes: [],
      bounds: { x: 0, y: 0, width: 0, height: 0 },
    };
  let attempt = 0;
  for (;;) {
    const gap = SPACE.gap + attempt * PITCH;
    const gutter = SPACE.gutter + attempt * PITCH;
    const { slots, lane } = place(graph, gap, gutter);
    const { edges, clean } = route(
      graph,
      slots,
      lane ? [lane.title] : [],
      gap,
      gutter,
    );
    if (!clean && attempt < MAX_WIDENINGS) {
      attempt += 1;
      continue;
    }
    const labels = placeLabels(
      edges,
      [...slots.values()].map((slot) => slot.rect),
    );
    const order = new Map(graph.nodes.map((node, index) => [node.id, index]));
    const nodes = [...slots.values()]
      .sort(
        (a, b) =>
          a.column - b.column ||
          a.rect.y - b.rect.y ||
          (order.get(a.node.id) ?? 0) - (order.get(b.node.id) ?? 0),
      )
      .map(({ node, rect, column }) => ({ id: node.id, column, ...rect }));
    const lanes: Lane[] = lane ? [lane] : [];
    const points = edges.flatMap((edge) => edge.points);
    const bounds = union([
      ...nodes,
      ...labels.map((label) => label.rect),
      ...lanes.map((item) => item.rect),
      ...(points.length
        ? [
            union(
              points.map((point) => ({
                x: point.x,
                y: point.y,
                width: 0,
                height: 0,
              })),
            ),
          ]
        : []),
    ]);
    return { nodes, edges, labels, lanes, bounds };
  }
}
