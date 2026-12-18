import { afterEach, describe, expect, it, vi } from "vitest";
import { viewTransition } from "./transition";

const install = (value: unknown) =>
  Object.defineProperty(document, "startViewTransition", {
    configurable: true,
    writable: true,
    value,
  });

afterEach(() => {
  Reflect.deleteProperty(document, "startViewTransition");
});

describe("viewTransition", () => {
  it("swaps at once when motion is not wanted or the browser has no View Transitions", () => {
    const update = vi.fn();
    viewTransition(update, false);
    expect(update).toHaveBeenCalledTimes(1);
    const start = vi.fn();
    install(start);
    viewTransition(update, false);
    expect(start).not.toHaveBeenCalled();
    Reflect.deleteProperty(document, "startViewTransition");
    viewTransition(update, true);
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("changes the screen inside the transition, and treats a skipped one as no error", async () => {
    const skipped = () =>
      Promise.reject(new DOMException("skipped", "AbortError"));
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", record);
    install(
      vi.fn((callback: () => void) => {
        callback();
        return {
          ready: skipped(),
          finished: skipped(),
          updateCallbackDone: Promise.resolve(),
        };
      }),
    );
    const update = vi.fn();
    viewTransition(update, true);
    expect(update).toHaveBeenCalledTimes(1);
    // A rejection nobody handles is reported on the next turns of the event loop.
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.off("unhandledRejection", record);
    expect(unhandled).toEqual([]);
  });
});
