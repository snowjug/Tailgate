import { LAB } from "../../copy/lab";
import { fill } from "../../copy/template";
import type { BenchmarkEntry } from "../../types";

const SUFFIX = ["th", "st", "nd", "rd"];

// "first" to "tenth", then "11th", "12th", "21st".
function ordinalWord(position: number): string {
  const words = LAB.plain.picker.ordinals;
  if (position >= 1 && position <= words.length) return words[position - 1];
  const tail = position % 100;
  const suffix =
    SUFFIX[
      tail >= 11 && tail <= 13 ? 0 : position % 10 < 4 ? position % 10 : 0
    ];
  return `${position}${suffix}`;
}

// A benchmark's plain name comes from where it falls in time among the records that passed their
// check: the oldest is "the first round of tests". A record that failed its check has no date, so
// it has no place in the order and no name of this kind.
export function plainNames(entries: BenchmarkEntry[]): Map<string, string> {
  const dated = entries
    .filter((entry) => entry.manifest)
    .sort(
      (a, b) =>
        (a.manifest?.created_at ?? "").localeCompare(
          b.manifest?.created_at ?? "",
        ) || a.id.localeCompare(b.id),
    );
  return new Map(
    dated.map((entry, index) => [
      entry.id,
      fill(LAB.plain.picker.name, { ordinal: ordinalWord(index + 1) }),
    ]),
  );
}

export const capitalised = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);
