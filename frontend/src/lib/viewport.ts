import type { Rect } from "./geometry";

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface Size {
  width: number;
  height: number;
}

export const FIT = { padding: 12, minZoom: 0.2, maxZoom: 1 } as const;
export const CANVAS_HEIGHT = { min: 320, max: 1600 } as const;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

// The zoom a graph gets from the width alone; below READABLE_ZOOM its 14px text would be
// drawn smaller than 11px and a list reads better.
export const READABLE_ZOOM = 0.8;

export function widthZoom(bounds: Rect, width: number): number {
  return clamp(
    (width - 2 * FIT.padding) / Math.max(bounds.width, 1),
    FIT.minZoom,
    FIT.maxZoom,
  );
}

// The zoom and offset that show every node, centred, with room for the controls.
export function fitViewport(bounds: Rect, size: Size): Viewport {
  const zoom = clamp(
    Math.min(
      (size.width - 2 * FIT.padding) / bounds.width,
      (size.height - 2 * FIT.padding) / bounds.height,
    ),
    FIT.minZoom,
    FIT.maxZoom,
  );
  return {
    zoom,
    x: (size.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: (size.height - bounds.height * zoom) / 2 - bounds.y * zoom,
  };
}

// A canvas as tall as the graph is at the zoom its width allows, so nothing is left empty.
export function canvasHeight(bounds: Rect, width: number): number {
  return Math.round(
    clamp(
      bounds.height * widthZoom(bounds, width) + 2 * FIT.padding,
      CANVAS_HEIGHT.min,
      CANVAS_HEIGHT.max,
    ),
  );
}
