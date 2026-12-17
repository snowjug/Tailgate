import { describe, expect, it } from "vitest";
import { roundedPath } from "./edgePath";

describe("roundedPath", () => {
  it("draws a straight run as a line", () => {
    expect(
      roundedPath([
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ]),
    ).toBe("M0 0 L40 0");
  });

  it("rounds a corner by the radius, never by more than half a segment", () => {
    const path = roundedPath(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 40 },
      ],
      8,
    );
    expect(path).toBe("M0 0 L32 0 Q40 0 40 8 L40 40");
    const tight = roundedPath(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 6 },
      ],
      8,
    );
    expect(tight).toBe("M0 0 L37 0 Q40 0 40 3 L40 6");
  });

  it("draws nothing for fewer than two points", () => {
    expect(roundedPath([{ x: 1, y: 1 }])).toBe("");
  });
});
