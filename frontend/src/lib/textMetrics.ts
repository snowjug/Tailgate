import { INTER_ADVANCES, INTER_CHARS } from "./interAdvances";

export type Weight = 400 | 500 | 600 | 700;

export interface Font {
  family: "sans" | "mono";
  weight: Weight;
  size: number;
  tracking?: number;
}

// Every monospace face of the system stack advances 0.6 em or less.
const MONO_ADVANCE = 0.61;
// Glyphs missing from the table come from a fallback face: assume a full em.
const UNKNOWN_ADVANCE = 1;

const INDEX = new Map([...INTER_CHARS].map((char, index) => [char, index]));

// Browsers either place glyphs at their exact advance or round each advance to whole pixels
// (hinted text). Taking the wider of the two per glyph is never narrower than either.
function advance(char: string, font: Font): number {
  const tracking = (font.tracking ?? 0) * font.size;
  if (font.family === "mono") return MONO_ADVANCE * font.size + tracking;
  const index = INDEX.get(char);
  const exact =
    ((index === undefined
      ? UNKNOWN_ADVANCE * 1000
      : INTER_ADVANCES[font.weight][index]) /
      1000) *
    font.size;
  return Math.max(exact, Math.round(exact)) + tracking;
}

export function measureText(text: string, font: Font): number {
  let width = 0;
  for (const char of text) width += advance(char, font);
  return width;
}

// A word wider than the line breaks after a hyphen first, then between any two characters.
function splitWord(word: string, font: Font, width: number): string[] {
  const pieces: string[] = [];
  let line = "";
  for (const segment of word.split(/(?<=-)/)) {
    if (measureText(line + segment, font) <= width) {
      line += segment;
      continue;
    }
    if (line) pieces.push(line);
    line = "";
    for (const char of segment) {
      if (line && measureText(line + char, font) > width) {
        pieces.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) pieces.push(line);
  return pieces;
}

export function wrapText(text: string, font: Font, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measureText(joined, font) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    if (measureText(word, font) <= width) {
      line = word;
      continue;
    }
    const pieces = splitWord(word, font, width);
    line = pieces.pop() ?? "";
    lines.push(...pieces);
  }
  if (line) lines.push(line);
  return lines;
}

export interface Clamped {
  text: string;
  lines: number;
  clamped: boolean;
}

// The text as it will be printed: at most `max` lines, the last one ending in an ellipsis when cut.
export function clampText(
  text: string,
  font: Font,
  width: number,
  max: number,
): Clamped {
  const lines = wrapText(text, font, width);
  if (lines.length <= max)
    return { text: lines.join(" "), lines: lines.length, clamped: false };
  const kept = lines.slice(0, max - 1);
  const words = lines[max - 1].split(" ");
  while (words.length > 1 && measureText(`${words.join(" ")}…`, font) > width)
    words.pop();
  let last = words.join(" ");
  while (last.length > 1 && measureText(`${last}…`, font) > width)
    last = last.slice(0, -1);
  return {
    text: [...kept, `${last}…`].join(" "),
    lines: max,
    clamped: true,
  };
}
