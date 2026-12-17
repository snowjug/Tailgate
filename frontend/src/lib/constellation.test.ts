import { describe, expect, it } from "vitest";
import { recordedStory } from "../replay";
import { bankLesson, observation, reuseRun, snapshot } from "../testing/memory";
import type { BankLesson, BankObservation, ReuseRun } from "../types";
import { fromRecording, fromSnapshot } from "./bank";
import {
  chipWidth,
  layoutConstellation,
  neighbours,
  SIZE,
  type Cluster,
  type Layout,
} from "./constellation";
import { deriveRun } from "./runView";

const story = recordedStory().map((record) =>
  deriveRun(record, record.events.length),
);
const recorded = fromRecording(story);

function many(
  domain: string,
  count: number,
  testId: string,
  failureClass = "async-payment-after-reservation-expiry",
): BankLesson[] {
  return Array.from({ length: count }, (_, index) =>
    bankLesson({
      document_id: `${domain}-${failureClass}-${index}`,
      domain,
      failure_class: failureClass,
      test_id: testId,
      created_at: `2026-12-17T05:${String(10 + index).padStart(2, "0")}:00+00:00`,
    }),
  );
}

function dense() {
  const ecommerce = many("ecommerce", 8, "EC-RESERVATION-EXPIRY");
  const ticketing = many("ticketing", 6, "TK-PAY-AFTER-EXPIRY");
  const lessons = [...ecommerce, ...ticketing];
  const observations: BankObservation[] = lessons.flatMap((lesson, index) => [
    observation({
      id: `obs-${index}-a`,
      tags: [lesson.domain, lesson.failure_class, "verified"],
      source_document_ids: [lesson.document_id],
    }),
    observation({
      id: `obs-${index}-b`,
      tags: [lesson.domain, lesson.failure_class, "verified"],
      source_document_ids: [
        lesson.document_id,
        lessons[(index + 1) % lessons.length].document_id,
      ],
    }),
  ]);
  const reused: ReuseRun[] = [
    reuseRun({
      tests: [
        { test_id: "TK-PAY-AFTER-EXPIRY", round: 1, failed: true, fixed: true },
      ],
    }),
  ];
  return fromSnapshot(
    snapshot({
      lessons,
      observations,
      reuse: {
        runs_examined: 1,
        by_document: {
          [ecommerce[0].document_id]: reused,
          [ecommerce[1].document_id]: reused,
        },
      },
    }),
  );
}

const nodesOf = (cluster: Cluster) => [
  ...cluster.lessons.map((n) => ({ ...n, r: SIZE.lesson })),
  ...cluster.observations.map((n) => ({ ...n, r: SIZE.observation })),
];

function overlap(a: Cluster, b: Cluster): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

describe("constellation layout of the recorded demo", () => {
  const layout = layoutConstellation(recorded, 960);

  it("makes one cluster per failure class, in catalog order, with its lesson", () => {
    expect(layout.clusters.map((c) => c.failureClass)).toEqual([
      "capacity-overload",
      "async-payment-after-reservation-expiry",
      "duplicate-event",
    ]);
    expect(layout.clusters.every((c) => c.lessons.length === 1)).toBe(true);
  });

  it("links each lesson to where it was verified and draws recalls only for real reuse", () => {
    const kinds = layout.clusters.flatMap((c) => c.links.map((l) => l.kind));
    const count = (kind: string) => kinds.filter((k) => k === kind).length;
    expect(count("verified-in")).toBe(3);
    expect(count("verified-by")).toBe(3);
    expect(count("transfer")).toBe(2);
    expect(count("recall")).toBe(1);
    const reuse = layout.clusters
      .flatMap((c) => c.links)
      .filter((l) => l.runs.length);
    expect(reuse).toHaveLength(3);
    expect(
      reuse.every((l) => l.runs.every((run) => run.domain === "ticketing")),
    ).toBe(true);
  });

  it("keeps each domain on its own side of every cluster", () => {
    for (const cluster of layout.clusters) {
      for (const tile of cluster.tiles)
        expect(tile.y * (tile.domain === "ecommerce" ? 1 : -1)).toBeLessThan(0);
      for (const lesson of cluster.lessons) expect(lesson.y).toBeLessThan(0);
    }
    const [capacity] = layout.clusters;
    expect(capacity.tiles.map((t) => t.domain)).toEqual([
      "ecommerce",
      "ticketing",
    ]);
    expect(capacity.chips.map((c) => c.testId)).toEqual(["EC-LOAD-TIMEOUT"]);
  });

  it("is the same picture every time", () => {
    expect(JSON.stringify(layoutConstellation(recorded, 960))).toBe(
      JSON.stringify(layout),
    );
  });
});

describe("constellation geometry on a crowded bank", () => {
  const data = dense();
  const layout = layoutConstellation(data, 1168);

  it("never lets two nodes of a cluster touch", () => {
    for (const cluster of layout.clusters) {
      const nodes = nodesOf(cluster);
      for (const [i, a] of nodes.entries())
        for (const b of nodes.slice(i + 1))
          expect(
            Math.hypot(a.x - b.x, a.y - b.y),
            `${a.key} ${b.key}`,
          ).toBeGreaterThanOrEqual(a.r + b.r);
    }
  });

  it("grows the rings with the crowd, and keeps every node inside its cluster", () => {
    const [cluster] = layout.clusters;
    expect(cluster.r1).toBeGreaterThan(76);
    expect(cluster.r2).toBeGreaterThan(cluster.r1);
    const wide = cluster.width / cluster.scale;
    const tall = cluster.height / cluster.scale;
    const nodes = [...nodesOf(cluster), ...cluster.tiles, ...cluster.chips];
    for (const node of nodes) {
      expect(node.x + cluster.cx).toBeGreaterThan(0);
      expect(node.x + cluster.cx).toBeLessThan(wide);
      expect(node.y + cluster.cy).toBeGreaterThan(0);
      expect(node.y + cluster.cy).toBeLessThan(tall);
    }
  });

  it("places every lesson and observation of the bank exactly once, with unique keys", () => {
    const keys = layout.clusters.flatMap((c) => [
      ...c.lessons.map((n) => n.key),
      ...c.observations.map((n) => n.key),
      ...c.tiles.map((n) => n.key),
      ...c.chips.map((n) => n.key),
      ...c.links.map((l) => l.key),
    ]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(layout.clusters.flatMap((c) => c.lessons)).toHaveLength(14);
    expect(layout.clusters.flatMap((c) => c.observations)).toHaveLength(28);
  });

  it("stacks no two chips of a station on top of each other", () => {
    for (const cluster of layout.clusters)
      for (const [i, a] of cluster.chips.entries())
        for (const b of cluster.chips.slice(i + 1))
          if (a.x === b.x)
            expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(SIZE.chipHeight);
  });

  it("links observations to their sources and nothing to an unknown node", () => {
    const [cluster] = layout.clusters;
    const keys = new Set([
      ...cluster.lessons.map((n) => n.key),
      ...cluster.observations.map((n) => n.key),
      ...cluster.tiles.map((n) => n.key),
      ...cluster.chips.map((n) => n.key),
    ]);
    for (const link of cluster.links) {
      expect(keys.has(link.from)).toBe(true);
      expect(keys.has(link.to)).toBe(true);
    }
    const first = cluster.lessons[0];
    const around = neighbours(layout, first.key);
    expect(
      around.has(`tile:${cluster.failureClass}:${first.lesson.domain}`),
    ).toBe(true);
    expect(
      around.has(`test:${cluster.failureClass}:${first.lesson.testId}`),
    ).toBe(true);
    expect([...around].some((key) => key.startsWith("obs:"))).toBe(true);
  });
});

describe("reuse is the only thing that draws a recall", () => {
  it("draws none for a bank no run has reused", () => {
    const quiet = layoutConstellation(
      fromSnapshot(snapshot({ lessons: many("ecommerce", 3, "EC-X") })),
      960,
    );
    const kinds = new Set(
      quiet.clusters.flatMap((c) => c.links.map((l) => l.kind)),
    );
    expect(kinds.has("transfer") || kinds.has("recall")).toBe(false);
  });

  it("merges the runs that reached the same test into one link", () => {
    const lesson = bankLesson();
    const test = {
      test_id: "TK-PAY-AFTER-EXPIRY",
      round: 1,
      failed: true,
      fixed: true,
    };
    const data = fromSnapshot(
      snapshot({
        lessons: [lesson],
        reuse: {
          runs_examined: 2,
          by_document: {
            [lesson.document_id]: [
              reuseRun({ run_id: "one", tests: [test] }),
              reuseRun({ run_id: "two", tests: [test] }),
              reuseRun({ run_id: "three", tests: [] }),
            ],
          },
        },
      }),
    );
    const links = layoutConstellation(data, 960).clusters[0].links;
    const transfer = links.filter((l) => l.kind === "transfer");
    expect(transfer).toHaveLength(1);
    expect(transfer[0].runs.map((r) => r.runId)).toEqual(["one", "two"]);
    expect(links.filter((l) => l.kind === "recall")).toHaveLength(1);
  });
});

describe("packing into the space there is", () => {
  const data = dense();
  const bank = fromSnapshot(
    snapshot({
      lessons: [
        ...many("ecommerce", 2, "EC-RESERVATION-EXPIRY"),
        ...many("ticketing", 2, "TK-PAY-AFTER-EXPIRY"),
        ...many("ecommerce", 1, "EC-LOAD-TIMEOUT", "capacity-overload"),
        ...many("ticketing", 1, "TK-DUP-ALLOCATION", "concurrent-allocation"),
        ...many("ecommerce", 1, "EC-DUPLICATE-CALLBACK", "duplicate-event"),
        ...many("ticketing", 1, "TK-PAID-NO-SEAT", "payment-without-resource"),
      ],
    }),
  );

  function fits(layout: Layout) {
    for (const cluster of layout.clusters) {
      expect(cluster.x).toBeGreaterThanOrEqual(0);
      expect(cluster.x + cluster.width).toBeLessThanOrEqual(layout.width);
      expect(cluster.y + cluster.height).toBeLessThanOrEqual(layout.height);
    }
    for (const [i, a] of layout.clusters.entries())
      for (const b of layout.clusters.slice(i + 1))
        expect(overlap(a, b)).toBe(false);
  }

  it.each([1168, 772, 358, 328])(
    "fits a %i px wide scene without overlap",
    (width) => {
      for (const source of [bank, data, recorded])
        fits(layoutConstellation(source, width));
    },
  );

  it("uses more rows as the scene narrows, and scales a cluster that cannot fit", () => {
    const wide = layoutConstellation(bank, 1168);
    const narrow = layoutConstellation(bank, 358);
    expect(new Set(wide.clusters.map((c) => c.y)).size).toBeLessThan(
      new Set(narrow.clusters.map((c) => c.y)).size,
    );
    const crowd = fromSnapshot(
      snapshot({
        lessons: [
          ...many("ecommerce", 1, "EC-RESERVATION-EXPIRY"),
          ...many("ticketing", 1, "TK-PAY-AFTER-EXPIRY"),
          ...many("devops", 1, "DO-PIPELINE-ROLLBACK-DEPLOY"),
        ],
      }),
    );
    const tight = layoutConstellation(crowd, 300);
    expect(tight.clusters[0].scale).toBeLessThan(1);
    fits(tight);
  });

  it("falls back to a default width before the scene has been measured", () => {
    expect(layoutConstellation(recorded, 0).width).toBe(960);
    expect(
      layoutConstellation({ ...recorded, lessons: [] }, 960),
    ).toMatchObject({
      height: 0,
      clusters: [],
    });
  });

  it("measures a chip by its test id", () => {
    expect(chipWidth("EC-LOAD-TIMEOUT")).toBeLessThan(
      chipWidth("EC-RESERVATION-EXPIRY"),
    );
  });
});
