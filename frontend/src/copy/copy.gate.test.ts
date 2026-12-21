import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bannedPatterns } from "../../scripts/plain-language.mjs";
import { gradeOf, longestSentence } from "./readability";

// Every authored sentence of the interface lives in a module of this folder. This gate reads them
// all, so a new screen's words are held to the same rules as the first: no word of the banned list
// (docs/PLAIN_LANGUAGE.md) outside the Technical wording, no sentence over 25 words, and an easy
// reading level. A function builds a sentence from a run's data and is checked in the browser, by
// the jargon audit; a value under a key called `technical` is the Technical view's own wording.

const MODULES = import.meta.glob<Record<string, unknown>>("./*.ts", {
  eager: true,
});
// Modules that hold logic, not words.
const LOGIC = new Set([
  "./readability.ts",
  "./template.ts",
  "./view.ts",
  "./words.ts",
]);

function collect(
  value: unknown,
  path: string,
  into: { path: string; text: string }[],
) {
  if (typeof value === "string") into.push({ path, text: value });
  else if (Array.isArray(value))
    value.forEach((item, index) => collect(item, `${path}.${index}`, into));
  else if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value)) {
      if (key === "technical") continue;
      collect(item, `${path}.${key}`, into);
    }
}

const STRINGS = Object.entries(MODULES)
  .filter(([file]) => !LOGIC.has(file))
  .flatMap(([file, exports]) => {
    const found: { path: string; text: string }[] = [];
    for (const [name, value] of Object.entries(exports))
      collect(
        value,
        `${file.replace("./", "").replace(".ts", "")}.${name}`,
        found,
      );
    return found;
  })
  // A tour step's target, an id or a CSS name is not a sentence.
  .filter(
    ({ path, text }) =>
      !/\.target$|\.id$|^\s*$/.test(path) && /[a-z]/i.test(text),
  );

// The tests run from the frontend folder, and the list of banned terms is in the docs beside it.
const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

describe("the words in src/copy", () => {
  it("finds the authored strings of every module", () => {
    expect(STRINGS.length).toBeGreaterThan(60);
    const modules = new Set(STRINGS.map(({ path }) => path.split(".")[0]));
    for (const name of ["ui", "narrator"]) expect(modules.has(name)).toBe(true);
  });

  it("uses none of the builders' language in the Plain view", () => {
    const found = STRINGS.flatMap(({ path, text }) =>
      BANNED.filter(({ re }) => re.test(text)).map(
        ({ term }) => `${path}: "${text.slice(0, 70)}" has ${term}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("has no sentence over 25 words", () => {
    const long = STRINGS.flatMap(({ path, text }) => {
      const longest = longestSentence(text);
      return longest.words > 25 ? [`${path}: ${longest.words} words`] : [];
    });
    expect(long).toEqual([]);
  });

  it("is easy to read: grade 8 on average, and no longer text above grade 12", () => {
    const texts = STRINGS.filter(({ text }) => text.split(/\s+/).length >= 8);
    const grades = texts.map(({ path, text }) => ({
      path,
      grade: gradeOf(text),
    }));
    const average =
      grades.reduce((sum, entry) => sum + entry.grade, 0) / grades.length;
    expect(average, "average Flesch-Kincaid grade").toBeLessThanOrEqual(8);
    const hard = grades
      .filter((entry) => entry.grade > 12)
      .map((entry) => `${entry.path}: ${entry.grade.toFixed(1)}`);
    expect(hard).toEqual([]);
  });

  it("can fail: a banned term is caught", () => {
    expect(
      BANNED.some(({ re }) => re.test("The Strategist adds idempotency_keys.")),
    ).toBe(true);
    expect(
      BANNED.some(({ re }) => re.test("The Planner adds a unique ID.")),
    ).toBe(false);
  });
});
