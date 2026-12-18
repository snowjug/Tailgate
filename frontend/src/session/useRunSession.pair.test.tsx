import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { decisionFor } from "../lib/scenarios";
import { FakeSource } from "../testing/eventSource";
import { baselineRecord } from "../testing/records";
import type { Pair, RunRecord } from "../types";
import { useRunSession } from "./useRunSession";

const mocks = vi.hoisted(() => ({
  createPair: vi.fn(),
  createRun: vi.fn(),
  run: vi.fn(),
}));
vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  api: mocks,
}));

const PAIR_ID = "p".repeat(32);
const OFF_ID = "a".repeat(32);
const ON_ID = "b".repeat(32);
// What the run would be once it has finished, and what the server answers the moment it is created.
const full = (id: string, memory: boolean): RunRecord => ({
  ...baselineRecord("ecommerce"),
  id,
  pair_id: PAIR_ID,
  request: { ...baselineRecord("ecommerce").request, memory },
});
const created = (record: RunRecord): RunRecord => ({
  ...record,
  status: "queued",
  events: [],
  rounds: [],
});
const pair = (): Pair => ({
  pair_id: PAIR_ID,
  off: created(full(OFF_ID, false)),
  on: created(full(ON_ID, true)),
});
const flush = async (ms = 0) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
    await Promise.resolve();
  });
};
const deliver = (source: FakeSource, record: RunRecord, upTo: number) =>
  act(() => {
    for (const event of record.events.slice(0, upTo))
      source.onmessage?.({ data: JSON.stringify(event) } as never);
  });

describe("a pair: the same decision with Memory OFF and ON, started together", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", FakeSource);
    FakeSource.instances = [];
    mocks.createPair.mockResolvedValue(pair());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  async function started() {
    const hook = renderHook(() => useRunSession());
    const decision = decisionFor("ecommerce", { memory: true });
    act(() => hook.result.current.startPair(decision));
    await flush();
    return { ...hook, decision };
  }

  it("asks the server for one pair, not two runs, and shows both halves with their memory state", async () => {
    const { result, decision } = await started();
    expect(mocks.createPair).toHaveBeenCalledExactlyOnceWith(decision);
    expect(mocks.createRun).not.toHaveBeenCalled();
    const { session } = result.current;
    expect(session.pair).toBe(true);
    expect(session.chapters.map((entry) => entry.label)).toEqual([
      "Memory OFF",
      "Memory ON",
    ]);
    expect(session.chapters.map((entry) => entry.record?.id)).toEqual([
      pair().off.id,
      pair().on.id,
    ]);
    expect(session.chapters.map((entry) => entry.decision?.memory)).toEqual([
      false,
      true,
    ]);
    expect(session.active).toBe(1);
  });

  it("follows both runs at once, and one finishing leaves the other's stream alone", async () => {
    const { result } = await started();
    expect(FakeSource.instances.map((source) => source.url)).toEqual([
      `/api/runs/${OFF_ID}/events`,
      `/api/runs/${ON_ID}/events`,
    ]);
    const [off, on] = FakeSource.instances;

    const finished = { ...full(ON_ID, true), status: "completed" as const };
    mocks.run.mockResolvedValue(finished);
    deliver(on, finished, finished.events.length);
    await flush();

    expect(on.closed).toBe(true);
    expect(off.closed).toBe(false);
    expect(FakeSource.instances).toHaveLength(2);
    expect(result.current.session.chapters[1].liveId).toBeNull();
    expect(result.current.session.chapters[0].liveId).toBe(OFF_ID);
  });

  it("shows the run that is not on stage as it arrives, and paces the one that is", async () => {
    const { result } = await started();
    const [off, on] = FakeSource.instances;
    deliver(off, full(OFF_ID, false), 6);
    deliver(on, full(ON_ID, true), 6);
    await flush();
    const [first, second] = result.current.session.chapters;
    expect(first.record?.events).toHaveLength(6);
    expect(first.revealed).toBe(6);
    expect(second.record?.events).toHaveLength(6);
    expect(second.revealed).toBeLessThan(6);
  });

  it("refuses both halves together, starts no stream, and tries the pair again on retry", async () => {
    mocks.createPair.mockRejectedValue(
      new ApiError(
        429,
        "You have started 3 real runs.",
        "real_hourly_limit",
        600,
      ),
    );
    const { result } = await started();
    const [first, second] = result.current.session.chapters;
    expect(first.notice).toBeTruthy();
    expect(second.notice).toBe(first.notice);
    expect(FakeSource.instances).toHaveLength(0);

    mocks.createPair.mockResolvedValue(pair());
    act(() => result.current.retry(0));
    await flush();
    expect(mocks.createPair).toHaveBeenCalledTimes(2);
    expect(mocks.createRun).not.toHaveBeenCalled();
    expect(FakeSource.instances).toHaveLength(2);
  });
});
