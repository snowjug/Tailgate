import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setView, type ViewMode } from "../copy/view";
import { baselineRecord } from "../testing/records";
import { useRunSession } from "./useRunSession";

const loadRecording = vi.hoisted(() => vi.fn());
vi.mock("../recordings", () => ({ loadRecording, hasRealRecording: true }));

describe("startRecorded", () => {
  it("loads the recording that was asked for and attaches both chapters to it", async () => {
    loadRecording.mockResolvedValue([
      baselineRecord("ecommerce"),
      baselineRecord("ticketing"),
    ]);
    const { result } = renderHook(() => useRunSession());
    act(() => result.current.startRecorded(0, "real"));
    expect(loadRecording).toHaveBeenLastCalledWith("real");
    await waitFor(() =>
      expect(
        result.current.session.chapters.every((chapter) => chapter.record),
      ).toBe(true),
    );
    expect(result.current.session.chapters).toHaveLength(2);
    expect(result.current.session.origin).toBe("recorded");
  });

  it("plays the scripted recording unless told otherwise", async () => {
    loadRecording.mockResolvedValue([baselineRecord("ecommerce")]);
    const { result } = renderHook(() => useRunSession());
    act(() => result.current.startRecorded());
    expect(loadRecording).toHaveBeenLastCalledWith("scripted");
    await waitFor(() => expect(result.current.chapter?.record).toBeTruthy());
  });

  it("says so when the recording cannot be loaded, instead of waiting forever", async () => {
    loadRecording.mockRejectedValue(new Error("chunk failed"));
    const { result } = renderHook(() => useRunSession());
    act(() => result.current.startRecorded(0, "real"));
    await waitFor(() =>
      expect(result.current.chapter?.notice).toMatch(/could not be loaded/),
    );
    expect(result.current.chapter?.starting).toBe(false);
  });
});

describe("the beat of a recording", () => {
  afterEach(() => {
    vi.useRealTimers();
    setView("technical", { remember: false });
  });

  async function shownAfter(view: ViewMode, ms: number) {
    setView(view, { remember: false });
    loadRecording.mockResolvedValue([baselineRecord("ecommerce")]);
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useRunSession());
    act(() => result.current.startRecorded());
    // One act for each tick, so that the effects that schedule the next reveal run in between.
    for (let elapsed = 0; elapsed <= ms; elapsed += 100) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
    }
    const shown = result.current.chapter?.revealed ?? 0;
    unmount();
    vi.useRealTimers();
    return shown;
  }

  it("keeps the Technical beat, and in Plain waits for each line of the story to be read", async () => {
    const technical = await shownAfter("technical", 6000);
    const plain = await shownAfter("plain", 6000);
    expect(plain).toBeGreaterThan(0);
    expect(technical).toBeGreaterThan(plain + 2);
  });
});
