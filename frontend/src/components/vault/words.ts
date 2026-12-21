import { FALLBACK, LESSON_COPY, usedLine, vaultWords } from "../../copy/vault";
import type { ViewMode } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import type { VaultLesson, VaultReuse } from "../../lib/bank";
import { IDS, SIZE, type Wording } from "../../lib/constellation";
import { classGlyph } from "../../lib/glyphs";
import { measureText, type Font } from "../../lib/textMetrics";
import type { ReusedTest } from "../../types";

// What the Memory screen calls things in each view. A group of lessons, a situation and a test have
// the names the screen has always used in the Technical view and plain ones in the Plain view; a
// lesson says its one plain sentence, and the sentence the Historian stored is in the technical
// details.

// The name of a group of lessons: its few plain words, or the label it has always had.
export function classLabel(view: ViewMode, failureClass: string): string {
  if (view === "technical") return classGlyph(failureClass).label;
  return LESSON_COPY[failureClass]?.title ?? FALLBACK.title;
}

// The situation a lesson was proven in, or used in later.
export const situationLabel = (view: ViewMode, domain: string): string =>
  wordsFor(view).world(domain).title;

// What a test is called: its id, or in the Plain view its plain title.
export function testLabel(view: ViewMode, testId: string): string {
  if (view === "technical") return testId;
  const words = wordsFor("plain").test(testId);
  return words.known ? words.title : FALLBACK.test;
}

// What a lesson says: the sentence stored with it, or in the Plain view the plain sentence for its
// kind of problem.
export function lessonSentence(view: ViewMode, lesson: VaultLesson): string {
  if (view === "technical") return lesson.text;
  return LESSON_COPY[lesson.failureClass]?.lesson ?? FALLBACK.lesson;
}

// The later runs that used a lesson of one kind of problem in one situation, and how many of its
// lessons each used.
export function usedHere(
  lessons: VaultLesson[],
  domain: string,
): { entry: VaultReuse; lessons: number }[] {
  const runs = new Map<string, { entry: VaultReuse; lessons: number }>();
  for (const lesson of lessons)
    for (const entry of lesson.reuse)
      if (entry.domain === domain) {
        const known = runs.get(entry.runId);
        runs.set(entry.runId, { entry, lessons: (known?.lessons ?? 0) + 1 });
      }
  return [...runs.values()];
}

// The times a later run tried one test again after it looked up a lesson of that kind of problem.
// Several lessons of one kind are looked up by the same run, and the run tried the test once: each
// try is listed once, however many lessons were looked up.
export function triedAgain(
  lessons: VaultLesson[],
  failureClass: string,
  testId: string,
): { entry: VaultReuse; test: ReusedTest }[] {
  const found = new Map<string, { entry: VaultReuse; test: ReusedTest }>();
  for (const lesson of lessons)
    if (lesson.failureClass === failureClass)
      for (const entry of lesson.reuse)
        for (const test of entry.tests)
          if (test.test_id === testId)
            found.set(`${entry.runId}-${test.round}`, { entry, test });
  return [...found.values()];
}

// What a screen reader says for each thing on the map.
export function lessonAria(
  view: ViewMode,
  lesson: VaultLesson,
  group: string,
): string {
  const reused = lesson.reuse.length;
  const place = situationLabel(view, lesson.domain);
  const node = vaultWords(view).node;
  if (view === "technical")
    return `Lesson: ${lesson.text} ${place}, ${group}.${reused ? ` Reused by ${reused} ${reused === 1 ? "run" : "runs"}.` : ""}`;
  return `${node.lesson}: ${lessonSentence(view, lesson)} ${node.situation}: ${place}. ${node.kind}: ${group}.${reused ? ` ${usedLine(reused)}.` : ""}`;
}

export function chipAria(
  view: ViewMode,
  testId: string,
  domain: string,
): string {
  const place = situationLabel(view, domain);
  const node = vaultWords(view).node;
  return view === "technical"
    ? `Test ${testId}, ${place}`
    : `${node.test}: ${testLabel(view, testId)}. ${node.situation}: ${place}.`;
}

export const tileAria = (
  view: ViewMode,
  domain: string,
  group: string,
): string => {
  const node = vaultWords(view).node;
  return view === "technical"
    ? `${situationLabel(view, domain)}, ${group}`
    : `${node.situation}: ${situationLabel(view, domain)}. ${node.kind}: ${group}.`;
};

// A pattern an AI wrote is never read out on the map: its words are in the details, marked as an
// AI's.
export const patternAria = (view: ViewMode, text: string): string =>
  view === "technical" ? `Observation: ${text}` : vaultWords(view).node.pattern;

// A chip beside a situation names the test in the room it has: a title that is too long is cut at a
// word, and the whole of it is in the tooltip and in the details. A narrow screen leaves less room,
// so its chips are shorter and the map is not made smaller to fit them.
const CHIP_FONT: Font = { family: "sans", weight: 500, size: 12 };
const TILE_FONT: Font = { family: "sans", weight: 600, size: 12 };
export const CHIP_TEXT = { wide: 208, narrow: 128 } as const;
const NARROW_SCENE = 640;
const CHIP_RIGHT_PAD = 8;

export function fitText(text: string, font: Font, max: number): string {
  if (measureText(text, font) <= max) return text;
  const words = text.split(" ");
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (measureText(`${next}…`, font) > max) break;
    line = next;
  }
  return `${line || words[0]}…`;
}

const plainWording = (room: number): Wording => ({
  chip: (testId) => fitText(testLabel("plain", testId), CHIP_FONT, room),
  chipWidth: (label) =>
    Math.round(measureText(label, CHIP_FONT) + SIZE.chipPad + CHIP_RIGHT_PAD),
  tile: (domain) => {
    const label = situationLabel("plain", domain);
    return { label, width: Math.round(measureText(label, TILE_FONT)) + 8 };
  },
});
const PLAIN_WIDE = plainWording(CHIP_TEXT.wide);
const PLAIN_NARROW = plainWording(CHIP_TEXT.narrow);

// The words of the map for a scene of this width (pixels; 0 before it has been measured).
export const wordingFor = (view: ViewMode, width = 0): Wording =>
  view === "technical"
    ? IDS
    : width > 0 && width < NARROW_SCENE
      ? PLAIN_NARROW
      : PLAIN_WIDE;
