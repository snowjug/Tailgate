import type { Screen } from "../types";
import type { ViewMode } from "./view";

// The words of the frame around every screen: what each place is for, the badges that say what kind
// of run this is, the switch between the two views and the first-visit tour. Plain puts what a
// place is for first and keeps the product's own name as secondary text; Technical keeps the names
// the product has always used.

export interface PlaceWords {
  // The accessible name, the page title and what a command says.
  name: string;
  // The word under the dock's icon.
  short: string;
  // The product's own name for the place: secondary text in Plain, empty in Technical.
  brand: string;
  // One line on what the place is for, shown on a first visit in Plain.
  subtitle: string;
}

const PLACES: Record<ViewMode, Record<Screen, PlaceWords>> = {
  plain: {
    studio: {
      name: "Start",
      short: "Start",
      brand: "Decision Studio",
      subtitle: "Pick a situation and press Start.",
    },
    arena: {
      name: "Watch",
      short: "Watch",
      brand: "Simulation Arena",
      subtitle: "Watch your plan being attacked, one step at a time.",
    },
    battle: {
      name: "Results",
      short: "Results",
      brand: "Battle Room",
      subtitle: "What broke, what changed and what it means for you.",
    },
    vault: {
      name: "Memory",
      short: "Memory",
      brand: "Memory Vault",
      subtitle: "What the app has learned from the runs it has seen.",
    },
    lab: {
      name: "Does it work?",
      short: "Does it work?",
      brand: "Intelligence Lab",
      subtitle: "The tests we ran to check that Memory really helps.",
    },
  },
  technical: {
    studio: {
      name: "Decision Studio",
      short: "Studio",
      brand: "",
      subtitle: "",
    },
    arena: {
      name: "Simulation Arena",
      short: "Arena",
      brand: "",
      subtitle: "",
    },
    battle: { name: "Battle Room", short: "Battle", brand: "", subtitle: "" },
    vault: { name: "Memory Vault", short: "Vault", brand: "", subtitle: "" },
    lab: { name: "Intelligence Lab", short: "Lab", brand: "", subtitle: "" },
  },
};

export const placeWords = (view: ViewMode, id: Screen): PlaceWords =>
  PLACES[view][id];

// What the badges in the header and the run's header say. The sentence is the tooltip and the
// accessible description; the label is what a person reads at a glance.
export type Honesty = "scripted" | "recorded" | "live" | "real";

export interface BadgeWords {
  label: string;
  sentence: string;
}

const BADGES: Record<ViewMode, Record<Honesty, BadgeWords>> = {
  plain: {
    scripted: {
      label: "Fixed script",
      sentence:
        "A fixed script plays the Planner and the Attacker instead of AIs. The Referee is a real program. This shows how the app works, never that a plan got better.",
    },
    recorded: {
      label: "Recorded",
      sentence:
        "A saved run, played back. Nothing is worked out now, and nothing was made up.",
    },
    live: {
      label: "Live",
      sentence: "Running now. Every step is real.",
    },
    real: {
      label: "Real AI",
      sentence:
        "A real AI plays the Planner and the Attacker. The Referee is still a program that cannot be talked into a verdict.",
    },
  },
  technical: {
    scripted: {
      label: "Scripted",
      sentence:
        "Scripted agents with the real Verifier. Not model output, never evidence of improvement.",
    },
    recorded: {
      label: "Recorded",
      sentence:
        "A replay of committed records. Nothing here is computed now, and nothing was invented.",
    },
    live: {
      label: "Live",
      sentence: "Running now on this backend. Every step is a real event.",
    },
    real: {
      label: "Real model",
      sentence: "A real language model on the deterministic Verifier.",
    },
  },
};

export const badgeWords = (view: ViewMode, kind: Honesty): BadgeWords =>
  BADGES[view][kind];

// The tag beside the world badge: what kind of world every run happens in.
export interface SandboxWords {
  full: string;
  // On a mid-width screen, and the word on a phone.
  medium: string;
  short: string;
  sentence: string;
}

export const SANDBOX: Record<ViewMode, SandboxWords> = {
  plain: {
    full: "Practice world: nothing real is touched",
    medium: "Practice world",
    short: "Practice",
    sentence:
      "Everything runs on a computer model with simplified rules, so nothing real is touched. It shows how a kind of problem behaves, not a guarantee about your real system.",
  },
  technical: {
    full: "Synthetic sandbox",
    medium: "Synthetic sandbox",
    short: "Sandbox",
    sentence: "Synthetic sandbox",
  },
};

export interface SwitchWords {
  label: string;
  plain: string;
  technical: string;
  hint: string;
}

export const VIEW_SWITCH: SwitchWords = {
  label: "Words",
  plain: "Plain",
  technical: "Technical",
  hint: "Plain uses everyday words. Technical shows the builders' names, such as test ids.",
};

export interface TourStep {
  // The part of the page it points at: a data-tour attribute.
  target: string;
  title: string;
  body: string;
}

export const TOUR: TourStep[] = [
  {
    target: "situations",
    title: "Pick a situation",
    body: "Each card is a real-life problem: a flash sale, booking tickets, releasing software, moving money or shipping stock. Or describe your own.",
  },
  {
    target: "start",
    title: "Press Start",
    body: "A practice run begins. You will see your plan being attacked, one step at a time, with every step explained.",
  },
  {
    target: "example",
    title: "Not ready? Watch an example",
    body: "A short recording with the story told in words. It is free, and nothing is worked out while you watch.",
  },
  {
    target: "words",
    title: "Plain or Technical",
    body: "Plain uses everyday words. Technical shows the builders' names, such as test ids and the names of the players.",
  },
  {
    target: "places",
    title: "Where to look next",
    body: "Watch shows the run. Results shows what broke and what changed. Memory shows what was learned. Does it work? shows the evidence.",
  },
];

export const TOUR_COPY = {
  open: "Take a tour",
  next: "Next",
  back: "Back",
  skip: "Skip the tour",
  done: "Done",
  region: "A tour of the page",
  inviteRegion: "A tour is on offer",
  inviteTitle: "New here?",
  inviteBody: "A 30-second tour shows the five things worth knowing.",
  inviteShow: "Show me around",
  inviteNo: "No thanks",
};

// The frame's own sentences: the wordmark, the quick-actions palette, and why a command is off.
export interface ShellWords {
  wordmark: string;
  paletteOpen: string;
  palette: {
    label: string;
    search: string;
    placeholder: string;
    list: string;
    none: string;
  };
  command: {
    go: (name: string) => string;
    recorded: string;
    recordedReal: string;
    real: string;
    present: string;
  };
  blocked: {
    replay: string;
    offline: string;
    noKey: string;
    busy: string;
  };
}

const SHELL: Record<ViewMode, ShellWords> = {
  plain: {
    wordmark: "Tailgate. Go to the start page",
    paletteOpen: "Open quick actions",
    palette: {
      label: "Quick actions",
      search: "Search quick actions",
      placeholder: "Go to, start, watch",
      list: "Actions",
      none: "Nothing matches.",
    },
    command: {
      go: (name) => `Go to ${name}`,
      recorded: "Watch the recorded example",
      recordedReal: "Watch the recorded run of a real AI",
      real: "Start a run with a real AI",
      present: "Presentation mode",
    },
    blocked: {
      replay: "Live runs need the server.",
      offline: "The server is not reached.",
      noKey: "This server has no AI set up.",
      busy: "A run is in progress.",
    },
  },
  technical: {
    wordmark: "Tailgate. Go to the Decision Studio",
    paletteOpen: "Open the command palette",
    palette: {
      label: "Command palette",
      search: "Search commands",
      placeholder: "Go to, start, present",
      list: "Commands",
      none: "Nothing matches.",
    },
    command: {
      go: (name) => `Go to ${name}`,
      recorded: "Play the recorded story",
      recordedReal: "Play the recorded real-model run",
      real: "Start a real run",
      present: "Presenter mode",
    },
    blocked: {
      replay: "Live runs need the backend.",
      offline: "The backend is not reached.",
      noKey: "This server has no model key.",
      busy: "A run is in progress.",
    },
  },
};

export const shellWords = (view: ViewMode): ShellWords => SHELL[view];
