import { describe, expect, it } from "vitest";
import { formatTimeOfDay, formatWait } from "./format";

describe("formatWait", () => {
  it("reads seconds, minutes and hours the way a person says them", () => {
    expect(formatWait(0.2)).toBe("1 s");
    expect(formatWait(40)).toBe("40 s");
    expect(formatWait(89)).toBe("89 s");
    expect(formatWait(600)).toBe("10 min");
    expect(formatWait(7140)).toBe("119 min");
    expect(formatWait(7199)).toBe("2 h");
    expect(formatWait(7500)).toBe("2 h 5 min");
    expect(formatWait(10800)).toBe("3 h");
  });
});

describe("formatTimeOfDay", () => {
  it("is the clock time in the viewer's zone, without seconds", () => {
    expect(formatTimeOfDay("2026-12-16T18:00:45.000Z", "UTC")).toBe("18:00");
    expect(formatTimeOfDay("2026-12-16T18:00:45.000Z", "Asia/Kolkata")).toBe(
      "23:30",
    );
  });

  it("is empty for a missing or invalid time instead of showing a made-up one", () => {
    expect(formatTimeOfDay(null)).toBe("");
    expect(formatTimeOfDay("not a time")).toBe("");
  });
});
