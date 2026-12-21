import type { MemoryMode } from "../types";
import { bankKeptLine, vaultScopeLine } from "./system";
import lessons from "./lessons.json";
import { NARRATOR } from "./narrator";
import type { ViewMode } from "./view";

// What the Memory screen says, in the two views. Plain explains what the notebook is, what each
// lesson means, where it came from and how often it was used, and says for every refusal what
// happened, whether anything was lost and the one next step. Technical keeps the words the screen
// has always used. A sentence that is built from a bank's own numbers is a function here.

export interface LessonWords {
  // A few words: the name of a group of lessons on the map.
  title: string;
  // What the app learned, in one sentence with no numbers.
  lesson: string;
  // What it could mean in real life.
  life: string;
}

// One entry for each kind of problem the Referee can prove. A test fails when the catalog has a
// kind that is not here.
export const LESSON_COPY: Record<string, LessonWords> = lessons;

export type BadgeKind =
  "live" | "recorded" | "scripted" | "agents" | "real-model";

export interface StateWords {
  title: string;
  // Plain only: what happened, and whether anything was lost.
  text: string;
  // Technical only: the short note beside the title.
  note: string;
  // The one next step, as a button.
  action: string;
  secondary: string;
  info: string;
}

export interface VaultWords {
  title: string;
  intro: string;
  hint: string;
  hintList: string;
  totals: string;
  lessons: string;
  patterns: string;
  used: string;
  numbers: { summary: string; lessons: string; patterns: string; used: string };
  scope: {
    group: string;
    mine: string;
    curated: string;
    mineTitle: string;
    curatedTitle: string;
  };
  view: {
    group: string;
    map: string;
    mapTitle: string;
    list: string;
    listTitle: string;
    mapName: string;
    about: string;
  };
  skeleton: string;
  lock: { label: string; none: string };
  listLessons: { patterns: string; loose: string; looseLabel: string };
  tip: { pattern: string };
  node: {
    lesson: string;
    test: string;
    situation: string;
    kind: string;
    pattern: string;
  };
  badges: Record<BadgeKind, { text: string; hint: string }>;
  ops: {
    region: string;
    noRun: string;
    noRunAction: string;
    memoryOff: string;
    waiting: string;
    legacy: string;
  };
  states: {
    replayEmpty: StateWords;
    // Plain only: a saved example that saved lessons ({n}) and does not keep the notebook.
    replaySaved: StateWords;
    staticPage: StateWords;
    offline: StateWords;
    unavailable: StateWords;
    unavailableOwn: StateWords;
    failed: StateWords;
    noBank: StateWords;
    empty: StateWords;
    emptyOwn: StateWords;
  };
}

const state = (words: Partial<StateWords>): StateWords => ({
  title: "",
  text: "",
  note: "",
  action: "",
  secondary: "",
  info: "",
  ...words,
});

export const VAULT: Record<ViewMode, VaultWords> = {
  plain: {
    title: "What the app has learned",
    intro:
      "Memory is the app's notebook, with one lesson for each problem the Referee has proven. When Memory is on, each new plan reads these lessons first, so it starts smarter.",
    hint: "Each glowing dot is one lesson. Press a dot to read it and see where it came from.",
    hintList:
      "Each row is one lesson. Press a row to read it and see where it came from.",
    totals: "What the notebook holds",
    lessons: "Lessons",
    patterns: "Guesses an AI made",
    used: "Times lessons were used",
    numbers: {
      summary: "What do these numbers mean?",
      lessons:
        "Each lesson comes from a problem that the Referee proved on a computer model.",
      patterns:
        "An AI read the lessons and wrote these guesses. Nobody tested them, so they are not lessons.",
      used: "A lesson is used when a later run looks it up before it makes its plan. This does not prove the lesson made that plan better.",
    },
    scope: {
      group: "Which notebook to show",
      mine: "Mine",
      curated: "Shared",
      mineTitle: "Show your own notebook",
      curatedTitle: "Show the shared notebook",
    },
    view: {
      group: "How to look at the lessons",
      map: "Show the map of lessons",
      mapTitle: "Map",
      list: "Show the lessons as a list",
      listTitle: "List",
      mapName: "Map of lessons",
      about: "What am I looking at?",
    },
    skeleton: "Loading what the app has learned",
    lock: { label: "Memory's rule", none: "" },
    listLessons: {
      patterns: NARRATOR.aiNotes,
      loose: "Guesses that match no lesson",
      looseLabel: "Guesses that match no lesson",
    },
    tip: { pattern: NARRATOR.aiNotesLead },
    node: {
      lesson: "Lesson",
      test: "Test",
      situation: "Situation",
      kind: "Kind of problem",
      pattern: "A guess an AI made. Press to read it.",
    },
    badges: {
      live: { text: "Live", hint: "Read from the real notebook just now." },
      recorded: {
        text: "Recorded",
        hint: "A saved run, played back here. Nothing is looked up now.",
      },
      scripted: {
        text: "Fixed script",
        hint: "A fixed script made no real call to Memory.",
      },
      agents: {
        text: "Fixed script",
        hint: "A fixed script played the Planner and the Attacker instead of AIs. Each call to Memory is labelled on its own.",
      },
      "real-model": {
        text: "Real AI",
        hint: "A real AI played the Planner and the Attacker in this saved run. Each call to Memory is labelled on its own.",
      },
    },
    ops: {
      region: "What Memory did in this run",
      noRun: "No run yet. Start one, and what Memory does in it shows here.",
      noRunAction: "Watch an example",
      memoryOff:
        "Memory was off for this run, so nothing was looked up or saved.",
      waiting: "Waiting for Memory to answer.",
      legacy:
        "This saved run is older. It did not keep a record of what Memory did.",
    },
    states: {
      replayEmpty: state({
        title: "No lessons yet",
        text: "The saved story has not reached its first lesson. Play it to the end to see them.",
        action: "Play the saved story",
      }),
      replaySaved: state({
        title: "This example did not keep its notebook",
        text: "In this example, Memory saved {n} new {n|lesson|lessons} as the run went. A saved example only plays back what happened, so it cannot show the notebook itself. The two-part story shows lessons being found and used.",
        action: "Play the two-part story",
      }),
      staticPage: state({
        title: "No live notebook on this page",
        text: "This page only plays saved copies, so it has no notebook to read. Nothing was lost.",
        action: "Watch the recorded example",
      }),
      offline: state({
        title: "The server cannot be reached",
        text: "Tailgate cannot reach its server, so it cannot read the notebook now. Nothing was lost.",
        action: "Watch the recorded example",
      }),
      unavailable: state({
        title: "Memory is not set up on this server",
        text: "There is no notebook to read here. Nothing was lost. Only the person who runs this server can set it up.",
        action: "Watch the recorded example",
        info: "How to set Memory up",
      }),
      unavailableOwn: state({
        title: "Your own notebook cannot be shown",
        text: "This server cannot show your own notebook right now. Nothing was lost.",
        action: "Show the shared notebook",
      }),
      failed: state({
        title: "Memory did not answer",
        text: "The notebook could not be read this time. Nothing was lost, and nothing was made up.",
        action: "Try again",
      }),
      noBank: state({
        title: "Nothing saved yet: run with Memory on",
        text: "Memory saves a lesson each time the Referee proves a problem in a run that has Memory on.",
        action: "Run with Memory on",
        info: "Why is it empty?",
      }),
      empty: state({
        title: "Nothing saved yet: run with Memory on",
        text: "Memory saves a lesson each time the Referee proves a problem in a run that has Memory on.",
        action: "Run with Memory on",
      }),
      emptyOwn: state({
        title: "Nothing saved yet: run with Memory on",
        text: "Your own notebook starts with your first run that has Memory on. Only you can read it.",
        action: "Run with Memory on",
      }),
    },
  },
  technical: {
    title: "The lesson outlives the scenario.",
    intro: "",
    hint: "",
    hintList: "",
    totals: "Totals",
    lessons: "Lessons",
    patterns: "Observations",
    used: "Reuses",
    numbers: { summary: "", lessons: "", patterns: "", used: "" },
    scope: {
      group: "Bank",
      mine: "Mine",
      curated: "Curated",
      mineTitle: "Show your own bank",
      curatedTitle: "Show the curated bank",
    },
    view: {
      group: "View",
      map: "Constellation view",
      mapTitle: "Constellation",
      list: "List view",
      listTitle: "List",
      mapName: "Memory constellation",
      about: "About this view",
    },
    skeleton: "Reading the bank",
    lock: { label: "Directive and missions", none: "no directive" },
    listLessons: {
      patterns: "Observations",
      loose: "Unlinked",
      looseLabel: "Unlinked observations",
    },
    tip: { pattern: "Observation" },
    node: {
      lesson: "Lesson",
      test: "Test",
      situation: "",
      kind: "",
      pattern: "Observation",
    },
    badges: {
      live: {
        text: "Live",
        hint: "Read from the real Hindsight bank just now",
      },
      recorded: {
        text: "Recorded",
        hint: "A saved run, replayed here. Nothing is queried now",
      },
      scripted: {
        text: "Scripted",
        hint: "Scripted fixture: no Hindsight call was made",
      },
      agents: {
        text: "Scripted",
        hint: "Scripted agents, not a model. Each memory call is labelled on its own",
      },
      "real-model": {
        text: "Real model",
        hint: "A real model played the agents, in a recorded run. Each memory call is labelled on its own",
      },
    },
    ops: {
      region: "Memory activity",
      noRun: "No run yet",
      noRunAction: "Watch demo",
      memoryOff: "Memory is off",
      waiting: "Waiting for Hindsight",
      legacy: "Older record, no log",
    },
    states: {
      replayEmpty: state({
        title: "No lessons yet",
        action: "Replay the story",
      }),
      replaySaved: state({
        title: "No lessons yet",
        action: "Replay the story",
      }),
      staticPage: state({
        title: "No lessons yet",
        note: "No live bank on this page",
        action: "Open recorded demo",
      }),
      offline: state({
        title: "Backend offline",
        action: "Open recorded demo",
      }),
      unavailable: state({
        title: "Memory not configured",
        action: "How to enable",
        secondary: "Watch demo",
      }),
      unavailableOwn: state({
        title: "Your own bank cannot be shown",
        action: "Show the curated bank",
      }),
      failed: state({
        title: "Hindsight did not answer",
        note: "Nothing invented",
        action: "Try again",
        secondary: "Watch demo",
      }),
      noBank: state({
        title: "No bank yet",
        action: "Run with Memory ON",
        info: "Why there is no bank",
      }),
      empty: state({
        title: "No lessons yet",
        action: "Run with Memory ON",
      }),
      emptyOwn: state({
        title: "Nothing stored in your bank yet",
        action: "Run with Memory ON",
      }),
    },
  },
};

export const vaultWords = (view: ViewMode): VaultWords => VAULT[view];

// What the Memory screen's drawer says in the Plain view. Each part answers one question a
// stranger would ask: what is this, where did it come from, how often was it used.
export const DRAWER = {
  lesson: "A lesson",
  pattern: "A guess an AI made",
  rule: "Memory's rule",
  about: "What am I looking at?",
  setup: "How to set Memory up",
  empty: "Why is it empty?",
  technical: "Technical details",
  inRealLife: "In real life",
  came: "Came from",
  provenBy: "Proven by",
  provenOn: "Proven on",
  usedIn: "How often it was used",
  usedHeading: "The runs that used it",
  openRun: "See this run's results",
  notUsed: "No later run has used this lesson yet.",
  looked: "Looked up, but this kind of problem did not come up again.",
  patternsHeading: "Guesses an AI wrote about it",
  builtFrom: "Built from",
  updated: "Last updated",
  lessonsHeading: "Lessons it was built from",
  tried: "What the Referee tried",
  ruleHeading: "The rule",
  provedHere: "Lessons it proved",
  triedAgain: "Tried again in later runs",
  notAgain: "Not tried again yet.",
  situation: "What this situation is",
  provedIn: "Lessons proven here",
  nothingHere: "No lesson was proven here.",
  usedHere: "Used here",
  notUsedHere: "No later run used a lesson here.",
  ruleText:
    "Memory keeps only lessons that the Referee has proven. It treats everything else as a guess.",
  ruleMore: "The rule and the settings behind it are in the technical details.",
  mapHeading: "How to read the map",
  legend: [
    "Each glowing dot is one lesson. A bigger dot was used in more later runs.",
    "Each group is one kind of problem. Its picture and name are in the middle.",
    "A small diamond is a guess an AI made. Nobody tested it.",
    "A small square is a situation, such as booking tickets. The labels beside it name the tests the Referee ran there.",
    "A line from a lesson to a situation means a later run used that lesson there.",
  ],
  live: "Read from the real notebook when this page opened.",
  recorded: "A saved run, played back here. Nothing is looked up now.",
  recordedReal:
    "A saved run, played back here. Its calls to Memory were real when it was recorded, but none are made now.",
  fixed: "A fixed script made no real call to Memory.",
  proven:
    "Only lessons the Referee proved are shown. Anything else in the notebook is counted, never shown.",
  provenBadge: "Proven",
  needsKey:
    "Memory needs a service and a key. Only the person who runs this server can add them.",
  firstRun:
    "The notebook is made by the first run that has Memory on. Until then there is nothing to show.",
};

const count = (n: number, one: string, many: string): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// What is said where a bank holds something that this screen has no plain words for yet.
export const FALLBACK = {
  lesson: "A lesson the Referee proved.",
  title: "Another problem",
  test: "A test the Referee ran",
};

export const lessonCount = (n: number): string => count(n, "lesson", "lessons");
export const runCount = (n: number): string =>
  count(n, "later run", "later runs");

// "Used in 12 later runs", or that it was not used yet.
export const usedLine = (n: number): string =>
  n === 0 ? "Not used yet" : `Used in ${runCount(n)}`;

// The same, as the answer to "how often was it used?".
export const usedTimes = (n: number): string =>
  n === 0 ? "Not used yet" : `In ${runCount(n)}`;

// What the Referee found when a later run tried the same kind of problem again.
export function outcomeLine(test: { failed: boolean; fixed: boolean }): string {
  if (!test.failed) return "The plan held.";
  return test.fixed ? "The plan broke, then was fixed." : "The plan broke.";
}

export const hiddenLine = (n: number): string =>
  n === 0
    ? "Nothing in the notebook is hidden."
    : `${count(n, "thing", "things")} in the notebook ${n === 1 ? "is" : "are"} hidden, because the Referee did not prove ${n === 1 ? "it" : "them"}.`;

export interface RunFacts {
  // Distinct lessons found before round 1; null while Memory is still looking.
  recalled: number | null;
  stored: number;
  finished: boolean;
  readOnly: boolean;
  recorded: boolean;
}

// The one line that says what Memory did in the run on show, from that run's own record.
export function memoryDidLine(facts: RunFacts): string {
  if (facts.recalled === null)
    return "Memory is looking in its notebook for lessons.";
  const head = facts.recorded ? "In this saved run" : "In this run";
  const found =
    facts.recalled === 0
      ? `${head}, Memory found no lessons to use.`
      : `${head}, Memory found ${lessonCount(facts.recalled)} to use.`;
  if (facts.readOnly)
    return `${found} It could only read, so it saved nothing.`;
  if (facts.stored > 0)
    return `${found} It saved ${count(facts.stored, "new lesson", "new lessons")}.`;
  return facts.finished ? `${found} It saved nothing new.` : found;
}

// Which notebook is on show, and how long the visitor's own is kept.
export function scopeLine(
  view: ViewMode,
  scope: "curated" | "owner" | "own" | null,
  visitor: {
    mode: MemoryMode;
    has_bank: boolean;
    lessons: number;
    idle_hours?: number;
  } | null,
): string {
  if (scope !== "own") return vaultScopeLine(view, scope, visitor);
  const kept = visitor?.idle_hours
    ? ` ${bankKeptLine(view, visitor.idle_hours)}`
    : "";
  return view === "plain"
    ? `Showing your own notebook, which only you can read.${kept}`
    : `Showing your own bank, which only you can read.${kept}`;
}
