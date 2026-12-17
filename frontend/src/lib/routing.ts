import { snap4, type Point, type Rect, type Side } from "./geometry";

export interface Obstacle {
  id: string;
  rect: Rect;
}

// Where an edge may attach: a side of a node, shifted along that side by `offset`. A port with a
// higher `lane` starts its run one track further out, clear of the ports before it.
export interface PortOption {
  node: string;
  side: Side;
  offset: number;
  penalty: number;
  lane?: number;
}

export interface RouteRequest {
  id: string;
  bundle: string;
  from: PortOption[];
  to: PortOption[];
}

export interface RoutedEdge {
  id: string;
  bundle: string;
  points: Point[];
  // False when the edge had to share a segment with an unrelated edge.
  clean: boolean;
}

export const CLEAR = 12;
export const PITCH = 8;

const BEND = 14;
const CROSS = 90;
const OVERLAP = 400;
const SHARED = 0.3;
// Weighted A*: a touch under the true distance keeps routes tidy and the search short.
const HEURISTIC = 0.9;

export function portPoint(rect: Rect, side: Side, offset: number): Point {
  const cx = rect.x + snap4(rect.width / 2) + offset;
  const cy = rect.y + snap4(rect.height / 2) + offset;
  switch (side) {
    case "left":
      return { x: rect.x, y: cy };
    case "right":
      return { x: rect.x + rect.width, y: cy };
    case "top":
      return { x: cx, y: rect.y };
    case "bottom":
      return { x: cx, y: rect.y + rect.height };
  }
}

const AWAY: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

const stubLength = (option: PortOption) => CLEAR + (option.lane ?? 0) * PITCH;

// Where the first straight run of an edge ends, one clearance away from its node.
function stubEndOf(rect: Rect, option: PortOption): Point {
  const at = portPoint(rect, option.side, option.offset);
  const away = AWAY[option.side];
  const length = stubLength(option);
  return { x: at.x + away.x * length, y: at.y + away.y * length };
}

class Heap {
  private readonly cost: number[] = [];
  private readonly value: number[] = [];

  get size() {
    return this.value.length;
  }

  push(cost: number, value: number) {
    let at = this.value.length;
    this.cost.push(cost);
    this.value.push(value);
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (this.cost[parent] <= cost) break;
      this.swap(parent, at);
      at = parent;
    }
  }

  pop(): { cost: number; value: number } {
    const top = { cost: this.cost[0], value: this.value[0] };
    const cost = this.cost.pop() ?? 0;
    const value = this.value.pop() ?? 0;
    if (this.value.length) {
      this.cost[0] = cost;
      this.value[0] = value;
      let at = 0;
      for (;;) {
        const left = at * 2 + 1;
        let next = at;
        if (left < this.cost.length && this.cost[left] < this.cost[next])
          next = left;
        if (
          left + 1 < this.cost.length &&
          this.cost[left + 1] < this.cost[next]
        )
          next = left + 1;
        if (next === at) break;
        this.swap(next, at);
        at = next;
      }
    }
    return top;
  }

  private swap(a: number, b: number) {
    [this.cost[a], this.cost[b]] = [this.cost[b], this.cost[a]];
    [this.value[a], this.value[b]] = [this.value[b], this.value[a]];
  }
}

type Axis = 0 | 1;

const MOVES: { axis: Axis; step: -1 | 1 }[] = [
  { axis: 0, step: -1 },
  { axis: 0, step: 1 },
  { axis: 1, step: -1 },
  { axis: 1, step: 1 },
];

interface Found {
  vertices: number[];
  from: PortOption;
  to: PortOption;
  clean: boolean;
}

const sorted = (values: Set<number>) => [...values].sort((a, b) => a - b);

// Orthogonal routes on a grid of tracks. Lines run beside every node (CLEAR away, then every
// PITCH) and through every port, so two edges can always take neighbouring tracks. Routes never
// enter a node's clearance zone, and unrelated edges never share a segment or a corner.
export class Router {
  private readonly xs: number[];
  private readonly ys: number[];
  private readonly xAt = new Map<number, number>();
  private readonly yAt = new Map<number, number>();
  private readonly ny: number;
  private readonly blockedVertex: Uint8Array;
  private readonly blockedH: Uint8Array;
  private readonly blockedV: Uint8Array;
  private readonly rects = new Map<string, Rect>();
  private readonly bundles = new Map<string, number>();
  // Who runs where: the bundle on a grid edge (2 * vertex + axis), passing straight through a
  // vertex either way, or turning or ending at it. -1 is free.
  private readonly onEdge: Int32Array;
  private readonly passH: Int32Array;
  private readonly passV: Int32Array;
  private readonly corner: Int32Array;

  constructor(
    obstacles: Obstacle[],
    requests: RouteRequest[],
    reach: { x: number; y: number },
  ) {
    const xs = new Set<number>();
    const ys = new Set<number>();
    for (const { id, rect } of obstacles) {
      this.rects.set(id, rect);
      for (let step = 0; step < reach.x; step++) {
        xs.add(rect.x - CLEAR - step * PITCH);
        xs.add(rect.x + rect.width + CLEAR + step * PITCH);
      }
      for (let step = 0; step < reach.y; step++) {
        ys.add(rect.y - CLEAR - step * PITCH);
        ys.add(rect.y + rect.height + CLEAR + step * PITCH);
      }
    }
    for (const request of requests)
      for (const option of [...request.from, ...request.to]) {
        const rect = this.rects.get(option.node);
        if (!rect) continue;
        const at = portPoint(rect, option.side, option.offset);
        const end = stubEndOf(rect, option);
        xs.add(end.x);
        ys.add(end.y);
        xs.add(at.x);
        ys.add(at.y);
      }
    this.xs = sorted(xs);
    this.ys = sorted(ys);
    this.xs.forEach((x, index) => this.xAt.set(x, index));
    this.ys.forEach((y, index) => this.yAt.set(y, index));
    const nx = this.xs.length;
    this.ny = this.ys.length;
    const vertices = nx * this.ny;
    this.blockedVertex = new Uint8Array(vertices);
    this.blockedH = new Uint8Array(vertices);
    this.blockedV = new Uint8Array(vertices);
    this.onEdge = new Int32Array(vertices * 2).fill(-1);
    this.passH = new Int32Array(vertices).fill(-1);
    this.passV = new Int32Array(vertices).fill(-1);
    this.corner = new Int32Array(vertices).fill(-1);
    for (const { rect } of obstacles) this.block(rect);
    this.reserve(requests);
  }

  private block(rect: Rect) {
    const left = rect.x - CLEAR;
    const right = rect.x + rect.width + CLEAR;
    const top = rect.y - CLEAR;
    const bottom = rect.y + rect.height + CLEAR;
    const nx = this.xs.length;
    for (let xi = 0; xi < nx; xi++) {
      const x = this.xs[xi];
      const insideX = x > left && x < right;
      const midX = xi + 1 < nx ? (x + this.xs[xi + 1]) / 2 : x;
      for (let yi = 0; yi < this.ny; yi++) {
        const y = this.ys[yi];
        const at = this.id(xi, yi);
        const insideY = y > top && y < bottom;
        if (insideX && insideY) this.blockedVertex[at] = 1;
        if (midX > left && midX < right && insideY) this.blockedH[at] = 1;
        if (yi + 1 < this.ny) {
          const midY = (y + this.ys[yi + 1]) / 2;
          if (insideX && midY > top && midY < bottom) this.blockedV[at] = 1;
        }
      }
    }
  }

  // Every edge keeps the corner where it leaves its node, so an edge routed earlier cannot run
  // through the start of one routed later.
  private reserve(requests: RouteRequest[]) {
    for (const request of requests) {
      const bundle = this.bundleOf(request.bundle);
      for (const option of [...request.from, ...request.to]) {
        if (option.penalty !== 0) continue;
        const end = this.stubEnd(option);
        if (end && this.corner[end.vertex] < 0)
          this.corner[end.vertex] = bundle;
      }
    }
  }

  private bundleOf(name: string): number {
    let index = this.bundles.get(name);
    if (index === undefined) {
      index = this.bundles.size;
      this.bundles.set(name, index);
    }
    return index;
  }

  private id(xi: number, yi: number) {
    return xi * this.ny + yi;
  }

  private stubEnd(option: PortOption): { vertex: number; axis: Axis } | null {
    const rect = this.rects.get(option.node);
    if (!rect) return null;
    const end = stubEndOf(rect, option);
    const xi = this.xAt.get(end.x);
    const yi = this.yAt.get(end.y);
    if (xi === undefined || yi === undefined) return null;
    const vertex = this.id(xi, yi);
    if (this.blockedVertex[vertex]) return null;
    return { vertex, axis: AWAY[option.side].x === 0 ? 1 : 0 };
  }

  // The cost of passing straight through (axis) or turning at a vertex, or null when forbidden.
  private passCost(vertex: number, bundle: number, axis: Axis | "turn") {
    const mine = (owner: number) => owner < 0 || owner === bundle;
    if (axis === "turn")
      return mine(this.passH[vertex]) &&
        mine(this.passV[vertex]) &&
        mine(this.corner[vertex])
        ? 0
        : null;
    const along = axis === 0 ? this.passH : this.passV;
    const across = axis === 0 ? this.passV : this.passH;
    if (!mine(along[vertex]) || !mine(this.corner[vertex])) return null;
    return mine(across[vertex]) ? 0 : CROSS;
  }

  private search(request: RouteRequest, overlap: boolean): Found | null {
    const bundle = this.bundleOf(request.bundle);
    const ny = this.ny;
    const nx = this.xs.length;
    const states = nx * ny * 2;
    const free = (vertex: number) =>
      overlap || this.passCost(vertex, bundle, "turn") !== null;

    const best = new Float64Array(states).fill(Infinity);
    const bestF = new Float64Array(states).fill(Infinity);
    const via = new Int32Array(states).fill(-1);
    const origin = new Array<PortOption | undefined>(states);
    const finishes: { option: PortOption; state: number }[] = [];
    const goals = new Map<number, { option: PortOption; axis: Axis }[]>();
    const targets: Point[] = [];
    // States are 0..states-1; a finished route is states + its index in `finishes`.
    const heap = new Heap();

    for (const option of request.to) {
      const end = this.stubEnd(option);
      if (!end || !free(end.vertex)) continue;
      const list = goals.get(end.vertex) ?? [];
      list.push({ option, axis: end.axis });
      goals.set(end.vertex, list);
      targets.push({
        x: this.xs[Math.floor(end.vertex / ny)],
        y: this.ys[end.vertex % ny],
      });
    }
    const remaining = (xi: number, yi: number) => {
      let nearest = Infinity;
      for (const target of targets)
        nearest = Math.min(
          nearest,
          Math.abs(this.xs[xi] - target.x) + Math.abs(this.ys[yi] - target.y),
        );
      return nearest * HEURISTIC;
    };

    for (const option of request.from) {
      const end = this.stubEnd(option);
      if (!end || !free(end.vertex)) continue;
      const state = end.vertex * 2 + end.axis;
      if (option.penalty < best[state]) {
        const f =
          option.penalty +
          remaining(Math.floor(end.vertex / ny), end.vertex % ny);
        best[state] = option.penalty;
        bestF[state] = f;
        origin[state] = option;
        heap.push(f, state);
      }
    }

    while (heap.size) {
      const { cost: f, value } = heap.pop();
      if (value >= states) {
        const done = finishes[value - states];
        const from = origin[done.state];
        if (!from) return null;
        const vertices: number[] = [];
        for (let at = done.state; at >= 0; at = via[at]) vertices.push(at >> 1);
        return {
          vertices: vertices.reverse(),
          from,
          to: done.option,
          clean: true,
        };
      }
      if (f > bestF[value]) continue;
      const cost = best[value];
      const vertex = value >> 1;
      const axis = (value & 1) as Axis;
      const xi = Math.floor(vertex / ny);
      const yi = vertex % ny;

      for (const goal of goals.get(vertex) ?? []) {
        finishes.push({ option: goal.option, state: value });
        heap.push(
          cost + goal.option.penalty + (goal.axis === axis ? 0 : BEND),
          states + finishes.length - 1,
        );
      }

      for (const move of MOVES) {
        const nxi = move.axis === 0 ? xi + move.step : xi;
        const nyi = move.axis === 1 ? yi + move.step : yi;
        if (nxi < 0 || nyi < 0 || nxi >= nx || nyi >= ny) continue;
        const next = this.id(nxi, nyi);
        if (this.blockedVertex[next]) continue;
        const low = move.step < 0 ? next : vertex;
        if (move.axis === 0 ? this.blockedH[low] : this.blockedV[low]) continue;
        const key = low * 2 + move.axis;
        const owner = this.onEdge[key];
        const foreign = owner >= 0 && owner !== bundle;
        if (foreign && !overlap) continue;
        const turning = move.axis !== axis;
        const here = this.passCost(vertex, bundle, turning ? "turn" : axis);
        if (here === null && !overlap) continue;
        const length =
          move.axis === 0
            ? Math.abs(this.xs[nxi] - this.xs[xi])
            : Math.abs(this.ys[nyi] - this.ys[yi]);
        const total =
          cost +
          length * (owner === bundle ? SHARED : 1) +
          (turning ? BEND : 0) +
          (here ?? OVERLAP) +
          (foreign ? OVERLAP : 0);
        const state = next * 2 + move.axis;
        if (total < best[state]) {
          best[state] = total;
          via[state] = value;
          origin[state] = origin[value];
          const priority = total + remaining(nxi, nyi);
          bestF[state] = priority;
          heap.push(priority, state);
        }
      }
    }
    return null;
  }

  private record(found: Found, bundle: number) {
    const ny = this.ny;
    const { vertices } = found;
    const axisOf = (a: number, b: number): Axis =>
      Math.floor(a / ny) === Math.floor(b / ny) ? 1 : 0;
    const claim = (list: Int32Array, at: number) => {
      if (list[at] < 0) list[at] = bundle;
    };
    vertices.forEach((vertex, index) => {
      const previous = vertices[index - 1];
      const next = vertices[index + 1];
      if (next !== undefined)
        claim(this.onEdge, Math.min(vertex, next) * 2 + axisOf(vertex, next));
      if (previous === undefined || next === undefined)
        return claim(this.corner, vertex);
      const incoming = axisOf(previous, vertex);
      if (incoming !== axisOf(vertex, next)) claim(this.corner, vertex);
      else claim(incoming === 0 ? this.passH : this.passV, vertex);
    });
  }

  route(request: RouteRequest): RoutedEdge | null {
    let found = this.search(request, false);
    if (!found) {
      found = this.search(request, true);
      if (found) found.clean = false;
    }
    if (!found) return null;
    this.record(found, this.bundleOf(request.bundle));
    const start = this.rects.get(found.from.node);
    const end = this.rects.get(found.to.node);
    if (!start || !end) return null;
    return {
      id: request.id,
      bundle: request.bundle,
      clean: found.clean,
      points: simplify([
        portPoint(start, found.from.side, found.from.offset),
        ...found.vertices.map((vertex) => ({
          x: this.xs[Math.floor(vertex / this.ny)],
          y: this.ys[vertex % this.ny],
        })),
        portPoint(end, found.to.side, found.to.offset),
      ]),
    };
  }
}

// Drops points that sit on a straight run.
export function simplify(points: Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (last && last.x === point.x && last.y === point.y) continue;
    const before = kept[kept.length - 2];
    if (
      last &&
      before &&
      ((before.x === last.x && last.x === point.x) ||
        (before.y === last.y && last.y === point.y))
    )
      kept.pop();
    kept.push(point);
  }
  return kept;
}
