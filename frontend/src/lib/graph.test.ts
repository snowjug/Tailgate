import { describe, expect, it } from "vitest";
import { recordedStory } from "../replay";
import { baselineRecord, withConvergence } from "../testing/records";
import { buildGraph, focusNode } from "./graph";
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

  it("keeps nodes on separate positions so nothing overlaps", () => {
    const graph = build(ticketing, ticketing.events.length);
    const positions = graph.nodes.map((node) => `${node.x}:${node.y}`);
    expect(new Set(positions).size).toBe(positions.length);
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
    const positions = graph.nodes.map((entry) => `${entry.x}:${entry.y}`);
    expect(new Set(positions).size).toBe(positions.length);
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
