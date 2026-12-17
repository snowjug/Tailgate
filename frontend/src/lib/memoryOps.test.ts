import { describe, expect, it } from "vitest";
import { recordedRun } from "../testing/legacy";
import { withMemoryOps } from "../testing/memory";
import type { RunEvent } from "../types";
import { buildGraph } from "./graph";
import {
  barHeight,
  linkOf,
  opRowOf,
  opsOf,
  opsState,
  resolveStep,
  summarize,
} from "./memoryOps";
import { deriveRun } from "./runView";

const ticketing = withMemoryOps(recordedRun("ticketing"));
const everything = ticketing.events.length;

function operation(over: Record<string, unknown> = {}): RunEvent {
  return {
    sequence: 3,
    kind: "memory_op",
    timestamp: "2026-12-17T05:35:00+00:00",
    data: {
      op: "recall",
      source: "hindsight",
      bank: "tg-test-ui",
      tags: ["verified"],
      document_ids: ["a", "b"],
      results: 4,
      latency_ms: 447,
      ok: true,
      error: null,
      detail: "tags_match=any_strict",
      query: "A ticket platform",
      at: "2026-12-17T05:34:53+00:00",
      link: { step: "recalled" },
      ...over,
    },
  };
}

describe("operations of a run", () => {
  it("reads every recorded call in the order it was made, and nothing else", () => {
    const rows = opsOf(ticketing.events);
    expect(rows.map((row) => row.op)).toEqual([
      "create_bank",
      "recall",
      "reflect",
      "retain",
      "retain",
      "retain",
      "retain",
    ]);
    const recall = rows[1];
    expect(recall.documentIds).toHaveLength(3);
    expect(recall.results).toBe(3);
    expect(recall.link).toEqual({ step: "recalled" });
    expect(rows[3].link).toMatchObject({
      step: "retained",
      testId: "TK-PAY-AFTER-EXPIRY",
    });
    expect(opsOf(recordedRun("ticketing").events)).toEqual([]);
  });

  it("keeps the measured values, the time the call finished and the error type only", () => {
    const row = opRowOf(
      operation({ ok: false, error: "ClientResponseError (HTTP 404)" }),
    )!;
    expect(row).toMatchObject({
      op: "recall",
      source: "hindsight",
      latencyMs: 447,
      ok: false,
      error: "ClientResponseError (HTTP 404)",
      at: "2026-12-17T05:34:53+00:00",
      query: "A ticket platform",
    });
  });

  it("ignores events that are not complete, known memory calls", () => {
    expect(opRowOf({ ...operation(), kind: "recalled" })).toBeNull();
    expect(opRowOf(operation({ op: "delete_bank" }))).toBeNull();
    expect(opRowOf(operation({ source: "imagined" }))).toBeNull();
    expect(opRowOf(operation({ latency_ms: "fast" }))).toBeNull();
    expect(linkOf({ step: "retained" })).toBeNull();
    expect(linkOf("recalled")).toBeNull();
  });

  it("adds up only the calls that really went to Hindsight", () => {
    const real = opRowOf(operation())!;
    const failed = opRowOf(
      operation({ op: "retain", latency_ms: 1000, ok: false }),
    )!;
    const fixture = opRowOf(operation({ source: "scripted", latency_ms: 0 }))!;
    const summary = summarize([real, failed, fixture]);
    expect(summary).toMatchObject({
      total: 3,
      hindsight: 2,
      scripted: 1,
      failed: 1,
      totalLatencyMs: 1447,
      slowestMs: 1000,
    });
    expect(summary.byOp).toEqual([
      { op: "recall", count: 2, latencyMs: 447 },
      { op: "retain", count: 1, latencyMs: 1000 },
    ]);
    expect(summarize([]).byOp).toEqual([]);
  });

  it("draws bars in proportion to the measured latency", () => {
    expect(barHeight(5000, 5000, 64)).toBe(64);
    expect(barHeight(2500, 5000, 64)).toBe(32);
    expect(barHeight(1, 5000, 64)).toBe(2);
    expect(barHeight(0, 5000, 64)).toBe(0);
    expect(barHeight(100, 0, 64)).toBe(0);
  });
});

describe("what the strip owes the viewer", () => {
  const finished = deriveRun(ticketing, everything)!;
  const rows = opsOf(ticketing.events);

  it("tells apart no run, Memory OFF, waiting, old records and real rows", () => {
    expect(opsState(null, [])).toBe("no-run");
    const off = deriveRun(recordedRun("ticketing"), everything)!;
    expect(
      opsState({ ...off, request: { ...off.request, memory: false } }, []),
    ).toBe("memory-off");
    expect(opsState(deriveRun(recordedRun("ticketing"), everything)!, [])).toBe(
      "legacy",
    );
    expect(opsState(deriveRun(recordedRun("ticketing"), 2)!, [])).toBe(
      "waiting",
    );
    expect(opsState(finished, rows)).toBe("ready");
  });
});

describe("the step a call fed", () => {
  const view = deriveRun(ticketing, everything)!;
  const graph = buildGraph(view);
  const exists = (id: string | null) =>
    graph.nodes.some((node) => node.id === id);

  it("opens the Arena node the Arena really draws", () => {
    const recalled = resolveStep({ step: "recalled" }, view)!;
    expect(recalled).toMatchObject({ screen: "arena", nodeId: "memory" });
    expect(exists(recalled.nodeId)).toBe(true);
    const test = resolveStep(
      { step: "retained", testId: "TK-DUP-ALLOCATION", experienceId: null },
      view,
    )!;
    expect(test.nodeId).toBe("test-1-TK-DUP-ALLOCATION");
    expect(exists(test.nodeId)).toBe(true);
    const stored = view.retained[0];
    const lesson = resolveStep(
      {
        step: "retained",
        testId: "NOT-RUN",
        experienceId: stored.experienceId,
      },
      view,
    )!;
    expect(lesson.nodeId).toBe(`lesson-${stored.experienceId}`);
    expect(exists(lesson.nodeId)).toBe(true);
  });

  it("offers no link before its step is on screen, or for bank setup", () => {
    const early = deriveRun(ticketing, 2)!;
    expect(resolveStep({ step: "recalled" }, early)).toBeNull();
    expect(
      resolveStep(
        { step: "retained", testId: "TK-DUP-ALLOCATION", experienceId: null },
        early,
      ),
    ).toBeNull();
    expect(resolveStep({ step: "setup" }, view)).toBeNull();
    expect(resolveStep(null, view)).toBeNull();
    expect(resolveStep({ step: "recalled" }, null)).toBeNull();
  });
});
