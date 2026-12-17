import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
