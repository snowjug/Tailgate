// The words of the Results screen (the Battle Room) in the Plain view: its empty states, the
// round-by-round story and the labels of the technical corner of each round. The sentences about a
// round itself are built from the run's record by lib/roundStory.ts.

export const BATTLE = {
  region: "Round by round",
  lead: "In each round the Attacker picks situations, the Referee tries them, and the Planner may change the plan.",
  round: (number: number): string => `Round ${number}`,
  resumed:
    "This round carried on after an interruption, from the saved record.",
  crowdTitle: "What the Crowd might say",
  crowdOff:
    "The Crowd was switched off for this run, to save requests to the AI.",
  technical: "Technical details",
  openFull: "Open every detail of this round",
  held: "Did not break the plan",
  broke: "Broke the plan",
  fixed: "Broke, then fixed by the change",
  stillBreaks: "Broke, and still breaks",
  running: "Being tried",
  planAttacked: "Plan that was attacked",
  situationIds: "Situations tried",
  running_now: {
    title: "The run is still going",
    text: "The result appears here when the last round is done. The story so far:",
  },
  empty: {
    title: "No results yet",
    text: "Results show up here as a run goes: what was attacked, what broke, and what changed.",
    hint: "Pick a situation on the Start page and press Start, or watch an example.",
    example: "Watch an example",
    start: "Go to Start",
  },
  preparing: {
    title: "The first round is starting",
    hint: "Each round fills in here as the Referee reports.",
  },
  watchAgain: "See the story again",
};
