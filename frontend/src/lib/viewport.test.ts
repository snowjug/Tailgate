import { describe, expect, it } from "vitest";
import { CANVAS_HEIGHT, FIT, canvasHeight, fitViewport } from "./viewport";

const bounds = { x: -12, y: 0, width: 744, height: 1000 };

describe("fitViewport", () => {
  it("shows the whole graph, centred, at the zoom the tighter side allows", () => {
    const wide = fitViewport(bounds, { width: 670, height: 2000 });
    expect(wide.zoom).toBeCloseTo((670 - 2 * FIT.padding) / 744, 5);
    const tall = fitViewport(bounds, { width: 2000, height: 500 });
    expect(tall.zoom).toBeCloseTo((500 - 2 * FIT.padding) / 1000, 5);
    // The graph's centre lands in the middle of the canvas.
    const centre = (wide.zoom * (bounds.x + bounds.width / 2) + wide.x) | 0;
    expect(Math.abs(centre - 335)).toBeLessThanOrEqual(1);
  });

  it("never magnifies beyond the zoom the text was drawn for", () => {
    expect(fitViewport(bounds, { width: 4000, height: 4000 }).zoom).toBe(
      FIT.maxZoom,
    );
  });

  it("keeps text at 12px or more on the 1280 and 1440 canvases", () => {
    for (const width of [670, 830]) {
      const { zoom } = fitViewport(bounds, { width, height: 4000 });
      expect(zoom * 14).toBeGreaterThanOrEqual(12);
    }
  });
});

describe("canvasHeight", () => {
  it("is as tall as the graph at the zoom the width allows", () => {
    expect(canvasHeight(bounds, 830)).toBe(1000 + 2 * FIT.padding);
    const narrow = canvasHeight(bounds, 670);
    expect(narrow).toBeLessThan(1000);
    expect(narrow).toBeCloseTo(1000 * ((670 - 24) / 744) + 24, -1);
  });

  it("stays within sensible limits for tiny and huge graphs", () => {
    expect(canvasHeight({ x: 0, y: 0, width: 200, height: 100 }, 830)).toBe(
      CANVAS_HEIGHT.min,
    );
    expect(canvasHeight({ x: 0, y: 0, width: 744, height: 99999 }, 830)).toBe(
      CANVAS_HEIGHT.max,
    );
  });
});
