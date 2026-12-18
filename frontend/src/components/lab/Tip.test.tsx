import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tip } from "./Tip";

afterEach(() => vi.restoreAllMocks());

// jsdom lays nothing out, so the trigger's place and the bubble's height are given.
function hover(top: number, bubbleHeight: number) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    x: 100,
    y: top,
    top,
    bottom: top + 20,
    left: 100,
    right: 200,
    width: 100,
    height: 20,
    toJSON: () => ({}),
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(
    bubbleHeight,
  );
  render(
    <Tip text="A long explanation">
      <button type="button">Trigger</button>
    </Tip>,
  );
  fireEvent.mouseEnter(screen.getByRole("button").parentElement!);
  return document.querySelector(".tip");
}

describe("the tooltip bubble", () => {
  it("sits above its trigger when it fits there", () => {
    expect(hover(300, 120)).toHaveAttribute("data-below", "false");
  });

  it("goes below its trigger when a long bubble does not fit above it and there is room below", () => {
    const bubble = hover(130, 235);
    expect(bubble).toHaveAttribute("data-below", "true");
    expect(bubble).toHaveStyle({ top: "158px" });
  });

  it("stays on the side with more room when it fits on neither", () => {
    expect(hover(400, 700)).toHaveAttribute("data-below", "false");
  });

  it("goes below a trigger near the top of the page, as before, whatever its height", () => {
    expect(hover(40, 60)).toHaveAttribute("data-below", "true");
  });
});
