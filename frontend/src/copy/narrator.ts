// The words of the controls around the narrator: the caption band, "The story so far", "Who's who"
// and the result card's buttons. The story itself is told by narrator/narrate.ts from the copy of
// each test, protection and event; these are only the labels of the things a visitor can press.

export const NARRATOR = {
  region: "What is happening",
  round: (round: number, rounds: number): string =>
    `Round ${round} of at most ${rounds}`,
  now: "Right now",
  why: "Why?",
  whyOpen: "Why? (the story pauses while you read)",
  hideWhy: "Hide the reason",
  next: "Next step",
  nextShort: "Next",
  back: "Back one step",
  backShort: "Back",
  pause: "Pause",
  play: "Play",
  skip: "Skip to the end",
  story: "The story so far",
  storyLines: (count: number): string =>
    `${count} ${count === 1 ? "step" : "steps"}`,
  storyEmpty: "The story starts when the run starts.",
  hideStory: "Hide the story",
  jump: "Go to this step",
  readAloud: "Read aloud",
  stopReading: "Stop reading",
  whoIs: "Who's who",
  whoIsTitle: "Who's who",
  whoIsLead:
    "These five take part. Only the Referee decides whether the plan broke.",
  close: "Close",
  waitingAI: "Waiting for the AI to answer. This usually takes a few seconds.",
  waitingLong:
    "The AI is taking longer than usual. The run carries on by itself when it answers.",
  waitingStart: "Getting the run ready.",
  noRun: "No run yet. Pick a situation and press Start, or watch an example.",
  aiNotes: "AI's notes",
  aiNotesLead: "An AI wrote this. It is a guess, and it was not tested.",
};

// The buttons in the Arena's top line.
export interface ArenaWords {
  scene: string;
  sceneTitle: string;
  inspect: string;
  inspectTitle: string;
  present: string;
  presentTitle: string;
  changes: string;
  report: string;
  viewGroup: string;
}

export const ARENA: Record<"plain" | "technical", ArenaWords> = {
  plain: {
    scene: "Picture",
    sceneTitle: "The picture of the run",
    inspect: "Look closer",
    inspectTitle: "Look closer at every step",
    present: "Present",
    presentTitle: "Presentation mode (P)",
    changes: "What changed",
    report: "Case report",
    viewGroup: "How to look at the run",
  },
  technical: {
    scene: "Scene",
    sceneTitle: "Scene",
    inspect: "Inspect",
    inspectTitle: "Inspect every node",
    present: "Present",
    presentTitle: "Present (P)",
    changes: "What changed",
    report: "Case report",
    viewGroup: "View",
  },
};

// The buttons under a finished run's result.
export const RESULT_ACTIONS = {
  story: "See the story again",
  changes: "See what changed",
  report: "Read the case report",
  compareOff: "Run it again with Memory off, to compare",
  compareOn: "Run it again with Memory on, to compare",
  own: "Try your own situation",
  other: "Try another situation",
  download: "Save the summary as a file",
  live: "Run it now",
  details: "See every round",
};

export const RESULT_LABELS = {
  region: "The result",
  tried: "What we tried",
  firstBroke: "What broke first",
  fixed: "What the plan now includes",
  fixedNote:
    "These protections were in the plan when the situations that broke it stopped breaking it. The run does not show which one did the work.",
  stillBreaks: "What still breaks",
  notTried: "What was not tried",
  learned: "What was learned",
  limits: "The limits",
  nextSteps: "What to do next",
  noProtections:
    "No protections were added: the plan did not break as it was written.",
  nothingBreaks: "Nothing still breaks.",
  everyTried: "Every situation on the list was tried.",
  inRealLife: "In real life this could mean",
  example: "an example, not a prediction",
  moreOpen: "Read the whole result",
  moreClose: "Show less",
  verdictHelp:
    "How this is decided: we look at the final check of every situation we tried. If none still breaks the plan, nothing breaks it. If most no longer break it, the plan still breaks in a few. Otherwise it needs more work. The run number and date are under Technical details.",
  howDecided: "How is this decided?",
  eachDoes: "What each one does",
};
