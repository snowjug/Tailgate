import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bannedPatterns } from "../../../scripts/plain-language.mjs";
import { gradeOf, longestSentence, sentencesOf } from "../../copy/readability";
import {
  FALLBACK,
  LESSON_COPY,
  hiddenLine,
  memoryDidLine,
  outcomeLine,
  scopeLine,
  usedLine,
  usedTimes,
  type RunFacts,
} from "../../copy/vault";
import tests from "../../copy/tests.json";
import { fromSnapshot } from "../../lib/bank";
import {
  IDS,
  keysOf,
  layoutConstellation,
  type Wording,
} from "../../lib/constellation";
import { measureText } from "../../lib/textMetrics";
import { bankLesson, reuseRun, snapshot } from "../../testing/memory";
import {
  CHIP_TEXT,
  classLabel,
  fitText,
  lessonSentence,
  situationLabel,
  testLabel,
  triedAgain,
  usedHere,
  wordingFor,
} from "./words";

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);
const FONT = { family: "sans", weight: 500, size: 12 } as const;

// Three lessons of two kinds of problem in two situations, one of them used by two later runs.
function bank() {
  const reuse = (run: string, again: boolean) =>
    reuseRun({
      run_id: run,
      domain: "ticketing",
      tests: again
        ? [
            {
              test_id: "TK-PAY-AFTER-EXPIRY",
              round: 1,
              failed: true,
              fixed: true,
            },
          ]
        : [],
    });
  const lessons = [
    bankLesson({
      document_id: "a",
      domain: "ecommerce",
      failure_class: "async-payment-after-reservation-expiry",
      test_id: "EC-RESERVATION-EXPIRY",
    }),
    bankLesson({
      document_id: "b",
      domain: "ecommerce",
      failure_class: "async-payment-after-reservation-expiry",
      test_id: "EC-RESERVATION-EXPIRY",
    }),
    bankLesson({
      document_id: "c",
      domain: "ticketing",
      failure_class: "concurrent-allocation",
      test_id: "TK-DUP-ALLOCATION",
    }),
  ];
  return fromSnapshot(
    snapshot({
      lessons,
      reuse: {
        runs_examined: 2,
        by_document: {
          // Both lessons of one kind were looked up by the same two runs.
          a: [reuse("one", true), reuse("two", false)],
          b: [reuse("one", true), reuse("two", false)],
          c: [],
        },
      },
    }),
  );
}

describe("the plain names of things", () => {
  it("names a group of lessons, a situation and a test in words, and in builders' names in the Technical view", () => {
    expect(classLabel("plain", "capacity-overload")).toBe("Too much at once");
    expect(classLabel("technical", "capacity-overload")).toBe("Overload");
    expect(situationLabel("plain", "ticketing")).toBe("Booking tickets");
    expect(situationLabel("technical", "ticketing")).toBe("Ticket booking");
    expect(testLabel("plain", "TK-DUP-ALLOCATION")).toBe(
      tests["TK-DUP-ALLOCATION"].title,
    );
    expect(testLabel("technical", "TK-DUP-ALLOCATION")).toBe(
      "TK-DUP-ALLOCATION",
    );
  });

  it("says one plain sentence for a lesson, and the stored sentence only in the Technical view", () => {
    const [lesson] = bank().lessons;
    expect(lessonSentence("technical", lesson)).toBe(lesson.text);
    expect(lessonSentence("plain", lesson)).toBe(
      LESSON_COPY["async-payment-after-reservation-expiry"].lesson,
    );
    expect(lessonSentence("plain", lesson)).not.toBe(lesson.text);
  });

  it("never shows an id for something it has no words for", () => {
    const [lesson] = bank().lessons;
    const strange = { ...lesson, failureClass: "something-new" };
    expect(lessonSentence("plain", strange)).toBe(FALLBACK.lesson);
    expect(classLabel("plain", "something-new")).toBe(FALLBACK.title);
    expect(testLabel("plain", "ZZ-NEW-TEST")).toBe(FALLBACK.test);
    for (const text of Object.values(FALLBACK))
      expect(BANNED.some(({ re }) => re.test(text))).toBe(false);
  });
});

describe("the plain lessons", () => {
  const entries = Object.entries(LESSON_COPY);

  it("name a group in few enough words to fit under its picture on the map", () => {
    for (const [name, entry] of entries)
      expect(
        measureText(entry.title, { family: "sans", weight: 600, size: 12 }),
        name,
      ).toBeLessThanOrEqual(112);
  });

  it("are one sentence each, with no number, no code and none of the banned words", () => {
    for (const [name, entry] of entries)
      for (const text of [entry.title, entry.lesson, entry.life]) {
        expect(
          BANNED.filter(({ re }) => re.test(text)),
          `${name}: ${text}`,
        ).toEqual([]);
        expect(text, name).not.toMatch(/\d/);
        expect(sentencesOf(text).length, `${name}: ${text}`).toBe(1);
        expect(
          longestSentence(text).words,
          `${name}: ${text}`,
        ).toBeLessThanOrEqual(25);
      }
  });

  it("read at grade 8 or below on average, and none above grade 12", () => {
    const grades = entries.flatMap(([name, entry]) =>
      [entry.lesson, entry.life].map((text) => ({
        name,
        grade: gradeOf(text),
      })),
    );
    const average =
      grades.reduce((total, entry) => total + entry.grade, 0) / grades.length;
    expect(average).toBeLessThanOrEqual(8);
    expect(grades.filter((entry) => entry.grade > 12)).toEqual([]);
  });

  it("do not say the stored sentence again", () => {
    expect(LESSON_COPY["capacity-overload"].lesson).not.toBe(
      "Bound demand admission to sustainable processing capacity.",
    );
  });
});

describe("a test chip on the map", () => {
  it("is cut at a word and ends in an ellipsis when its plain title is too long", () => {
    const title = tests["LG-LATE-PICKUP-NOTICE"].title;
    const cut = fitText(title, FONT, CHIP_TEXT.wide);
    expect(cut.endsWith("…")).toBe(true);
    expect(title.startsWith(cut.slice(0, -1))).toBe(true);
    expect(measureText(cut, FONT)).toBeLessThanOrEqual(CHIP_TEXT.wide);
    expect(fitText("Short title", FONT, CHIP_TEXT.wide)).toBe("Short title");
  });

  it("is as wide as its words, and never wider than the room its scene gives it", () => {
    for (const [width, room] of [
      [1168, CHIP_TEXT.wide],
      [358, CHIP_TEXT.narrow],
    ] as const) {
      const plain = wordingFor("plain", width);
      for (const id of Object.keys(tests)) {
        const label = plain.chip(id);
        expect(
          measureText(label, FONT),
          `${id} at ${width}`,
        ).toBeLessThanOrEqual(room);
        expect(plain.chipWidth(label), id).toBeGreaterThan(
          measureText(label, FONT),
        );
      }
    }
    expect(wordingFor("technical", 358)).toBe(IDS);
  });

  it("tells two tests apart on a wide scene, and is shorter on a narrow one", () => {
    const wide = wordingFor("plain", 1168);
    const narrow = wordingFor("plain", 358);
    expect(wide.chip("EC-RESERVATION-EXPIRY")).not.toBe(
      wide.chip("TK-PAY-AFTER-EXPIRY"),
    );
    expect(
      measureText(narrow.chip("EC-RESERVATION-EXPIRY"), FONT),
    ).toBeLessThan(measureText(wide.chip("EC-RESERVATION-EXPIRY"), FONT));
  });
});

describe("the map in the Plain view", () => {
  const data = bank();

  it("draws the same nodes as the Technical view, so a change of words redraws nothing", () => {
    const plain = layoutConstellation(data, 960, wordingFor("plain", 960));
    const technical = layoutConstellation(data, 960);
    expect([...keysOf(plain)].sort()).toEqual([...keysOf(technical)].sort());
    expect(layoutConstellation(data, 960, IDS)).toEqual(technical);
  });

  it("labels a chip with its plain title and the Technical view's with the test id", () => {
    const plain = layoutConstellation(data, 960, wordingFor("plain", 960));
    const chips = plain.clusters.flatMap((cluster) => cluster.chips);
    const expiry = chips.find(
      (chip) => chip.testId === "EC-RESERVATION-EXPIRY",
    );
    expect(expiry?.label).toBe(
      fitText(tests["EC-RESERVATION-EXPIRY"].title, FONT, CHIP_TEXT.wide),
    );
    for (const chip of layoutConstellation(data, 960).clusters.flatMap(
      (cluster) => cluster.chips,
    ))
      expect(chip.label).toBe(chip.testId);
  });

  it("writes each situation's plain name under its tile, and nothing in the Technical view", () => {
    const tiles = (wording: Wording) =>
      layoutConstellation(data, 960, wording).clusters.flatMap(
        (cluster) => cluster.tiles,
      );
    expect(tiles(wordingFor("plain", 960)).length).toBeGreaterThan(0);
    for (const tile of tiles(wordingFor("plain", 960)))
      expect(tile.label).toBe(situationLabel("plain", tile.domain));
    for (const tile of tiles(IDS)) expect(tile.label).toBe("");
  });

  it("leaves room for the names: a cluster with them is taller than without", () => {
    const height = (wording: Wording) =>
      layoutConstellation(data, 960, wording).clusters.reduce(
        (total, cluster) => total + cluster.height / cluster.scale,
        0,
      );
    expect(height(wordingFor("plain", 960))).toBeGreaterThan(height(IDS));
  });

  it.each([1168, 772, 358])(
    "fits a %i px wide scene without overlap",
    (width) => {
      const layout = layoutConstellation(
        data,
        width,
        wordingFor("plain", width),
      );
      for (const cluster of layout.clusters) {
        expect(cluster.x).toBeGreaterThanOrEqual(0);
        expect(cluster.x + cluster.width).toBeLessThanOrEqual(layout.width);
      }
      for (const [i, a] of layout.clusters.entries())
        for (const b of layout.clusters.slice(i + 1))
          expect(
            a.x < b.x + b.width &&
              b.x < a.x + a.width &&
              a.y < b.y + b.height &&
              b.y < a.y + a.height,
          ).toBe(false);
    },
  );
});

describe("how often a lesson was used", () => {
  const { lessons } = bank();

  it("lists a try once, however many lessons of its kind the run looked up", () => {
    const again = triedAgain(
      lessons,
      "async-payment-after-reservation-expiry",
      "TK-PAY-AFTER-EXPIRY",
    );
    expect(again).toHaveLength(1);
    expect(again[0].entry.runId).toBe("one");
    expect(
      triedAgain(lessons, "concurrent-allocation", "TK-PAY-AFTER-EXPIRY"),
    ).toEqual([]);
  });

  it("counts the lessons each later run used in one situation, once per run", () => {
    const here = usedHere(
      lessons.filter(
        (lesson) =>
          lesson.failureClass === "async-payment-after-reservation-expiry",
      ),
      "ticketing",
    );
    expect(
      here.map(({ entry, lessons: count }) => [entry.runId, count]),
    ).toEqual([
      ["one", 2],
      ["two", 2],
    ]);
    expect(usedHere(lessons, "devops")).toEqual([]);
  });
});

// Sentences built from a bank's own numbers are not in the copy tables, so each is held to the same
// rules here: short, and none of the banned words.
describe("the sentences built from the numbers", () => {
  const facts = (over: Partial<RunFacts> = {}): RunFacts => ({
    recalled: 3,
    stored: 2,
    finished: true,
    readOnly: false,
    recorded: false,
    ...over,
  });
  const lines = () => [
    memoryDidLine(facts()),
    memoryDidLine(facts({ recalled: 1, stored: 1, recorded: true })),
    memoryDidLine(facts({ recalled: 0, stored: 0 })),
    memoryDidLine(facts({ recalled: null, finished: false })),
    memoryDidLine(facts({ stored: 0, finished: false })),
    memoryDidLine(facts({ readOnly: true })),
    usedLine(0),
    usedLine(1),
    usedLine(12),
    usedTimes(0),
    usedTimes(12),
    outcomeLine({ failed: false, fixed: false }),
    outcomeLine({ failed: true, fixed: true }),
    outcomeLine({ failed: true, fixed: false }),
    hiddenLine(0),
    hiddenLine(1),
    hiddenLine(3),
    scopeLine("plain", "own", {
      mode: "per-visitor",
      has_bank: true,
      lessons: 2,
      idle_hours: 24,
    }),
  ];

  it("say what Memory did from the run's own numbers", () => {
    expect(memoryDidLine(facts())).toBe(
      "In this run, Memory found 3 lessons to use. It saved 2 new lessons.",
    );
    expect(
      memoryDidLine(facts({ recalled: 1, stored: 1, recorded: true })),
    ).toBe(
      "In this saved run, Memory found 1 lesson to use. It saved 1 new lesson.",
    );
    expect(memoryDidLine(facts({ recalled: 0, stored: 0 }))).toBe(
      "In this run, Memory found no lessons to use. It saved nothing new.",
    );
    expect(memoryDidLine(facts({ readOnly: true }))).toContain(
      "It could only read, so it saved nothing.",
    );
    expect(memoryDidLine(facts({ recalled: null, finished: false }))).toBe(
      "Memory is looking in its notebook for lessons.",
    );
  });

  it("count in the singular and the plural, and say when there is nothing", () => {
    expect(usedLine(1)).toBe("Used in 1 later run");
    expect(usedLine(12)).toBe("Used in 12 later runs");
    expect(usedTimes(0)).toBe("Not used yet");
    expect(hiddenLine(1)).toContain("1 thing in the notebook is hidden");
    expect(hiddenLine(3)).toContain("3 things in the notebook are hidden");
    expect(hiddenLine(0)).toBe("Nothing in the notebook is hidden.");
  });

  it("are short and use none of the banned words", () => {
    for (const line of lines()) {
      expect(longestSentence(line).words, line).toBeLessThanOrEqual(25);
      expect(
        BANNED.filter(({ re }) => re.test(line)),
        line,
      ).toEqual([]);
    }
  });

  it("keep the Technical view's own words for the bank line", () => {
    const visitor = {
      mode: "per-visitor" as const,
      has_bank: true,
      lessons: 1,
      idle_hours: 24,
    };
    expect(scopeLine("technical", "curated", visitor)).toBe(
      "Showing the curated bank, read-only. Your own bank holds 1 lesson and is not drawn here.",
    );
    expect(scopeLine("technical", null, null)).toBe(
      "Showing this server's bank.",
    );
    expect(scopeLine("technical", "own", visitor)).toBe(
      "Showing your own bank, which only you can read. Your own bank is deleted after 24 hours without use.",
    );
  });
});
