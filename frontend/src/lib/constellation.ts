import type { BankObservation } from "../types";
import {
  domainsOf,
  type VaultData,
  type VaultLesson,
  type VaultReuse,
} from "./bank";
import { compareClasses } from "./glyphs";

// Everything is in pixels. A cluster is laid out around its own centre, then packed into rows.
// There is no physics: the same data and width always give the same picture.
export const SIZE = {
  lesson: 12,
  observation: 7,
  glyph: 22,
  tile: 36,
  chipHeight: 24,
  chipChar: 7.2,
  chipPad: 20,
  gap: 24,
  margin: 8,
} as const;

const MIN_LESSON_RING = 76;
const RING_GAP = 26;
const STATION_GAP = 14;
const LESSON_CHORD = 30;
const OBSERVATION_CHORD = 20;
// Lessons keep clear of the class label under the centre glyph on the bottom half.
const HALF_SPAN = { top: 70, bottom: 42 } as const;
const SIDE_ANGLE = { top: -90, bottom: 90 } as const;
const LABEL_HALF_WIDTH = 56;
const DEFAULT_WIDTH = 960;
const SAMPLES = 16;

export type Side = "top" | "bottom";
export type LinkKind =
  "verified-in" | "verified-by" | "source" | "transfer" | "recall";

export interface Point {
  x: number;
  y: number;
}

export interface PlacedLesson extends Point {
  key: string;
  lesson: VaultLesson;
  angle: number;
}

export interface PlacedObservation extends Point {
  key: string;
  observation: BankObservation;
  angle: number;
}

export interface PlacedTile extends Point {
  key: string;
  domain: string;
  failureClass: string;
}

export interface PlacedChip extends Point {
  key: string;
  testId: string;
  domain: string;
  failureClass: string;
  width: number;
}

export interface PlacedLink {
  key: string;
  kind: LinkKind;
  from: string;
  to: string;
  d: string;
  // The runs behind a recall or transfer link: only real reuse data ever creates one.
  runs: VaultReuse[];
}

export interface Cluster {
  key: string;
  failureClass: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  // Where the ring centre sits inside the box, before scaling.
  cx: number;
  cy: number;
  r1: number;
  r2: number;
  lessons: PlacedLesson[];
  observations: PlacedObservation[];
  tiles: PlacedTile[];
  chips: PlacedChip[];
  links: PlacedLink[];
}

export interface Layout {
  width: number;
  height: number;
  clusters: Cluster[];
}

export const lessonKey = (id: string) => `lesson:${id}`;
export const observationKey = (id: string) => `obs:${id}`;
export const tileKey = (failureClass: string, domain: string) =>
  `tile:${failureClass}:${domain}`;
export const chipKey = (failureClass: string, testId: string) =>
  `test:${failureClass}:${testId}`;

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;
const round = (value: number) => Math.round(value * 10) / 10;
const polar = (radius: number, degrees: number): Point => ({
  x: Math.cos(rad(degrees)) * radius,
  y: Math.sin(rad(degrees)) * radius,
});
const angleOf = (point: Point) => deg(Math.atan2(point.y, point.x));
const at = (point: Point) => `${round(point.x)} ${round(point.y)}`;

function wrap(degrees: number): number {
  const value = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return value === -180 ? 180 : value;
}

export function chipWidth(testId: string): number {
  return Math.round(testId.length * SIZE.chipChar + SIZE.chipPad);
}

interface Slice {
  domain: string;
  side: Side;
  start: number;
  span: number;
}

// Each domain keeps its side in every cluster: even positions on top, odd ones below.
function slicesOf(present: string[], all: string[]): Slice[] {
  const slices: Slice[] = [];
  for (const side of ["top", "bottom"] as const) {
    const row = present.filter(
      (domain) => (all.indexOf(domain) % 2 === 0 ? "top" : "bottom") === side,
    );
    const span = (2 * HALF_SPAN[side]) / Math.max(row.length, 1);
    row.forEach((domain, index) =>
      slices.push({
        domain,
        side,
        start: SIDE_ANGLE[side] - HALF_SPAN[side] + index * span,
        span,
      }),
    );
  }
  return slices;
}

// The smallest ring on which `count` nodes share an arc and stay `chord` pixels apart.
function ringFor(count: number, span: number, chord: number): number {
  return count > 1 ? chord / 2 / Math.sin(rad(span / count / 2)) : 0;
}

interface Drawn {
  d: string;
  points: Point[];
}

function straight(from: Point, to: Point): Drawn {
  return { d: `M${at(from)} L${at(to)}`, points: [from, to] };
}

// Transfers sweep round the outside of the rings, so they never cut through a node.
function sweep(from: Point, to: Point, radius: number, lean: number): Drawn {
  const delta = wrap(angleOf(to) - angleOf(from));
  if (Math.abs(delta) > 40) {
    const a = polar(radius, angleOf(from) + delta / 3);
    const b = polar(radius, angleOf(to) - delta / 3);
    const points = Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const t = i / SAMPLES;
      const u = 1 - t;
      const mix = (p0: number, p1: number, p2: number, p3: number) =>
        u ** 3 * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t ** 3 * p3;
      return {
        x: mix(from.x, a.x, b.x, to.x),
        y: mix(from.y, a.y, b.y, to.y),
      };
    });
    return { d: `M${at(from)} C${at(a)} ${at(b)} ${at(to)}`, points };
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const side = delta === 0 ? lean : Math.sign(delta) * lean;
  const control = {
    x: (from.x + to.x) / 2 - (dy / length) * 34 * side,
    y: (from.y + to.y) / 2 + (dx / length) * 34 * side,
  };
  const points = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const t = i / SAMPLES;
    const u = 1 - t;
    return {
      x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
    };
  });
  return { d: `M${at(from)} Q${at(control)} ${at(to)}`, points };
}

function placeLessons(
  lessons: VaultLesson[],
  slices: Slice[],
  r1: number,
): PlacedLesson[] {
  return slices.flatMap((slice) => {
    const group = lessons.filter((lesson) => lesson.domain === slice.domain);
    return group.map((lesson, index) => {
      const angle = slice.start + ((index + 0.5) * slice.span) / group.length;
      return { key: lessonKey(lesson.id), lesson, angle, ...polar(r1, angle) };
    });
  });
}

// Observations sit beside the lessons they were consolidated from, spread so none overlap.
function placeObservations(
  slice: Slice,
  group: BankObservation[],
  placed: Map<string, PlacedLesson>,
  r2: number,
): PlacedObservation[] {
  const middle = slice.start + slice.span / 2;
  const wanted = group
    .map((observation) => {
      const angles = observation.source_document_ids.flatMap((id) => {
        const node = placed.get(id);
        return node ? [node.angle] : [];
      });
      const mean = angles.length
        ? angles.reduce((a, b) => a + b, 0) / angles.length
        : middle;
      return { observation, angle: mean };
    })
    .sort((a, b) => a.angle - b.angle);
  const gap = deg(2 * Math.asin(OBSERVATION_CHORD / 2 / r2));
  const low = slice.start + gap / 2;
  const high = slice.start + slice.span - gap / 2;
  const angles = wanted.map((item) => item.angle);
  for (let i = 0; i < angles.length; i++)
    angles[i] = Math.max(angles[i], i === 0 ? low : angles[i - 1] + gap);
  for (let i = angles.length - 1; i >= 0; i--)
    angles[i] = Math.min(
      angles[i],
      i === angles.length - 1 ? high : angles[i + 1] - gap,
    );
  return wanted.map(({ observation }, i) => ({
    key: observationKey(observation.id),
    observation,
    angle: angles[i],
    ...polar(r2, angles[i]),
  }));
}

interface Stations {
  tiles: PlacedTile[];
  chips: PlacedChip[];
  extent: Record<Side, number>;
  left: number;
  right: number;
}

// Each domain gets a station outside the rings: the tests that ran there, then the domain tile.
function placeStations(
  failureClass: string,
  slices: Slice[],
  tests: Map<string, string[]>,
  r2: number,
): Stations {
  const tiles: PlacedTile[] = [];
  const chips: PlacedChip[] = [];
  const extent = { top: 0, bottom: 0 };
  let left = 0;
  let right = 0;
  for (const side of ["top", "bottom"] as const) {
    const row = slices.filter((slice) => slice.side === side);
    const widths = row.map((slice) =>
      Math.max(
        SIZE.tile,
        ...(tests.get(slice.domain) ?? []).map((id) => chipWidth(id)),
      ),
    );
    const total =
      widths.reduce((a, b) => a + b, 0) + 12 * Math.max(row.length - 1, 0);
    const direction = side === "top" ? -1 : 1;
    let cursor = -total / 2;
    row.forEach(({ domain }, index) => {
      const centre = cursor + widths[index] / 2;
      cursor += widths[index] + 12;
      const ids = tests.get(domain) ?? [];
      let offset = r2 + STATION_GAP;
      for (const testId of ids) {
        chips.push({
          key: chipKey(failureClass, testId),
          testId,
          domain,
          failureClass,
          width: chipWidth(testId),
          x: centre,
          y: direction * (offset + SIZE.chipHeight / 2),
        });
        offset += SIZE.chipHeight + 4;
      }
      offset += ids.length ? 2 : 0;
      tiles.push({
        key: tileKey(failureClass, domain),
        domain,
        failureClass,
        x: centre,
        y: direction * (offset + SIZE.tile / 2),
      });
      extent[side] = Math.max(extent[side], offset + SIZE.tile);
      left = Math.min(left, centre - widths[index] / 2);
      right = Math.max(right, centre + widths[index] / 2);
    });
  }
  return { tiles, chips, extent, left, right };
}

interface Raw extends Omit<
  Cluster,
  "x" | "y" | "width" | "height" | "scale" | "cx" | "cy"
> {
  box: { left: number; right: number; top: number; bottom: number };
}

function layoutCluster(
  failureClass: string,
  lessons: VaultLesson[],
  observations: BankObservation[],
  domains: string[],
): Raw {
  const ordered = [...lessons].sort((a, b) =>
    (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
  );
  const present = domains.filter((domain) =>
    ordered.some(
      (lesson) =>
        lesson.domain === domain ||
        lesson.reuse.some((reuse) => reuse.domain === domain),
    ),
  );
  const slices = slicesOf(present, domains);

  const lessonOf = new Map(ordered.map((lesson) => [lesson.id, lesson]));
  const owned = new Map<string, BankObservation[]>();
  for (const observation of observations) {
    const sourced = observation.source_document_ids
      .map((id) => lessonOf.get(id)?.domain)
      .find(Boolean);
    const domain =
      observation.tags.find((tag) => present.includes(tag)) ??
      sourced ??
      present[0];
    owned.set(domain, [...(owned.get(domain) ?? []), observation]);
  }

  // Rings grow only as far as the densest slice needs, so small clusters stay small.
  const r1 = Math.ceil(
    Math.max(
      MIN_LESSON_RING,
      ...slices.map((slice) =>
        ringFor(
          ordered.filter((lesson) => lesson.domain === slice.domain).length,
          slice.span,
          LESSON_CHORD,
        ),
      ),
    ),
  );
  const r2 = Math.ceil(
    Math.max(
      r1 + RING_GAP,
      ...slices.map((slice) =>
        ringFor(
          owned.get(slice.domain)?.length ?? 0,
          slice.span,
          OBSERVATION_CHORD,
        ),
      ),
    ),
  );

  const lessonNodes = placeLessons(ordered, slices, r1);
  const placed = new Map(lessonNodes.map((node) => [node.lesson.id, node]));
  const observationNodes = slices.flatMap((slice) =>
    placeObservations(slice, owned.get(slice.domain) ?? [], placed, r2),
  );

  const tests = new Map<string, string[]>();
  const addTest = (domain: string, testId: string) => {
    const known = tests.get(domain) ?? [];
    if (testId && !known.includes(testId))
      tests.set(domain, [...known, testId]);
  };
  for (const lesson of ordered) {
    addTest(lesson.domain, lesson.testId);
    for (const reuse of lesson.reuse)
      for (const test of reuse.tests) addTest(reuse.domain, test.test_id);
  }
  const stations = placeStations(failureClass, slices, tests, r2);

  const tileOf = (domain: string) =>
    stations.tiles.find((tile) => tile.domain === domain);
  const chipOf = (domain: string, testId: string) =>
    stations.chips.find(
      (chip) => chip.domain === domain && chip.testId === testId,
    );
  const links: PlacedLink[] = [];
  const reach: Point[] = [];
  const join = (
    kind: LinkKind,
    from: Point & { key: string },
    to: Point & { key: string },
    drawn: Drawn,
    runs: VaultReuse[] = [],
  ) => {
    links.push({
      key: `${kind}:${from.key}>${to.key}`,
      kind,
      from: from.key,
      to: to.key,
      d: drawn.d,
      runs,
    });
    if (kind === "transfer" || kind === "recall") reach.push(...drawn.points);
  };
  for (const node of lessonNodes) {
    const { lesson } = node;
    const tile = tileOf(lesson.domain);
    if (tile) join("verified-in", node, tile, straight(node, tile));
    const chip = chipOf(lesson.domain, lesson.testId);
    if (chip) join("verified-by", node, chip, straight(node, chip));
    const goals = new Map<
      string,
      { to: PlacedTile | PlacedChip; kind: LinkKind; runs: VaultReuse[] }
    >();
    for (const reuse of lesson.reuse) {
      const aimed = reuse.tests.flatMap((test) => {
        const found = chipOf(reuse.domain, test.test_id);
        return found ? [found] : [];
      });
      const reached = aimed.length ? aimed : [tileOf(reuse.domain)];
      for (const to of reached) {
        if (!to) continue;
        const known = goals.get(to.key);
        if (known) known.runs.push(reuse);
        else
          goals.set(to.key, {
            to,
            kind: aimed.length ? "transfer" : "recall",
            runs: [reuse],
          });
      }
    }
    for (const { to, kind, runs } of goals.values())
      join(
        kind,
        node,
        to,
        sweep(node, to, r2 + 90, node.x >= 0 ? 1 : -1),
        runs,
      );
  }
  for (const node of observationNodes)
    for (const id of node.observation.source_document_ids) {
      const source = placed.get(id);
      if (source) join("source", node, source, straight(node, source));
    }

  const across = Math.max(
    r2 + SIZE.observation,
    ...reach.map((point) => Math.abs(point.x)),
  );
  const box = {
    left: -Math.max(across, -stations.left, LABEL_HALF_WIDTH) - SIZE.margin,
    right: Math.max(across, stations.right, LABEL_HALF_WIDTH) + SIZE.margin,
    top:
      -Math.max(
        stations.extent.top,
        r2 + SIZE.observation,
        ...reach.map((point) => -point.y),
      ) - SIZE.margin,
    bottom:
      Math.max(
        stations.extent.bottom,
        r2 + SIZE.observation,
        ...reach.map((point) => point.y),
      ) + SIZE.margin,
  };
  return {
    key: `cluster:${failureClass}`,
    failureClass,
    r1,
    r2,
    lessons: lessonNodes,
    observations: observationNodes,
    tiles: stations.tiles,
    chips: stations.chips,
    links,
    box,
  };
}

function classOfObservation(
  observation: BankObservation,
  classes: Set<string>,
  lessons: Map<string, VaultLesson>,
): string | null {
  const tagged = observation.tags.find((tag) => classes.has(tag));
  if (tagged) return tagged;
  for (const id of observation.source_document_ids) {
    const lesson = lessons.get(id);
    if (lesson) return lesson.failureClass;
  }
  return null;
}

export function layoutConstellation(data: VaultData, width: number): Layout {
  const available = width > 0 ? width : DEFAULT_WIDTH;
  const domains = domainsOf(data);
  const classes = new Set(data.lessons.map((lesson) => lesson.failureClass));
  const lessonOf = new Map(data.lessons.map((lesson) => [lesson.id, lesson]));
  const grouped = new Map<string, BankObservation[]>();
  for (const observation of data.observations) {
    const owner = classOfObservation(observation, classes, lessonOf);
    if (owner) grouped.set(owner, [...(grouped.get(owner) ?? []), observation]);
  }
  const raws = [...classes].sort(compareClasses).map((failureClass) =>
    layoutCluster(
      failureClass,
      data.lessons.filter((lesson) => lesson.failureClass === failureClass),
      grouped.get(failureClass) ?? [],
      domains,
    ),
  );

  const inner = Math.max(available - 2 * SIZE.margin, 1);
  const items = raws.map((raw) => {
    const w = raw.box.right - raw.box.left;
    const h = raw.box.bottom - raw.box.top;
    return { raw, w, h, scale: Math.min(1, inner / w) };
  });
  const rows: (typeof items)[] = [];
  let used = 0;
  for (const item of items) {
    const need = item.w * item.scale;
    const current = rows[rows.length - 1];
    if (current && used + SIZE.gap + need <= inner) {
      current.push(item);
      used += SIZE.gap + need;
    } else {
      rows.push([item]);
      used = need;
    }
  }
  const clusters: Cluster[] = [];
  let top = SIZE.margin;
  for (const row of rows) {
    const rowWidth =
      row.reduce((sum, item) => sum + item.w * item.scale, 0) +
      SIZE.gap * (row.length - 1);
    const rowHeight = Math.max(...row.map((item) => item.h * item.scale));
    let left = SIZE.margin + (inner - rowWidth) / 2;
    for (const { raw, w, h, scale } of row) {
      const { box, ...rest } = raw;
      clusters.push({
        ...rest,
        x: round(left),
        y: round(top + (rowHeight - h * scale) / 2),
        width: round(w * scale),
        height: round(h * scale),
        scale,
        cx: -box.left,
        cy: -box.top,
      });
      left += w * scale + SIZE.gap;
    }
    top += rowHeight + SIZE.gap;
  }
  return {
    width: available,
    height: clusters.length ? top - SIZE.gap + SIZE.margin : 0,
    clusters,
  };
}

// Every node one link away, for the highlight that follows the pointer or the keyboard.
export function neighbours(layout: Layout, key: string): Set<string> {
  const found = new Set<string>([key]);
  for (const cluster of layout.clusters)
    for (const link of cluster.links) {
      if (link.from === key) found.add(link.to);
      if (link.to === key) found.add(link.from);
    }
  return found;
}
