import type { AnalysisSource, Confidence, Fit, Provider } from "../types";
import type { ViewMode } from "./view";

// The words of your own case: the text box, the questions, the card before any run, the Case report
// and its file. Plain says everything in everyday language. Technical keeps the names this page has
// always used (PROVED, MAPPED and HYPOTHETICAL, the analyst, the simulators, the ids), word for word.
// A record has a Technical side where the Plain and Technical screens share one component; a record
// of Plain words only belongs to a screen that has its own Technical rendering, kept as it was.
// What an AI or a fixed script wrote about a visitor's case is never typed here: it comes from the
// data, and the page puts it in an element marked data-ai-notes under a label that says who wrote it.

const number = (value: number): string => value.toLocaleString("en-US");
const plural = (count: number, one: string, many: string): string =>
  count === 1 ? one : many;

// -- The three kinds of statement --------------------------------------------------------------------

export type Level = "proved" | "mapped" | "hypothetical";
// Who wrote a statement that was not tested: an AI, or the fixed script of a scripted run.
export type Author = "ai" | "script";

export interface LevelWords {
  // What a statement of this kind is called.
  word: string;
  // The same label on the card, before anything has run.
  ahead: string;
  meaning: string;
  // What the label means before anything has run, when that is not what it means afterwards.
  aheadMeaning?: string;
}

export const LEVEL_COPY: Record<ViewMode, Record<Level, LevelWords>> = {
  plain: {
    proved: {
      word: "We tested this",
      ahead: "We will test this",
      meaning:
        "The Referee ran it on a practice world, and the numbers come from that run.",
      aheadMeaning:
        "The Referee will run it on a practice world, and the numbers will come from that run.",
    },
    mapped: {
      word: "We compared it with a similar situation",
      ahead: "We will compare it with a similar situation",
      meaning:
        "Your case matches a kind of problem we tested in the nearest practice world. This shows how that kind of problem behaves there, not how your system behaves.",
      aheadMeaning:
        "Your case matches a kind of problem we can test in the nearest practice world. The run will show how that kind of problem behaves there, not how your system behaves.",
    },
    hypothetical: {
      word: "An AI's guess, not tested",
      ahead: "An AI's guess, not tested",
      meaning:
        "An AI wrote this, and it was not tested. It has no numbers, and Memory never saves it.",
    },
  },
  technical: {
    proved: {
      word: "PROVED",
      ahead: "PROVED",
      meaning:
        "The Verifier executed it in a simulator; the numbers come from that execution.",
    },
    mapped: {
      word: "MAPPED",
      ahead: "MAPPED",
      meaning:
        "The case's failure class matches one proved in the closest simulator: it shows how that class behaves there, not how your system behaves.",
    },
    hypothetical: {
      word: "HYPOTHETICAL",
      ahead: "HYPOTHETICAL",
      meaning:
        "Model reasoning that was not executed. It carries no numbers and is never stored in memory.",
    },
  },
};

// A run played by a fixed script has no AI: what it supposes is the script's line, and says so.
export const SCRIPT_GUESS: LevelWords = {
  word: "A script's guess, not tested",
  ahead: "A script's guess, not tested",
  meaning:
    "A fixed script wrote this, and it was not tested. It has no numbers, and Memory never saves it.",
};

export function levelWords(
  view: ViewMode,
  level: Level,
  author: Author = "ai",
): LevelWords {
  return view === "plain" && level === "hypothetical" && author === "script"
    ? SCRIPT_GUESS
    : LEVEL_COPY[view][level];
}

// -- How close a match -------------------------------------------------------------------------------

export interface FitWords {
  word: string;
  meaning: string;
}

export const FIT_COPY: Record<ViewMode, Record<Fit, FitWords>> = {
  plain: {
    strong: {
      word: "A close match",
      meaning:
        "The practice world is much like your case, and every kind of problem we found has a test in it.",
    },
    partial: {
      word: "A partial match",
      meaning:
        "The practice world is only partly like your case, or some kinds of problem we found have no test in it.",
    },
    weak: {
      word: "A loose match",
      meaning:
        "The practice world is not much like your case, or few of the kinds of problem we found have a test in it.",
    },
  },
  technical: {
    strong: {
      word: "strong",
      meaning:
        "Every failure class named for your case has a test in this world.",
    },
    partial: {
      word: "partial",
      meaning:
        "At least half of the failure classes named for your case have a test here.",
    },
    weak: {
      word: "weak",
      meaning:
        "Few or none of the failure classes named for your case have a test here.",
    },
  },
};

export const MATCH = {
  heading: "How close a match is the nearest practice world?",
  world: "The nearest practice world is",
  // No kind of problem has a test there, so the whole world runs.
  closestOnly:
    "None of the kinds of problem we found has a test in this practice world, so every test of the world runs.",
  noKinds:
    "We could not name a kind of problem from your text, so every test of the world runs.",
  weak: "No practice world fits well. The run tries the nearest one. It shows how that world's kinds of problem behave there, not how your system behaves.",
  whyOpen: "Why this match?",
  // The tests speak in the world's words, which are not the case's.
  worldsWords:
    "The tests use the words of that world, not yours. Read each one as the nearest thing in your case.",
  aiWorld: "Why the AI chose this world",
  lowered: (said: string, covered: number, named: number): string =>
    `The AI said the match was ${said}. We lowered it, because only ${number(covered)} of ${number(named)} ${plural(named, "kind", "kinds")} of problem ${plural(covered, "has", "have")} a test here.`,
  // The same without counting, for the report and its file.
  loweredWords: (said: string): string =>
    `The AI said the match was ${said}. We lowered it, because not every kind of problem has a test here.`,
  counts: (covered: number, named: number): string =>
    `${number(covered)} of the ${number(named)} ${plural(named, "kind", "kinds")} of problem we found ${plural(covered, "has", "have")} a test here.`,
};

// -- The six kinds of problem a case can name --------------------------------------------------------

export interface KindWords {
  name: string;
  meaning: string;
}

// The closed set an analysis chooses from: each has a name and one sentence on what it means.
export const KIND_COPY: Record<string, KindWords> = {
  "capacity-overload": {
    name: "Too much demand at once",
    meaning:
      "More people arrive at once than the system can serve, so requests time out and people try again.",
  },
  "async-payment-after-reservation-expiry": {
    name: "A payment arrives after the hold ran out",
    meaning:
      "A payment is confirmed after the hold on the item ran out, and the item went to someone else.",
  },
  "duplicate-event": {
    name: "The same message arrives twice",
    meaning:
      "The same message or request arrives more than once, and it is acted on each time.",
  },
  "concurrent-allocation": {
    name: "Two people claim the same thing at once",
    meaning:
      "Several people claim one item at the same moment, and more than one of them wins.",
  },
  "payment-without-resource": {
    name: "Money is taken but nothing is delivered",
    meaning:
      "Money moves, but the thing paid for is not delivered or recorded, and nothing puts it right.",
  },
  race: {
    name: "Two actions collide",
    meaning:
      "Actions like a cancel and a new booking happen almost together. They land in the wrong order, and the facts do not add up.",
  },
};

// How sure the analysis was of a kind of problem; Technical shows the word the server sent.
export const CONFIDENCE_COPY: Record<Confidence, string> = {
  low: "The AI is not very sure",
  medium: "The AI is fairly sure",
  high: "The AI is very sure",
};

// -- The text box ------------------------------------------------------------------------------------

export interface ComposerWords {
  formLabel: string;
  textLabel: string;
  // Under the label: what to write, and what happens next.
  help: string;
  exampleLabel: string;
  example: string;
  placeholder: string;
  whoLabel: string;
  script: string;
  ai: string;
  scriptHelp: string;
  aiHelp: string;
  noAi: string;
  submit: string;
  reading: string;
  readingAi: string;
  readingScript: string;
  slow: string;
}

export const COMPOSER: Record<ViewMode, ComposerWords> = {
  plain: {
    formLabel: "Your own situation",
    textLabel: "Describe your situation and what worries you",
    help: "Write a few sentences about how your system works and what could go wrong. We read it once. Then you see what we will check, before anything runs.",
    exampleLabel: "For example",
    example:
      "A hospital bed system where two nurses can give the last free bed to two patients at the same moment.",
    placeholder:
      "Type here, for example: two nurses give the last free bed to two patients at once.",
    whoLabel: "Who reads your case?",
    script: "Fixed script",
    ai: "Real AI",
    scriptHelp:
      "A fixed script looks for keywords in your text. No AI is used, and it is free.",
    aiHelp:
      "A real AI reads your whole text, not just keywords. It uses the shared AI allowance.",
    noAi: "No AI is set up on this server, so a fixed script reads your case. It looks for keywords in your text.",
    submit: "Read my case",
    reading: "Reading…",
    readingAi: "The AI is reading your case. This usually takes a few seconds.",
    readingScript: "Reading your case. This takes a moment.",
    slow: "The AI is taking longer than usual. It can take up to a minute, and your text is safe.",
  },
  technical: {
    formLabel: "Your own case",
    textLabel: "Describe your system and what worries you",
    help: "",
    exampleLabel: "",
    example: "",
    placeholder:
      "A hospital bed reservation system where two nurses can assign the last free bed at the same moment…",
    whoLabel: "Agents",
    script: "Scripted",
    ai: "Real model",
    scriptHelp: "",
    aiHelp: "",
    noAi: "",
    submit: "Analyze my case",
    reading: "Reading",
    readingAi: "Reading your case…",
    readingScript: "Reading your case…",
    slow: "Still reading: a model can take up to a minute.",
  },
};

export const limitsLine = (view: ViewMode, min: number, max: number): string =>
  view === "plain"
    ? `Write at least ${number(min)} characters. You can write up to ${number(max)}.`
    : "";

export const countLine = (
  view: ViewMode,
  length: number,
  max: number,
): string =>
  view === "plain"
    ? `${number(length)} of ${number(max)} characters`
    : `${length} / ${max}`;

// What is wrong with the length of the text, and what to do about it.
export function lengthProblem(
  view: ViewMode,
  length: number,
  min: number,
  max: number,
): string {
  if (length < min) {
    const more = min - length;
    return view === "plain"
      ? `Add at least ${number(more)} more ${plural(more, "character", "characters")}.`
      : `${more} more characters, at least ${min}.`;
  }
  if (length > max) {
    const over = length - max;
    return view === "plain"
      ? `${number(over)} ${plural(over, "character is", "characters are")} over the limit. Please shorten your text.`
      : `${over} characters too many, at most ${max}.`;
  }
  return "";
}

// Where the text goes, said next to the button. A visitor's own words never reach Memory.
export function privacyLine(
  view: ViewMode,
  provider: Provider,
  days: number | undefined,
): string {
  if (view === "technical") {
    const sentTo =
      provider === "scripted"
        ? `The case stays on this server${days ? ` and is kept ${days} days` : ""}`
        : `The case is sent to ${provider === "gemini" ? "Google Gemini" : "Groq"}${days ? ` and kept ${days} days` : ""}`;
    return `${sentTo}, and Hindsight stores only verified lessons, never the text.`;
  }
  const sentTo =
    provider === "scripted"
      ? `Your text stays on this server${days ? ` and is kept for ${days} days` : ""}.`
      : `Your text is sent to an AI service${provider === "gemini" ? " run by Google" : ""}${days ? `, and kept for ${days} days` : ""}.`;
  return `${sentTo} Memory keeps only lessons the Referee proved, never your text.`;
}

// -- Why the text could not be read ------------------------------------------------------------------

export type ProblemKind =
  "wait" | "limit" | "switch" | "expired" | "offline" | "text" | "other";

export interface ProblemWords {
  // What is gone, when something is. Empty when nothing is.
  gone: string;
  // The one thing to do next, as the label of a button.
  action: string;
}

export const PROBLEM_COPY: Record<ProblemKind, ProblemWords> = {
  wait: { gone: "", action: "Try again" },
  limit: { gone: "", action: "Pick a ready-made situation instead" },
  switch: { gone: "", action: "Use the fixed script instead" },
  expired: {
    gone: "The old reading ran out, so its questions and answers are gone.",
    action: "Read my case again",
  },
  offline: { gone: "", action: "Try again" },
  text: { gone: "", action: "Edit my text" },
  other: { gone: "", action: "Try again" },
};

// Whether anything was lost, said once: what the page's own account of the refusal (`said`) already
// says is left out, so a visitor never reads "Nothing was lost." twice in one panel.
export function lostLine(kind: ProblemKind, said: string): string {
  const { gone } = PROBLEM_COPY[kind];
  const nothing = gone === "" && !/nothing was lost/i.test(said);
  const kept = !/still in the box/i.test(said);
  return [
    nothing ? "Nothing was lost." : "",
    kept ? "Your text is still in the box." : "",
    gone,
  ]
    .filter(Boolean)
    .join(" ");
}

// -- Who read the case -------------------------------------------------------------------------------

export interface SourceWords {
  label: string;
  sentence: string;
}

export const SOURCE_COPY: Record<
  ViewMode,
  Record<AnalysisSource, SourceWords>
> = {
  plain: {
    model: {
      label: "Read by an AI",
      sentence: "An AI read your case. Its words are labelled as its own.",
    },
    scripted: {
      label: "Read by a fixed script",
      sentence:
        "A fixed list of keywords read your case. No AI was used, so nothing here is an AI's guess.",
    },
    fallback: {
      label: "Fixed script, not an AI",
      sentence:
        "The AI could not give a usable answer, so a fixed list of keywords read your case instead.",
    },
  },
  technical: {
    model: { label: "Model-written", sentence: "" },
    scripted: { label: "Scripted", sentence: "" },
    fallback: { label: "Keyword fallback", sentence: "" },
  },
};

// Why a fixed list read the case when an AI was meant to: the server's reason, in everyday words.
export type FallbackReason = "slow" | "paused" | "invalid" | "other";

export const FALLBACK_COPY: Record<FallbackReason, string> = {
  slow: "The AI could not be reached in time, so a fixed keyword list read your case instead.",
  paused:
    "The AI's request limit was reached just now, so a fixed keyword list read your case instead.",
  invalid:
    "The AI's answer did not pass our checks, so a fixed keyword list read your case instead.",
  other:
    "The AI could not answer, so a fixed keyword list read your case instead.",
};

// A line the fixed keyword list always writes, in the server's own builders' words, said in everyday
// words. The test of this file reads the server's list, so a line that changes cannot go unnoticed.
export const KEYWORD_LINES: Record<string, string> = {
  "People, process and security: only failure classes of the catalog are tested.":
    "People, process and security. We only test the kinds of problem in our list.",
};

// Over text that was not written by this page: who wrote it, and that it was not tested.
export const NOTES: Record<"ai" | "script" | "keywords", string> = {
  ai: "An AI wrote this. It is a guess, and it was not tested.",
  script: "A fixed script wrote this. It is a guess, and it was not tested.",
  keywords: "From the fixed keyword list. Nothing here is an AI's guess.",
};

// The same, as the short label that heads one line.
export const NOTE_TAGS: Record<"ai" | "script" | "keywords", string> = {
  ai: "An AI's guess, not tested",
  script: "A script's guess, not tested",
  keywords: "From the fixed keyword list",
};

// -- The questions -----------------------------------------------------------------------------------

export interface QuestionsWords {
  lead: string;
  // What an answer does, said so that it is not taken for more.
  effect: string;
  asker: Record<AnalysisSource, string>;
}

export const QUESTIONS: Record<ViewMode, QuestionsWords> = {
  plain: {
    lead: "Every question is optional, and we ask them only once. Nothing is looked up on the web.",
    effect:
      "Your answers are added to your case and shown in the report. They do not change which situations are tried.",
    asker: {
      model: "An AI read your case and wrote these questions.",
      scripted: "A fixed keyword list picked these questions.",
      fallback: "A fixed keyword list picked these questions.",
    },
  },
  technical: {
    lead: "The questions are asked once, and every answer is optional. Nothing is searched on the web.",
    effect: "",
    asker: { model: "", scripted: "", fallback: "" },
  },
};

// -- The card before any run -------------------------------------------------------------------------

export const CARD = {
  label: "Your case, before anything runs",
  heading: "Here is how we read your case",
  lead: (button: string): string =>
    `Nothing has run yet. Look at what we will check, then press “${button}”.`,
  // Over the restatement, by who wrote it.
  restatement: {
    model: "Your case, in the AI's words",
    scripted: "Your case, in your own words",
    fallback: "Your case, in your own words",
  } satisfies Record<AnalysisSource, string>,
  notRight: "Not what you meant? Change your text and read it again.",
  checkHeading: "What we will check",
  checkIntro: (count: number): string =>
    `We will try ${number(count)} ${plural(count, "situation", "situations")} on a practice world. That is a computer model with simplified rules, so nothing real is touched.`,
  noSituations: "No situation was picked for this case.",
  rule: "The rule",
  kindsHeading: "Why these situations",
  testedBy: "We will test it with",
  noTest: "We have no test for this in this practice world.",
  cannotHeading: "What we cannot check",
  noTestHere: (kind: string): string =>
    `We have no test for “${kind}” in this practice world.`,
  unknowns: "Things we could not tell from your text",
  cannotTest: "Things that cannot be tested here",
  never:
    "We never touch your real system. Everything runs on a practice world with simplified rules.",
  nothingListed: "Nothing else was listed.",
  answers: (count: number): string =>
    count
      ? `${number(count)} ${plural(count, "answer", "answers")} will be added to your case.`
      : "No answers will be added to your case.",
  start: "Check my case",
  startWeak: "Check it in the nearest practice world anyway",
  startNote: "You will watch the run, one step at a time.",
  edit: "Change my text",
  pick: "Pick a ready-made situation instead",
  memoryHeading: "Memory",
  memoryNote:
    "Memory is a notebook of lessons the Referee proved. Turn it on, turn it off, or run both and compare.",
  noMemory: "Memory is not set up on this server.",
};

// What the run costs, in the units the server measured.
export function costLine(
  view: ViewMode,
  provider: Provider,
  readingRequests: number,
  each: number,
): string {
  if (view === "technical") {
    if (provider === "scripted")
      return "No model requests: the scripted agents are free. Both runs it twice.";
    const read = readingRequests
      ? `Reading your case took ${readingRequests} request${readingRequests === 1 ? "" : "s"}. `
      : "";
    return `${read}The run takes up to about ${each} more; Both costs double.`;
  }
  if (provider === "scripted")
    return "A fixed script plays, so no AI requests are used. Comparing runs your case twice.";
  const read = readingRequests
    ? `Reading your case used ${number(readingRequests)} AI ${plural(readingRequests, "request", "requests")}. `
    : "";
  return `${read}The run uses up to about ${number(each)} more. Comparing uses twice as many.`;
}

// -- The numbers a visitor may state -----------------------------------------------------------------

export interface AssumptionsWords {
  heading: string;
  note: string;
  default: string;
  suggested: string;
  visitor: string;
}

export const ASSUMPTIONS: Record<ViewMode, AssumptionsWords> = {
  plain: {
    heading: "The numbers we assumed",
    note: "These are the numbers the practice world will use. Type your own to change one, or leave a box empty to keep the practice world's number. They are your assumptions, not measurements of your system. The report lists each one you set.",
    default: "The practice world's own number",
    suggested: "Suggested by the AI from your text",
    visitor: "Set by you",
  },
  technical: {
    heading: "Assumptions you can change",
    note: "Each number you state is run as stated, inside the range shown, and the report says so next to the result. Leave a box empty to keep the simulator's own default.",
    default: "Default",
    suggested: "Suggested from your case",
    visitor: "Set by you",
  },
};

export interface KnobWords {
  label: string;
  unit: string;
  meaning: string;
  // How a result names the number: "12 at once".
  phrase: (value: string) => string;
}

// The five numbers a case may restate (tailgate/verifier/knobs.py), by their ids.
export const KNOB_COPY: Record<string, KnobWords> = {
  load_multiplier: {
    label: "How busy it gets",
    unit: "times the usual rush",
    meaning:
      "How many payments arrive in the rush, compared with the usual number.",
    phrase: (value) => `${value} times the usual rush`,
  },
  workers: {
    label: "Payment workers",
    unit: "workers",
    meaning:
      "How many payments the payment service can handle at once, before any protection is added.",
    phrase: (value) => `${value} payment workers`,
  },
  confirmation_ratio: {
    label: "How late a payment confirms",
    unit: "times as long as the hold lasts",
    meaning:
      "How long a payment takes to confirm, compared with how long the hold lasts. Below 1 it confirms in time, and this problem cannot happen.",
    phrase: (value) => `a payment that confirms after ${value} times the hold`,
  },
  redeliveries: {
    label: "How often a message repeats",
    unit: "repeats",
    meaning:
      "How many times the payment service sends the same confirmation again.",
    phrase: (value) => `${value} repeats of the same message`,
  },
  concurrency: {
    label: "How many act at once",
    unit: "at once",
    meaning:
      "How many customers, releases or workers go for the same thing at the same moment.",
    phrase: (value) => `${value} at once`,
  },
};

export const KNOB_PROBLEMS = {
  notNumber: "Write a plain number, like 1000 or 1.5.",
  whole: "Use a whole number, with no decimal point.",
  range: (min: string, max: string): string =>
    `Use a number from ${min} to ${max}.`,
};

export const KNOB_FACTS = {
  fixed: (value: string): string =>
    `The practice world's own number is ${value}.`,
  drawn: (range: string): string =>
    `The practice world picks its own number each time, from ${range}.`,
  drawnNoRange: "The practice world picks its own number each time.",
  allowed: (min: string, max: string, whole: boolean): string =>
    `Allowed: ${min} to ${max}${whole ? ", whole numbers only" : ""}.`,
  usedBy: "Used by",
  aiReason: "Why the AI suggested it",
};

// -- The report --------------------------------------------------------------------------------------

export const REPORT = {
  title: "Case report",
  provisional:
    "This run has not finished. The report shows what the Referee has found so far.",
  keyHeading: "How to read this report",
  yourCase: "Your case",
  yourAnswers: "Your answers",
  checkedHeading: "What was checked",
  worldIs: "We tried your case in the nearest practice world",
  testedWith: "We tested it with",
  noTestThere: "We have no test for this in that practice world.",
  kindsLead: "The kinds of problem we looked for",
  heldHeading: "What held and what broke",
  nothingPlanned: "No situation was planned for this run.",
  meansHeading: "What it means for your case",
  guessHeading: {
    ai: "What an AI guessed",
    script: "What a fixed script said",
  } satisfies Record<Author, string>,
  guessIntro: {
    ai: "An AI wrote these lines. None of them was tested, and their numbers are removed. The only numbers in this report come from the Referee.",
    script:
      "A fixed script wrote these lines. None of them was tested, and their numbers are removed. The only numbers in this report come from the Referee.",
  } satisfies Record<Author, string>,
  noGuess: "Nothing of this kind was written in this run.",
  cannotHeading: "What we could not check",
  notRun: "Tests of this world that are not part of your case did not run",
  numbersHeading: "The numbers we used",
  numbersNone:
    "You did not change any numbers. The practice world used its own.",
  numbersIntro:
    "You set these numbers. The practice world used them as you set them. Every other number is the practice world's own.",
  nextHeading: "What to do next",
  aboutHeading: "About this report",
  technical: "Technical details",
  // Who read the case and who played, said in words.
  readBy: "Read by",
  played: {
    scripted: "A fixed script played the Planner and the Attacker.",
    real: "A real AI played the Planner and the Attacker.",
  },
  memory: {
    on: "Memory was on for this run.",
    off: "Memory was off for this run.",
  },
};

export type Outcome = "fixed" | "unresolved" | "held" | "not-run";

export const OUTCOME_COPY: Record<Outcome, string> = {
  held: "Held the first time it ran.",
  fixed: "Broke at first, and held in the final check.",
  unresolved: "Broke, and still breaks in the final check.",
  "not-run": "Planned, but it has not run yet.",
};

export const MEASURES = {
  broke: "What broke",
  should: "It should be",
  atFirst: "At first",
  atTheEnd: "In the final check",
  triedWith: "Tried with",
  then: "then",
  same: "the same in the final check",
};

// "with no protections", "with A and B": a plan, in words. A long plan is not listed here: the
// report lists every protection under "What to do next".
export function planPhrase(names: string[]): string {
  if (names.length === 0) return "with no protections";
  if (names.length > 3) return "with several protections";
  const last = names[names.length - 1];
  return `with ${names.length === 1 ? last : `${names.slice(0, -1).join(", ")} and ${last}`}`;
}

export const NEXT = {
  held: (passed: number, total: number): string =>
    `With the final plan, ${number(passed)} of ${number(total)} ${plural(total, "situation", "situations")} held in the final check.`,
  stillBreaks: (titles: string): string => `Still breaking: ${titles}.`,
  oneAtATime:
    "The Referee tried each situation against the whole plan, not one protection at a time. So this shows the plan holds, not which protection did the work.",
  intro:
    "The final plan used these protections. Check each one against your real system, which may differ from the practice world.",
  none: "The run added no protection.",
  added: (round: number): string => `Added in round ${round}`,
  after: (titles: string): string => `after ${titles} broke`,
};

// The one sentence the report says about what its world is, so nothing in it is read as a guarantee.
export const SCOPE =
  "This is a practice world with simplified rules. It shows how this kind of problem behaves. It is not a guarantee about your real system.";

export function comparedLine(
  world: string,
  fit: string,
  classes: number,
  stated: boolean,
): string {
  const kinds =
    classes === 1
      ? "that kind of problem behaves"
      : "those kinds of problem behave";
  return `We compared your case with a similar situation: ${world}, which is ${fit}. The Referee tested how ${kinds} there. This does not show how your system behaves.${stated ? " The numbers you set were used as you set them. They are your assumptions, not measurements of your system." : ""}`;
}

export const NOTHING_COMPARED =
  "Nothing was tested in this run, so there is nothing to compare.";

// -- The header over a run, the sheet and the file ---------------------------------------------------

export const BANNER = {
  title: "Your own case",
  world: (world: string, fit: string): string =>
    `We tested it in the nearest practice world: ${world}. It is ${fit}.`,
  numbers: (phrases: string): string => ` Numbers you set: ${phrases}.`,
};

export interface SheetWords {
  download: string;
  copy: string;
  copied: string;
  copyFailed: string;
}

export const SHEET: Record<ViewMode, SheetWords> = {
  plain: {
    download: "Download the report",
    copy: "Copy the report",
    copied: "Copied to the clipboard",
    copyFailed: "The browser did not allow copying",
  },
  technical: {
    download: "Download Markdown",
    copy: "Copy Markdown",
    copied: "Copied",
    copyFailed: "Copy failed",
  },
};

export const FILE = {
  provisional:
    "_This run had not finished when the report was saved. It shows what the Referee had found by then._",
  technicalLead:
    "The names, ids and numbers behind this report, as the technical version of the report prints them.",
};
