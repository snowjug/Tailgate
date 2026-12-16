import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) =>
      value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );
  return (light + 0.05) / (dark + 0.05);
}

const css = readFileSync(
  resolve(process.cwd(), "src/styles/tokens.css"),
  "utf8",
);
const token = (name: string): string => {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`design token --${name} is missing`);
  return match[1];
};

const surfaces = ["bg", "bg-raised", "panel", "inset"];

describe("design tokens meet WCAG AA on every surface", () => {
  it("keeps the brand background", () => {
    expect(token("bg").toLowerCase()).toBe("#0a1019");
  });

  it.each([
    "text",
    "text-2",
    "muted",
    "cyan",
    "rose-text",
    "violet-text",
    "emerald-text",
    "amber",
  ])("text colour --%s is at least 4.5:1", (name) => {
    for (const surface of surfaces)
      expect(
        contrast(token(name), token(surface)),
        `${name} on ${surface}`,
      ).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps button text readable on the cyan primary action", () => {
    expect(contrast(token("on-cyan"), token("cyan"))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("draws control boundaries and brand fills at 3:1 or better", () => {
    for (const surface of surfaces)
      expect(
        contrast(token("control"), token(surface)),
        `control on ${surface}`,
      ).toBeGreaterThanOrEqual(3);
    for (const name of ["rose", "violet", "emerald", "cyan"])
      expect(contrast(token(name), token("bg")), name).toBeGreaterThanOrEqual(
        3,
      );
  });
});
