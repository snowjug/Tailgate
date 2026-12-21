import type { ViewMode } from "./view";

// The words on the Arena's picture of a run: the labels around the shield, the chips of the
// situations in a round, the close-up when something breaks, the playback strip and the status
// line. Plain says what a stranger can follow; Technical keeps the names the picture has always
// used (test ids, plan versions, the agents' own names).

export type PictureState =
  "running" | "failed" | "fixed" | "unresolved" | "passed";

export interface PictureWords {
  region: string;
  chips: string;
  state: Record<PictureState, string>;
  strip: { held: string; broke: string; saved: string };
  broke: string;
  example: string;
  starting: string;
  chapters: { pair: string; story: string };
  ownCase: string;
  steps: string;
  pairLabels: [string, string];
  controls: {
    group: string;
    back: string;
    backTitle: string;
    replay: string;
    play: string;
    pause: string;
    playTitle: string;
    pauseTitle: string;
    next: string;
    nextTitle: string;
    skip: string;
    scrub: string;
    speed: string;
  };
  status: {
    region: string;
    waiting: string;
    skip: string;
    resume: string;
    replay: string;
    pause: string;
    actors: Record<
      | "system"
      | "historian"
      | "strategist"
      | "nemesis"
      | "verifier"
      | "done"
      | "problem",
      string
    >;
  };
}

export const PICTURE: Record<ViewMode, PictureWords> = {
  plain: {
    region: "The picture of the run",
    chips: "The situations tried in this round",
    state: {
      running: "being tried",
      failed: "broke the plan",
      fixed: "now fixed",
      unresolved: "still breaks",
      passed: "did not break it",
    },
    strip: {
      held: "Situations that did not break the plan at the end",
      broke: "Situations that broke the plan at some point",
      saved: "Lessons saved in Memory",
    },
    broke: "Broke",
    example: "Watch an example",
    starting: "Getting the run ready.",
    chapters: {
      pair: "With and without Memory",
      story: "The parts of the story",
    },
    ownCase: "Your own case",
    steps: "How far the story has come",
    pairLabels: ["Without Memory", "With Memory"],
    controls: {
      group: "Controls for the story",
      back: "Back one step",
      backTitle: "Back one step (←)",
      replay: "Watch again",
      play: "Play",
      pause: "Pause",
      playTitle: "Play (Space)",
      pauseTitle: "Pause (Space)",
      next: "Next step",
      nextTitle: "Next step (→)",
      skip: "Skip to the end",
      scrub: "Move through the story",
      speed: "Speed",
    },
    status: {
      region: "What is happening",
      waiting: "Waiting for the AI",
      skip: "Skip to the end",
      resume: "Resume",
      replay: "Watch again",
      pause: "Pause",
      actors: {
        system: "The app",
        historian: "Memory",
        strategist: "Planner",
        nemesis: "Attacker",
        verifier: "Referee",
        done: "Finished",
        problem: "Problem",
      },
    },
  },
  technical: {
    region: "Simulation scene",
    chips: "Tests in this round",
    state: {
      running: "running",
      failed: "failed",
      fixed: "fixed",
      unresolved: "still failing",
      passed: "passed",
    },
    strip: {
      held: "Tests passing at the end",
      broke: "Failures the Verifier proved",
      saved: "Lessons stored in Hindsight",
    },
    broke: "Failed",
    example: "Recorded demo",
    starting: "Starting",
    chapters: { pair: "The two runs", story: "Story chapters" },
    ownCase: "Your case",
    steps: "Story progress",
    pairLabels: ["Memory OFF", "Memory ON"],
    controls: {
      group: "Playback",
      back: "Step back",
      backTitle: "Step back (←)",
      replay: "Replay",
      play: "Play",
      pause: "Pause",
      playTitle: "Play (Space)",
      pauseTitle: "Pause (Space)",
      next: "Step forward",
      nextTitle: "Step forward (→)",
      skip: "Skip to result",
      scrub: "Scrub through the run",
      speed: "Speed",
    },
    status: {
      region: "Simulation status",
      waiting: "Waiting for the model",
      skip: "Skip to result",
      resume: "Resume",
      replay: "Replay",
      pause: "Pause",
      actors: {
        system: "Tailgate",
        historian: "Historian",
        strategist: "Strategist",
        nemesis: "Nemesis",
        verifier: "Verifier",
        done: "Complete",
        problem: "Problem",
      },
    },
  },
};

// What a chip says about one situation: the situation, how it ended, and the number that broke.
export function chipLabel(
  view: ViewMode,
  title: string,
  state: PictureState,
  value: string | null,
): string {
  const word = PICTURE[view].state[state];
  if (view === "plain") return `${title}: ${word}`;
  return `${title}: ${word}${value ? `, ${value}` : ""}`;
}

export function lessonFrom(view: ViewMode, world: string): string {
  return view === "plain"
    ? `Memory has a lesson from ${world} that fits this situation`
    : `Lesson from ${world}`;
}

export function recalledTitle(
  view: ViewMode,
  count: number,
  worlds: string[],
): string {
  const from = worlds.join(", ");
  if (view === "technical")
    return `${count} verified lessons recalled from ${from}`;
  return `Memory gave the Attacker ${count} ${count === 1 ? "lesson" : "lessons"} from ${from}`;
}

export function planTag(
  view: ViewMode,
  version: number,
): {
  text: string;
  title: string;
} {
  return view === "plain"
    ? {
        text: `Plan ${version}`,
        title: `The plan as it stands now: version ${version}`,
      }
    : { text: `v${version}`, title: `v${version}` };
}

export function roundLabel(
  view: ViewMode,
  round: number,
  rounds: number,
): string {
  return view === "plain"
    ? `Round ${round} of at most ${rounds}`
    : `Round ${round} of ${rounds}`;
}
