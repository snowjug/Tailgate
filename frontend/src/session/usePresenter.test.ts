import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePresenter } from "./usePresenter";

const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, ...init }));
  });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("presenter mode", () => {
  it("toggles with P and leaves with Escape", () => {
    const { result } = renderHook(() => usePresenter(() => undefined));
    expect(result.current.presenting).toBe(false);
    press("p");
    expect(result.current.presenting).toBe(true);
    press("Escape");
    expect(result.current.presenting).toBe(false);
    press("P");
    press("p");
    expect(result.current.presenting).toBe(false);
  });

  it("ignores P while someone types and when a modifier is held", () => {
    const { result } = renderHook(() => usePresenter(() => undefined));
    const input = document.createElement("input");
    document.body.append(input);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "p", bubbles: true }),
      );
    });
    expect(result.current.presenting).toBe(false);
    press("p", { ctrlKey: true });
    expect(result.current.presenting).toBe(false);
    input.remove();
  });

  it("switches screens with 1 to 5 only while presenting", () => {
    const onScreen = vi.fn();
    renderHook(() => usePresenter(onScreen));
    press("3");
    expect(onScreen).not.toHaveBeenCalled();
    press("p");
    press("3");
    press("6");
    expect(onScreen).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("follows the browser leaving fullscreen on its own", () => {
    const { result } = renderHook(() => usePresenter(() => undefined));
    press("p");
    expect(result.current.presenting).toBe(true);
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.presenting).toBe(false);
  });

  it("turns idle after a few quiet seconds and wakes on movement", () => {
    const { result } = renderHook(() => usePresenter(() => undefined));
    press("p");
    expect(result.current.idle).toBe(false);
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    expect(result.current.idle).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("pointermove"));
    });
    expect(result.current.idle).toBe(false);
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    expect(result.current.idle).toBe(true);
    press("Escape");
    expect(result.current.idle).toBe(false);
  });
});
