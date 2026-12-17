import { describe, expect, it } from "vitest";
import { recordedStory } from "../testing/legacy";
import { layoutViolations } from "../testing/layoutChecks";
import {
  baselineRecord,
  syntheticRecord,
  withConvergence,
} from "../testing/records";
import { crossings } from "./geometry";
import { buildGraph, describeNode, focusNode } from "./graph";
import { layoutGraph, SPACE } from "./layout";
import { deriveRun } from "./runView";

const [ecommerce, ticketing] = recordedStory();
const build = (record: typeof ecommerce, count: number) =>
  buildGraph(deriveRun(record, count));

const byId = (graph: ReturnType<typeof buildGraph>, id: string) =>
  graph.nodes.find((node) => node.id === id);

describe("buildGraph", () => {
  it("is empty until the run has started", () => {
    expect(buildGraph(null)).toEqual({ nodes: [], edges: [], latest: null });
    expect(build(ecommerce, 0).nodes).toEqual([]);
  });

  it("shows a test as executing, then failed, then fixed after the re-run", () => {
    const executing = build(ticketing, 4);
    expect(byId(executing, "test-1-TK-PAY-AFTER-EXPIRY")?.state).toBe(
      "running",
    );
    expect(executing.latest).toBe("test-1-TK-PAY-AFTER-EXPIRY");

    const failed = build(ticketing, 6);
    const test = byId(failed, "test-1-TK-PAY-AFTER-EXPIRY");
    expect(test?.state).toBe("failed");
    expect(test?.subtitle).toBe("2 customers hold the same seat (limit 1)");
    expect(byId(failed, "plan-2")).toBeUndefined();

    const revised = build(ticketing, 9);
    expect(byId(revised, "plan-2")).toMatchObject({
      state: "verifying",
      subtitle:
        "+ atomic seat updates, + payment reconciliation, + reservation validation, + state transition rules",
    });
    expect(revised.latest).toBe("plan-2");
    const fixed = build(ticketing, 10);
    expect(byId(fixed, "test-1-TK-PAY-AFTER-EXPIRY")).toMatchObject({
      state: "fixed",
      subtitle: "by plan v2",
    });
    expect(byId(fixed, "plan-2")?.state).toBe("verified");
    expect(byId(fixed, "plan-1")?.state).toBe("superseded");
  });

  it("marks only tests of a recalled failure class as reusing a lesson", () => {
    const graph = build(ticketing, ticketing.events.length);
    expect(byId(graph, "memory")).toMatchObject({
      state: "recalled",
      subtitle: "3 verified · from E-commerce",
    });
    const reused = graph.nodes
      .filter((node) => node.reused)
      .map((node) => node.id)
      .sort();
    expect(reused).toEqual([
      "test-1-TK-PAY-AFTER-EXPIRY",
      "test-2-TK-REPEATED-CALLBACK",
    ]);
    expect(graph.edges.some((edge) => edge.kind === "memory")).toBe(true);
  });

  it("stores one lesson node per retained verified failure and flags an empty memory", () => {
    const graph = build(ticketing, ticketing.events.length);
    expect(graph.nodes.filter((node) => node.kind === "lesson")).toHaveLength(
      4,
    );
    expect(
      byId(build(ecommerce, ecommerce.events.length), "memory")?.state,
    ).toBe("empty");
  });

  it("gives every edge its own id", () => {
    const graph = build(ticketing, ticketing.events.length);
    const ids = graph.edges.map((edge) => edge.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("focusNode", () => {
  it("follows the latest step while running, then lands on the story payoff", () => {
    const running = deriveRun(ticketing, 5)!;
    expect(focusNode(running, buildGraph(running))?.id).toBe(
      "test-1-TK-PAY-AFTER-EXPIRY",
    );
    const done = deriveRun(ticketing, ticketing.events.length)!;
    expect(focusNode(done, buildGraph(done))?.id).toBe("memory");
    const first = deriveRun(ecommerce, ecommerce.events.length)!;
    expect(focusNode(first, buildGraph(first))?.id).toBe(
      "test-1-EC-LOAD-TIMEOUT",
    );
  });
});

describe("buildGraph at the start of a baseline run", () => {
  it("shows the plan as the decision itself, not as a model draft", () => {
    const record = baselineRecord("ticketing");
    const started = buildGraph(deriveRun(record, 1));
    expect(byId(started, "plan-1")).toMatchObject({
      state: "drafting",
      subtitle: "Decision as submitted",
    });
    const opened = buildGraph(
      deriveRun(
        record,
        record.events.findIndex((item) => item.kind === "strategy") + 1,
      ),
    );
    expect(byId(opened, "plan-1")).toMatchObject({
      state: "open",
      subtitle: "No protections yet",
    });
  });
});

describe("buildGraph when a run converges", () => {
  const record = withConvergence(baselineRecord("ticketing"));
  const graph = buildGraph(deriveRun(record, record.events.length));

  it("adds a result node saying why the run stopped, under the plan it passed against", () => {
    const node = graph.nodes.find((entry) => entry.id === "converged");
    expect(node).toMatchObject({
      kind: "outcome",
      state: "converged",
      title: "Converged",
      subtitle: "Round 3: all 5 catalog tests pass",
    });
    expect(graph.edges.some((edge) => edge.kind === "converge")).toBe(true);
  });

  it("leads the inspector to the result when it is the latest step", () => {
    const at = record.events.findIndex((item) => item.kind === "converged") + 1;
    expect(buildGraph(deriveRun(record, at)).latest).toBe("converged");
    expect(
      buildGraph(deriveRun(baselineRecord("ticketing"), 99)).nodes.some(
        (entry) => entry.kind === "outcome",
      ),
    ).toBe(false);
  });
});

describe("buildGraph placeholders", () => {
  const pending = (graph: ReturnType<typeof buildGraph>) =>
    graph.nodes.filter((node) => node.kind === "pending");

  it("shows the rounds the plan still allows as placeholders, never as results", () => {
    const planned = build(ticketing, 3);
    expect(pending(planned).map((node) => node.title)).toEqual([
      "Round 1",
      "Round 2",
      "Round 3",
    ]);
    expect(describeNode(pending(planned)[1])).toBe("Round 2: not run yet.");
    for (const node of pending(planned)) {
      expect(node.state).toBe("pending");
      expect(node.clause).toBeNull();
    }
    // Round 1 will attack plan v1; no later round is promised a plan before its turn comes.
    expect(pending(planned).map((node) => node.ref.version)).toEqual([
      1,
      undefined,
      undefined,
    ]);
    // Once round 1 is attacking, the next round has no plan to sit under yet.
    const attacking = build(ticketing, 4);
    expect(pending(attacking).map((node) => node.title)).toEqual([
      "Round 2",
      "Round 3",
    ]);
    expect(
      pending(attacking).every((node) => node.ref.version === undefined),
    ).toBe(true);
  });

  it("places the next round under the revised plan once the revision has arrived", () => {
    const revised = build(ticketing, 9);
    const [next, later] = pending(revised);
    expect(revised.nodes.some((node) => node.id === "plan-2")).toBe(true);
    expect(next).toMatchObject({ title: "Round 2", ref: { version: 2 } });
    expect(later.ref.version).toBeUndefined();
    expect(revised.edges.find((edge) => edge.target === next.id)?.source).toBe(
      "plan-2",
    );
  });

  it("removes every placeholder when the run completes, converges or stops", () => {
    expect(pending(build(ticketing, ticketing.events.length))).toEqual([]);
    const converged = withConvergence(baselineRecord("ticketing"));
    const at = converged.events.findIndex((e) => e.kind === "converged") + 1;
    expect(pending(buildGraph(deriveRun(converged, at)))).toEqual([]);
    for (const status of ["interrupted", "failed"] as const) {
      const stopped = {
        ...ticketing,
        status,
        events: ticketing.events.slice(0, 9),
      };
      const view = deriveRun(stopped, 9);
      expect(view?.phase).toBe(status);
      expect(pending(buildGraph(view))).toEqual([]);
    }
  });

  it("never invents a round beyond the run's own limit", () => {
    const record = {
      ...ticketing,
      request: { ...ticketing.request, max_rounds: 2 },
    };
    expect(
      pending(buildGraph(deriveRun(record, 4))).map((n) => n.title),
    ).toEqual(["Round 2"]);
  });
});

describe("buildGraph edges", () => {
  it("draws a reuse link only to the tests that reproduce a recalled failure class", () => {
    const graph = build(ticketing, ticketing.events.length);
    const reuse = graph.edges.filter((edge) => edge.kind === "reuse");
    expect(reuse.map((edge) => edge.target).sort()).toEqual([
      "test-1-TK-PAY-AFTER-EXPIRY",
      "test-2-TK-REPEATED-CALLBACK",
    ]);
    expect(new Set(reuse.map((edge) => edge.source))).toEqual(
      new Set(["memory"]),
    );
  });

  it("links every stored lesson to the failure that produced it", () => {
    const graph = build(ticketing, ticketing.events.length);
    const stores = graph.edges.filter((edge) => edge.kind === "store");
    expect(stores).toHaveLength(4);
    for (const edge of stores) {
      const lesson = graph.nodes.find((node) => node.id === edge.target);
      const test = graph.nodes.find((node) => node.id === edge.source);
      expect(test?.ref.testId).toBe(lesson?.ref.testId);
      expect(test?.clause).not.toBeNull();
    }
  });

  it("carries the first violated clause of every failed test", () => {
    const graph = build(ticketing, 6);
    expect(byId(graph, "test-1-TK-PAY-AFTER-EXPIRY")?.clause).toBe(
      "2 customers hold the same seat (limit 1)",
    );
    expect(
      byId(
        build(ticketing, ticketing.events.length),
        "test-3-TK-CANCEL-BOOK-RACE",
      )?.clause,
    ).toBeNull();
  });
});

describe("layoutGraph", () => {
  const steps = (record: typeof ticketing) =>
    Array.from({ length: record.events.length + 1 }, (_, count) => count);

  it("keeps every rule at every step of both recorded runs", () => {
    for (const record of [ecommerce, ticketing])
      for (const count of steps(record)) {
        const layout = layoutGraph(build(record, count));
        expect(
          layoutViolations(layout),
          `${record.request.domain} at ${count}`,
        ).toEqual([]);
      }
  });

  it("keeps every rule when the run converges, stops early or is only a baseline", () => {
    const records = [
      withConvergence(baselineRecord("ticketing")),
      baselineRecord("ecommerce"),
      { ...ticketing, status: "interrupted" as const },
    ];
    for (const record of records)
      for (const count of steps(record))
        expect(layoutViolations(layoutGraph(build(record, count)))).toEqual([]);
  });

  it("is deterministic: the same run always gives the same drawing", () => {
    const graph = build(ticketing, ticketing.events.length);
    expect(layoutGraph(graph)).toEqual(layoutGraph(graph));
    expect(layoutGraph(graph)).toEqual(
      layoutGraph(build(ticketing, ticketing.events.length)),
    );
  });

  it("lays the recorded demo out in round columns with the plan above its tests", () => {
    const graph = build(ticketing, ticketing.events.length);
    const layout = layoutGraph(graph);
    const at = (id: string) => layout.nodes.find((node) => node.id === id)!;
    const columns = ["plan-1", "plan-2", "plan-3"].map((id) => at(id).x);
    expect(columns).toEqual([0, 268, 536]);
    for (const node of graph.nodes.filter((entry) => entry.kind === "test")) {
      const plan = at(`plan-${node.ref.version}`);
      expect(at(node.id).x).toBe(plan.x);
      expect(at(node.id).y).toBeGreaterThanOrEqual(
        plan.y + plan.height + SPACE.gap,
      );
    }
    // The memory node sits above the first plan; the stored lessons form a lane below the tests.
    expect(
      at("memory").y + at("memory").height + SPACE.gap,
    ).toBeLessThanOrEqual(at("plan-1").y);
    const lowest = Math.max(
      ...graph.nodes
        .filter((n) => n.kind === "test")
        .map((n) => at(n.id).y + at(n.id).height),
    );
    for (const node of graph.nodes.filter((entry) => entry.kind === "lesson"))
      expect(at(node.id).y).toBeGreaterThanOrEqual(lowest + SPACE.gap);
    expect(layout.lanes).toHaveLength(1);
  });

  it("routes the recorded demo with only the two crossings the layout cannot avoid", () => {
    const layout = layoutGraph(build(ticketing, ticketing.events.length));
    let count = 0;
    layout.edges.forEach((edge, index) => {
      for (const other of layout.edges.slice(index + 1))
        if (edge.bundle !== other.bundle)
          count += crossings(edge.points, other.points);
    });
    // A revised round's lower test and the upper test that stores a lesson share one gutter.
    expect(count).toBeLessThanOrEqual(2);
  });

  it("stays sound on far larger and wordier runs", () => {
    const cases = [
      { rounds: 6, testsPerRound: 3 },
      { rounds: 4, testsPerRound: 2, longWords: 18 },
      { rounds: 5, testsPerRound: 4, longWords: 40, memory: false },
      { rounds: 3, testsPerRound: 1, longWords: 8, finishesClean: false },
    ];
    for (const options of cases) {
      const record = syntheticRecord(options);
      const view = deriveRun(record, record.events.length);
      const layout = layoutGraph(buildGraph(view));
      expect(layoutViolations(layout), JSON.stringify(options)).toEqual([]);
      expect(layout.nodes.length).toBeGreaterThan(8);
    }
  });

  it("reserves the room that long text needs and never prints a clause longer than three lines", () => {
    const short = syntheticRecord({ rounds: 2, testsPerRound: 1 });
    const long = syntheticRecord({
      rounds: 2,
      testsPerRound: 1,
      longWords: 60,
    });
    const height = (record: typeof short, id: string) =>
      layoutGraph(
        buildGraph(deriveRun(record, record.events.length)),
      ).nodes.find((node) => node.id === id)!.height;
    expect(height(long, "plan-2")).toBeGreaterThan(
      height(short, "plan-2") + 100,
    );
    const tall = height(
      long,
      "test-1-TK-SYNTH-A-VERY-LONG-TEST-IDENTIFIER-1-0",
    );
    expect(tall).toBeGreaterThan(height(short, "test-1-TK-SYNTH-1-0"));
    expect(tall).toBeLessThan(height(short, "test-1-TK-SYNTH-1-0") + 160);
  });

  it("can fail: the checker reports a node dragged onto its neighbour", () => {
    const layout = layoutGraph(build(ticketing, ticketing.events.length));
    expect(layoutViolations(layout)).toEqual([]);
    const moved = {
      ...layout,
      nodes: layout.nodes.map((node) =>
        node.id === "plan-2"
          ? { ...node, x: layout.nodes[0].x, y: layout.nodes[0].y }
          : node,
      ),
    };
    const problems = layoutViolations(moved);
    expect(problems.some((problem) => /overlap|apart/.test(problem))).toBe(
      true,
    );
    expect(problems.some((problem) => /passes through/.test(problem))).toBe(
      true,
    );
  });
});
