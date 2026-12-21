import type { ViewMode } from "./view";

// The words of the Home in the Plain view: what the app is, why to trust it, how it works, and the
// choices next to the Start button. The Technical view keeps the Home's own labels, which the
// component carries beside these. A function builds a sentence from the state of the page.

export const HOME_LEAD =
  "An AI makes a plan. Another AI tries to break it. A referee program checks what really happens, in a practice world where nothing real is touched.";

export const TRUST = {
  title: "Why trust it?",
  points: [
    {
      title: "The referee is a program",
      text: "It is not an AI, so it cannot be talked into a verdict.",
    },
    {
      title: "Every number was measured",
      text: "Each one comes from a test that was actually run.",
    },
    {
      title: "Guesses are labelled",
      text: "Anything an AI only guessed says so, and is never counted as a result.",
    },
  ],
  practice:
    "This is a practice world with simplified rules, so nothing real is touched.",
};

export const HOW = {
  title: "How it works",
  show: "Show how it works",
  hide: "Hide how it works",
  steps: [
    { name: "Plan", text: "The Planner writes a plan for your decision." },
    {
      name: "Attack",
      text: "The Attacker picks the nastiest situations it can think of.",
    },
    {
      name: "Prove",
      text: "The Referee tries each one and says whether it breaks the plan.",
    },
    {
      name: "Remember",
      text: "Lessons that were proven go into Memory, so the next plan starts smarter.",
    },
  ],
};

export const SITUATIONS = {
  title: "Pick a situation",
  region: "Choose a situation",
  detailLabel: "About the situation you picked",
};

export const START = {
  start: "Start",
  startNote: "Runs the situation you picked, now.",
  running: "Running",
  example: "Watch an example",
  exampleNote: "Free and recorded. About a minute and a half.",
  exampleTitle:
    "Plays a saved run with every step explained. Nothing is worked out while you watch.",
  options: "Options",
  optionsHint: "How it runs, and who plays",
  edit: "Edit the details",
  retry: "Try again",
  replayNote: "This page plays saved runs.",
  openLive: "Open the live site",
  replayTail: "to start a run with a real AI and Memory.",
  opening: "Opening your own case…",
  ownCase: "Your own case",
};

export type RunMode = "run" | "story" | "recording";
export type Who = "scripted" | "real";

export const MODE_WORDS: Record<RunMode, { name: string; does: string }> = {
  run: {
    name: "One run",
    does: "Runs the plan, the attack and the checks now.",
  },
  story: {
    name: "A two-part story",
    does: "Two runs in a row. The first teaches Memory, and the second uses what it learned.",
  },
  recording: {
    name: "A saved run",
    does: "Plays back a run that was saved earlier. Nothing is worked out now.",
  },
};

export const MODE_LABEL = "How to run it";
export const WHO_LABEL = "Who plays the Planner and the Attacker";

export const WHO_WORDS: Record<Who, { name: string; does: string }> = {
  scripted: {
    name: "A fixed script",
    does: "A fixed script plays both sides instead of AIs, so nothing is spent. The Referee is still a real program.",
  },
  real: {
    name: "A real AI",
    does: "A real AI plays both sides. It uses requests from a shared allowance, which is free to use.",
  },
};

export const MEMORY_WORDS = {
  on: "Learn from earlier runs",
  both: "Compare with and without",
};

// What the page says it will do, under the buttons.
export function whatHappens(mode: RunMode, who: Who): string {
  if (mode === "recording")
    return who === "real"
      ? "A saved run of a real AI, played back. It is one run, not a test of how good the app is."
      : "A saved run, played back. Nothing is worked out now.";
  if (mode === "story")
    return "Two runs. The flash sale teaches Memory, and ticket booking uses what it learned.";
  return who === "real"
    ? "A real AI plays the Planner and the Attacker. The Referee is a program that judges."
    : "A fixed script plays the Planner and the Attacker instead of AIs, so nothing is spent. The Referee is a real program.";
}

export interface WhyNot {
  short: string;
  long: string;
}

// Why Start cannot be pressed now, in words and with what was lost (nothing).
export function whyNot(
  reason: "checking" | "static" | "offline" | "no-ai" | "no-memory",
): WhyNot {
  switch (reason) {
    case "checking":
      return {
        short: "Checking",
        long: "Checking that the server is there…",
      };
    case "static":
      return {
        short: "Saved runs only",
        long: "This page plays saved runs. To start a new one, open the live site.",
      };
    case "offline":
      return {
        short: "Server not reached",
        long: "The server is not answering, so nothing can start right now. Nothing was lost.",
      };
    case "no-ai":
      return {
        short: "No AI set up",
        long: "No AI is set up on this server, so only the fixed script can play.",
      };
    case "no-memory":
      return {
        short: "No Memory",
        long: "The two-part story needs Memory, and it is not set up on this server.",
      };
  }
}

export const SHEET = {
  title: "Edit the details",
  close: "Close",
  decision: "The decision",
  success: "What success looks like",
  rules: "Rules you must keep",
  // The rules a run starts with in this view. The Technical view keeps the sentence that the
  // recorded runs were made with, so that the field shows what the recording was asked.
  defaultRules:
    "Prefer what we already have. Every recommendation must still hold up when it is actually tested.",
  scope:
    "The words you write change the plan the Planner and the Attacker write. They do not change what the Referee proves: the proof runs in the situation you picked.",
  provider: "Which AI plays",
  providerHint: "Which AI service plays when a real AI is chosen.",
  main: "Main AI",
  backup: "Backup AI",
  access: {
    label: "Have an access code?",
    placeholder: "Optional",
    saved: "Saved in this browser",
    save: "Save",
    clear: "Clear",
    accepted: "Accepted. Your runs are not limited per visitor.",
    mismatch: "That code did not match this server's.",
    owner: "Only the site's owner has one.",
  },
};

export const HOME_WORDS: Record<ViewMode, { situationsLabel: string }> = {
  plain: { situationsLabel: SITUATIONS.region },
  technical: { situationsLabel: "Choose a world" },
};
