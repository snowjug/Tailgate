import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { baselineRecord } from "../testing/records";
import { decisionFor } from "../lib/scenarios";
import type { RunRecord } from "../types";
import { useRunSession } from "./useRunSession";

const mocks = vi.hoisted(() => ({ createRun: vi.fn(), run: vi.fn() }));
vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  api: mocks,
}));

// An EventSource that does nothing by itself: the test decides when the stream breaks.
class FakeSource {
  static CLOSED = 2;
  static instances: FakeSource[] = [];
  readyState = 1;
  closed = false;
  onmessage: ((message: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSource.instances.push(this);
  }
  close() {
    this.closed = true;
    this.readyState = FakeSource.CLOSED;
  }
}

const running = (): RunRecord => ({
  ...baselineRecord("ecommerce"),
  status: "running",
});
const flush = async (ms = 0) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
    await Promise.resolve();
  });
};
const down = () => new ApiError(503, "The server is restarting.");

describe("following a live run through a restart", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", FakeSource);
    FakeSource.instances = [];
    mocks.createRun.mockResolvedValue(running());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  async function started() {
    const hook = renderHook(() => useRunSession());
    act(() => hook.result.current.startRun(decisionFor("ecommerce", {})));
    await flush();
    expect(FakeSource.instances).toHaveLength(1);
    return hook;
  }

  it("asks again every two seconds, picks the events up where they stopped, and ends on the saved run", async () => {
    const { result } = await started();
    const first = FakeSource.instances[0];
    const event = running().events[3];
    act(() => first.onmessage?.({ data: JSON.stringify(event) } as never));

    mocks.run.mockRejectedValue(down());
    act(() => first.onerror?.());
    await flush();
    expect(first.closed).toBe(true);
    expect(FakeSource.instances).toHaveLength(1);
    await flush(2000);
    expect(FakeSource.instances).toHaveLength(2);
    expect(FakeSource.instances[1].url).toBe(
      `/api/runs/${running().id}/events?after=${event.sequence}`,
    );
    expect(result.current.chapter?.notice).toBeNull();

    // Still down: another try, still no notice. Then the server is back and the run was saved as
    // interrupted, which settles the stream and shows the saved record.
    act(() => FakeSource.instances[1].onerror?.());
    await flush();
    await flush(2000);
    expect(FakeSource.instances).toHaveLength(3);
    mocks.run.mockResolvedValue({ ...running(), status: "interrupted" });
    act(() => FakeSource.instances[2].onerror?.());
    await flush();
    expect(result.current.chapter?.notice).toBeNull();
    expect(result.current.chapter?.liveId).toBeNull();
    expect(result.current.chapter?.record?.status).toBe("interrupted");
    expect(FakeSource.instances[2].closed).toBe(true);
  });

  it("says the connection is lost only after about a minute of trying", async () => {
    const { result } = await started();
    mocks.run.mockRejectedValue(down());
    for (let attempt = 1; attempt < 30; attempt += 1) {
      act(() => FakeSource.instances.at(-1)?.onerror?.());
      await flush();
      expect(result.current.chapter?.notice).toBeNull();
      await flush(2000);
    }
    expect(FakeSource.instances).toHaveLength(30);
    act(() => FakeSource.instances.at(-1)?.onerror?.());
    await flush();
    expect(result.current.chapter?.notice).toMatch(/Lost the connection/);
    expect(result.current.chapter?.liveId).toBeNull();
    await flush(10_000);
    expect(FakeSource.instances).toHaveLength(30);
  });

  it("reconnects a stream the proxy closed while the run is still going", async () => {
    const { result } = await started();
    const first = FakeSource.instances[0];
    mocks.run.mockResolvedValue(running());
    first.readyState = FakeSource.CLOSED;
    act(() => first.onerror?.());
    await flush();
    await flush(2000);
    expect(FakeSource.instances).toHaveLength(2);
    expect(result.current.chapter?.liveId).toBe(running().id);
  });
});
