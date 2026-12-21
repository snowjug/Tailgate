// What a person or a model wrote, made safe to show and to put in a file: no character that a
// renderer obeys and a reader cannot see, no figure in a sentence that was never tested, and no
// character that could start markup in a Markdown line.

// Characters a person cannot see but a renderer obeys (bidirectional overrides, zero-width joiners,
// controls) are dropped from what a model wrote: they could reorder or hide words in the sheet and
// in the exported file. Whitespace of any kind becomes one space first.
const HIDDEN = /[\p{Cf}\p{Cc}\p{Cs}\p{Co}]/gu;
export const visible = (text: string): string =>
  text.replace(/\s+/g, " ").replace(HIDDEN, "");

// A model's sentence without its figures: a number a model wrote was not executed, so no number
// of an unexecuted level reaches the report. Each token that holds a digit becomes an ellipsis.
export function withoutFigures(text: string): string {
  return visible(text)
    .split(" ")
    .filter(Boolean)
    .map((word) => (/\d/.test(word) ? "…" : word))
    .join(" ");
}

const ROUND_WORDS = [
  "First",
  "Second",
  "Third",
  "Fourth",
  "Fifth",
  "Sixth",
  "Seventh",
  "Eighth",
  "Ninth",
  "Tenth",
];

// The unexecuted level carries no digit at all, its round labels included: they are words.
export const roundLabel = (round: number): string =>
  `${ROUND_WORDS[round - 1] ?? "A later"} round`;

// Free text from a visitor or a model, made safe to put in a Markdown line: one line, and every
// character that could start markup, a link, an image, a table or HTML is escaped.
export function md(text: string): string {
  return visible(text)
    .trim()
    .replace(/[\\`*_{}[\]()<>#+!|~&]/g, (char) => `\\${char}`);
}
