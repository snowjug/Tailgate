import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusStep } from "./focusStep";

function node(pressed: "true" | "false") {
  const button = document.createElement("button");
  button.id = "node-test-1-TK-X";
  button.setAttribute("aria-pressed", pressed);
  button.scrollIntoView = vi.fn();
  document.body.append(button);
  return button;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) =>
    window.setTimeout(callback, 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) =>
    window.clearTimeout(id),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const step = { screen: "arena" as const, nodeId: "test-1-TK-X", label: "TK-X" };

describe("focusStep", () => {
  it("opens the node in the inspector, focuses it and brings it into view", () => {
    const button = node("false");
    const click = vi.spyOn(button, "click");
    focusStep(step);
    vi.advanceTimersByTime(40);
    expect(click).toHaveBeenCalledOnce();
    expect(button).toHaveFocus();
    expect(button.scrollIntoView).toHaveBeenCalled();
  });

  it("does not close a node that is already open", () => {
    const button = node("true");
    const click = vi.spyOn(button, "click");
    focusStep(step);
    vi.advanceTimersByTime(40);
    expect(click).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
  });

  it("waits for the Arena to draw the node, then gives up quietly", () => {
    focusStep(step, 100);
    vi.advanceTimersByTime(48);
    const late = node("false");
    vi.advanceTimersByTime(48);
    expect(late).toHaveFocus();
    document.body.innerHTML = "";
    const stop = focusStep(step, 100);
    vi.advanceTimersByTime(500);
    stop();
    expect(document.activeElement).toBe(document.body);
  });

  it("has nothing to focus for a step without an Arena node", () => {
    expect(() => focusStep({ ...step, nodeId: null })).not.toThrow();
  });
});
