import { describe, expect, it } from "vitest";
import {
  clampText,
  measureText,
  wrapText,
  type Font,
  type Weight,
} from "./textMetrics";

const sans = (weight: Weight, size: number): Font => ({
  family: "sans",
  weight,
  size,
});
const mono: Font = { family: "mono", weight: 700, size: 14, tracking: -0.02 };

// Widths Chromium reported for these strings with the Inter files the app ships. The browser
// rounds each glyph to whole pixels, so a text box is never narrower than the real text only if
// the estimate is at least as wide, and it should not waste more than a few percent.
const MEASURED: [Weight, number, string, number][] = [
  [500, 14, "atomic seat updates", 137],
  [500, 14, "payment reconciliation", 152],
  [500, 14, "reservation validation", 145],
  [400, 14, "2 customers hold the same seat (limit 1)", 259],
  [400, 14, "The customer paid but received neither a seat nor a refund", 387],
  [400, 14, "90.0% of 10,000 payments timed out (limit 1%)", 311],
  [600, 14, "E-commerce", 88],
  [600, 14, "Ticket booking", 103],
  [700, 15, "Recalled lessons", 122],
  [700, 15, "Lesson stored", 102],
  [700, 14, "Fixed", 37],
  [600, 13, "attacks", 46],
  [600, 13, "revises", 46],
];

describe("measureText", () => {
  it.each(MEASURED)(
    "never undersizes %i %ipx %j and stays within 4 percent",
    (weight, size, text, real) => {
      const width = measureText(text, sans(weight, size));
      expect(width).toBeGreaterThanOrEqual(real);
      expect(width).toBeLessThanOrEqual(real * 1.04);
    },
  );

  it("grows with weight, size and length", () => {
    const text = "payment reconciliation";
    expect(measureText(text, sans(700, 14))).toBeGreaterThan(
      measureText(text, sans(400, 14)),
    );
    expect(measureText(text, sans(400, 16))).toBeGreaterThan(
      measureText(text, sans(400, 14)),
    );
    expect(measureText(`${text} more`, sans(400, 14))).toBeGreaterThan(
      measureText(text, sans(400, 14)),
    );
  });

  it("sizes a monospace id by its character count and assumes an em for unknown glyphs", () => {
    expect(measureText("TK-PAY-AFTER-EXPIRY", mono)).toBeCloseTo(
      19 * (0.61 - 0.02) * 14,
    );
    expect(measureText("日", sans(400, 14))).toBe(14);
  });
});

describe("wrapText", () => {
  const font = sans(400, 14);

  it("keeps every line inside the width and every word in order", () => {
    const text =
      "The customer paid but received neither a seat nor a refund, so the booking is lost";
    for (const width of [90, 140, 174, 260]) {
      const lines = wrapText(text, font, width);
      for (const line of lines)
        expect(measureText(line, font)).toBeLessThanOrEqual(width);
      expect(lines.join(" ")).toBe(text);
    }
  });

  it("breaks a word wider than the line after a hyphen first, then anywhere", () => {
    const lines = wrapText("TK-REPEATED-CALLBACK-AND-MORE", mono, 100);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0].endsWith("-")).toBe(true);
    for (const line of lines)
      expect(measureText(line, mono)).toBeLessThanOrEqual(100);
    const crushed = wrapText("A".repeat(60), font, 60);
    expect(crushed.every((line) => measureText(line, font) <= 60)).toBe(true);
    expect(crushed.join("")).toBe("A".repeat(60));
  });

  it("returns nothing for empty text", () => {
    expect(wrapText("  ", font, 100)).toEqual([]);
  });
});

describe("clampText", () => {
  const font = sans(400, 14);
  const text =
    "the customer paid but received neither a seat nor a refund and then waited weeks for an answer that never came";

  it("leaves text that fits untouched", () => {
    expect(clampText("2 customers hold the same seat", font, 174, 3)).toEqual({
      text: "2 customers hold the same seat",
      lines: 2,
      clamped: false,
    });
  });

  it("cuts at the last allowed line with an ellipsis, and the cut text fits", () => {
    const clamped = clampText(text, font, 174, 3);
    expect(clamped.clamped).toBe(true);
    expect(clamped.text.endsWith("…")).toBe(true);
    expect(wrapText(clamped.text, font, 174)).toHaveLength(3);
    expect(clamped.text.length).toBeLessThan(text.length);
  });
});
