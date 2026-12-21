import { fill } from "./template";
import type { ViewMode } from "./view";

// What Memory did in a run, in words: the chip beside a run's name, the Memory block of the Results
// screen and the comparison of two runs, one with Memory and one without. Plain speaks to someone
// who has never written code, and says "matched" for an overlap the Referee's own data shows, never
// that a lesson caused anything. Technical keeps the names these screens have always used.

export interface StateFacts {
  on: boolean;
  finished: boolean;
  // Distinct earlier lessons found; null while Memory has not looked yet.
  recalled: number | null;
  stored: number;
  // A visitor's run on a site that only lets visitors read the shared notebook.
  readOnlySite: boolean;
}

export type ReasonKey =
  | "recallFailed"
  | "emptyBank"
  | "ownNumbers"
  | "readOnly"
  | "callFailed"
  | "nothingProven"
  | "runFailed";

export interface PairWords {
  title: string;
  tag: string;
  off: string;
  on: string;
  // How each run is named inside a sentence.
  sides: { off: string; on: string };
  caption: string;
  group: string;
  rows: Record<
    | "failures"
    | "checks"
    | "rounds"
    | "requests"
    | "recalled"
    | "stored"
    | "plan",
    string
  >;
  none: string;
  requests: { resumed: string; script: string; notCounted: string };
  waiting: string;
  failed: string;
  interrupted: string;
  notAlike: string;
  headline: {
    notAlike: string;
    fewer: string;
    worse: string;
    bothFailing: string;
    bothPass: string;
    identical: string;
  };
  detail: {
    fewerRounds: string;
    moreRounds: string;
    fewerRequests: string;
    moreRequests: string;
  };
  phase: Record<
    | "queued"
    | "running"
    | "completed"
    | "failed"
    | "interrupted"
    | "notStarted",
    string
  >;
  where: string;
  lab: string;
  // Plain only: a few more sentences on how the numbers are worked out.
  how: { summary: string; body: string[] } | null;
}

export const MEMORY = {
  plain: {
    heading: "Memory",
    state: {
      off: "Memory was off, so nothing was looked up or saved.",
      looking: "Memory is looking in its notebook.",
      readOnly:
        "Memory was on, but this site only lets visitors read the shared notebook, so nothing new was saved.",
      readOnlyLive:
        "Memory is on, but this site only lets visitors read the shared notebook, so nothing new will be saved.",
      found: "Memory found {n} earlier {n|lesson|lessons}",
      foundNone: "Memory found no earlier lessons",
      saved: "saved {m} new {m|one|ones}",
      savedSoFar: "has saved {m} new {m|one|ones} so far",
      savedNone: "saved nothing new",
      recorded: "Recorded: {sentence}",
    },
    reasons: {
      recallFailed: "the lookup failed, and the run recorded the problem",
      emptyBank: "its notebook had nothing for this situation",
      ownNumbers:
        "you changed the numbers, and Memory only saves a lesson the Referee can prove with the standard numbers",
      readOnly:
        "this site does not save lessons for visitors without a notebook of their own",
      callFailed:
        "Memory's notebook did not answer, and the run recorded the problem",
      nothingProven: "no failure was proved, so there was nothing to save",
      runFailed: "the run failed before anything was saved",
    },
    summary: {
      helped:
        "Memory helped here: {n} earlier {n|lesson|lessons} matched this plan.",
      helpedLive:
        "So far, {n} earlier {n|lesson matches|lessons match} this plan.",
      none: "Memory had {n} earlier {n|lesson|lessons}, but {n|it did not match|none of them matched} this plan.",
      noneLive:
        "Memory has {n} earlier {n|lesson|lessons}. So far, {n|it does not match|none of them match} this plan.",
      unknown:
        "Memory had {n} earlier {n|lesson|lessons}, but this run's record does not say whether {n|it matches|any of them match} the plan.",
      foundNone: "Memory found no earlier lessons.",
      foundNoneWhy: "Memory found no earlier lessons: {why}.",
      note: "“Matched” means the lesson and this plan share a protection. It does not show that the lesson changed the result.",
    },
    list: {
      more: "See each lesson",
      foundTitle: "Earlier lessons Memory found",
      different:
        "{n} {n|lesson|lessons} found; the same few were saved more than once, so {m} different {m|one|ones}.",
      from: "From the situation “{world}”.",
      proved: "The Referee proved this problem in {n} earlier {n|run|runs}.",
      matchPlan: "This run's plan includes the same protections:",
      matchTried: "The Referee tried the same kind of situation:",
      matchNone: "No situation of this kind was tried in this run.",
      unknown: "A lesson Memory kept from an earlier run.",
      savedTitle: "Lessons this run saved",
      savedCount:
        "{n} new {n|lesson was|lessons were} saved when the run ended.",
      savedLater: "Lessons the Referee proves are saved when the run ends.",
      savedNone: "Nothing new was saved: {why}.",
      savedNoneBare: "Nothing new was saved.",
      savedItem: "Saved: {title}",
      fixed: "Saved with a fix that was checked.",
      unfixed: "Saved without a fix.",
      details: "Technical details",
      aiLead:
        "The lesson sentences below are its guesses, and they were not tested.",
      aiLabel: "An AI wrote this",
      aiNote: "It is a guess, and it was not tested.",
    },
    skeleton: {
      block: "Getting what Memory did in this run.",
      pair: "Getting the comparison of the two runs.",
    },
    pair: {
      title: "With and without Memory",
      tag: "One comparison, not a full test",
      off: "Without Memory",
      on: "With Memory",
      sides: { off: "The run without Memory", on: "The run with Memory" },
      caption: "The two runs of the same decision, side by side",
      group: "Choose a run to look at",
      rows: {
        failures: "Situations that broke the plan",
        checks: "Situations that did not break the plan at the end",
        rounds: "Rounds played",
        requests: "AI requests used",
        recalled: "Earlier lessons found",
        stored: "New lessons saved",
        plan: "Protections only in this plan",
      },
      none: "none",
      requests: {
        resumed: "not counted (the run was resumed)",
        script: "none (fixed script)",
        notCounted: "not counted",
      },
      waiting: "Both runs have to finish before they can be compared.",
      failed: "{name} failed, so there is nothing to compare.",
      interrupted: "{name} stopped early. Carry it on to compare the two.",
      notAlike:
        "The two runs did not try the same situations, so they cannot be compared fairly.",
      headline: {
        notAlike:
          "In this one comparison, {onHeld} of {onTotal} situations did not break the plan with Memory, and {offHeld} of {offTotal} did not without it.",
        fewer:
          "In this one comparison, fewer situations still broke with Memory: {on} against {off} without it.",
        worse:
          "In this one comparison, Memory did worse: {on} {on|situation|situations} still broke, against {off} without it.",
        bothFailing:
          "In this one comparison, both runs ended with {n} {n|situation|situations} still breaking.",
        bothPass:
          "In this one comparison, no situation broke the plan at the end of either run.",
        identical:
          "In this one comparison, there was no difference: the same situations broke, as many ended without breaking the plan, and the rounds and plan matched.",
      },
      detail: {
        fewerRounds:
          "With Memory, the run needed fewer rounds: {on} against {off}.",
        moreRounds:
          "With Memory, the run needed more rounds: {on} against {off}.",
        fewerRequests:
          "With Memory, the run used fewer AI requests: {on} against {off}.",
        moreRequests:
          "With Memory, the run used more AI requests: {on} against {off}.",
      },
      phase: {
        queued: "waiting to start",
        running: "running",
        completed: "finished",
        failed: "failed",
        interrupted: "stopped early",
        notStarted: "not started",
      },
      where: "Without Memory: {off}. With Memory: {on}.",
      lab: "See how we tested this more carefully",
      how: {
        summary: "How is this worked out?",
        body: [
          "Both runs start from the same decision. One has Memory switched off, and the other has it on.",
          "Every number comes from the run itself or from the Referee, a program that cannot be talked into a verdict.",
          "Two runs are only one example. They do not show that Memory always helps, or why the runs differ.",
        ],
      },
    } satisfies PairWords,
  },
  technical: {
    heading: "Memory",
    state: {
      off: "Memory OFF, nothing recalled",
      on: "Memory ON",
      onReadOnly: "Memory ON, read-only here",
      recalling: "recalling",
      recalledNone: "nothing recalled",
      recalled: "recalled {n}",
      stored: "stored {m}",
      storedNone: "nothing stored",
      recorded: "Recorded with {words}",
    },
    reasons: {
      recallFailed: "the recall failed, which the run's errors list",
      emptyBank: "the bank returned no lessons for this decision",
      ownNumbers:
        "this run used your assumptions, and a lesson is stored only from a result the Verifier reproduces at its own defaults",
      readOnly:
        "this site stores nothing for visitors without a memory of their own",
      callFailed: "a memory call failed, which the run's errors list",
      nothingProven: "no failure was proven",
      runFailed: "the run failed before it stored anything",
    },
    block: {
      off: "Memory was off for this run: nothing recalled, nothing stored.",
      recalledTitle: "Recalled before round 1",
      different: "{n} different",
      notRecalled: "Not recalled yet.",
      nothingRecalled: "Nothing was recalled",
      storedTitle: "Stored by this run",
      storedLater: "What the Verifier proves is stored when the run ends.",
      nothingStored: "Nothing was stored",
      matchPlan: "Matches the plan: its fix and this run's plan both include",
      matchClass: "The Verifier ran",
      matchClassTail: ", a test of the same failure class.",
      matchNone: "No test of this failure class ran in this run.",
      count: "×{n}",
      countTitle: "{n} stored observations of this lesson",
      verified: "verified {date}",
      notReused: "not reused yet",
      reused: "reused by {n} {n|run|runs}",
      fixed: "stored with a verified fix",
      unfixed: "stored without a fix",
    },
    skeleton: {
      block: "Loading the memory block.",
      pair: "Loading the pair comparison.",
    },
    pair: {
      title: "Memory OFF against Memory ON",
      tag: "One pair of runs, not a benchmark",
      off: "Memory OFF",
      on: "Memory ON",
      sides: { off: "Memory OFF", on: "Memory ON" },
      caption: "The two runs of one decision, side by side",
      group: "The two runs",
      rows: {
        failures: "Failures proven",
        checks: "Final checks passed",
        rounds: "Rounds played",
        requests: "Model requests",
        recalled: "Lessons recalled",
        stored: "Lessons stored",
        plan: "Countermeasures only in this plan",
      },
      none: "none",
      requests: {
        resumed: "not counted (the run was resumed)",
        script: "none (scripted)",
        notCounted: "not counted",
      },
      waiting: "Both runs have to finish to be compared.",
      failed: "{name} failed, so there is nothing to compare.",
      interrupted: "{name} was interrupted; resume it to compare the two.",
      notAlike:
        "The two runs did not attack the same tests, so their end states are not like for like.",
      headline: {
        notAlike:
          "Memory ON ended with {onHeld} of {onTotal} checks passing and Memory OFF with {offHeld} of {offTotal} checks passing.",
        fewer:
          "Memory ON ended with fewer failing checks: {on} against {off} without memory.",
        worse:
          "Memory ON did worse here: {on} {on|check|checks} still failing against {off} without memory.",
        bothFailing: "Both runs ended with {n} failing {n|check|checks}.",
        bothPass: "Both runs ended with every check passing.",
        identical:
          "No difference: the two runs proved the same failures, ended with the same checks, took the same rounds and ended with the same plan.",
      },
      detail: {
        fewerRounds: "Memory ON needed fewer rounds ({on} against {off}).",
        moreRounds: "Memory ON needed more rounds ({on} against {off}).",
        fewerRequests:
          "Memory ON spent fewer model requests ({on} against {off}).",
        moreRequests:
          "Memory ON spent more model requests ({on} against {off}).",
      },
      phase: {
        queued: "waiting to start",
        running: "running",
        completed: "finished",
        failed: "failed",
        interrupted: "interrupted",
        notStarted: "not started",
      },
      where: "Memory OFF: {off}. Memory ON: {on}.",
      lab: "The benchmarks are in the Lab",
      how: null,
    } satisfies PairWords,
  },
};

export const pairWords = (view: ViewMode): PairWords => MEMORY[view].pair;

export const skeletonWords = (
  view: ViewMode,
): { block: string; pair: string } => MEMORY[view].skeleton;

// The chip's words: "Memory ON, recalled 3, stored 1" in Technical, one sentence in Plain.
export function stateWords(view: ViewMode, facts: StateFacts): string {
  if (view === "technical") {
    const words = MEMORY.technical.state;
    if (!facts.on) return words.off;
    const heard =
      facts.recalled === null
        ? words.recalling
        : facts.recalled === 0
          ? words.recalledNone
          : fill(words.recalled, { n: facts.recalled });
    const kept =
      facts.stored > 0
        ? fill(words.stored, { m: facts.stored })
        : facts.finished
          ? words.storedNone
          : "";
    return [facts.readOnlySite ? words.onReadOnly : words.on, heard, kept]
      .filter(Boolean)
      .join(", ");
  }
  const words = MEMORY.plain.state;
  if (!facts.on) return words.off;
  if (facts.readOnlySite)
    return facts.finished ? words.readOnly : words.readOnlyLive;
  if (facts.recalled === null) return words.looking;
  const found =
    facts.recalled === 0
      ? words.foundNone
      : fill(words.found, { n: facts.recalled });
  const kept =
    facts.stored > 0
      ? fill(facts.finished ? words.saved : words.savedSoFar, {
          m: facts.stored,
        })
      : facts.finished
        ? words.savedNone
        : "";
  return `${[found, kept].filter(Boolean).join(" and ")}.`;
}

// "Recorded: Memory found 3 earlier lessons and saved 4 new ones." A replay says it was recorded.
export function recordedWords(view: ViewMode, words: string): string {
  return view === "technical"
    ? fill(MEMORY.technical.state.recorded, { words })
    : fill(MEMORY.plain.state.recorded, { sentence: words });
}

export const reasonWords = (view: ViewMode, key: ReasonKey): string =>
  MEMORY[view].reasons[key];

export interface SummaryFacts {
  finished: boolean;
  // Earlier lessons found, at least one.
  recalled: number;
  // Of those, the ones whose fix shares a protection with the plan.
  matched: number;
  // The run's record says what fixed at least one of the lessons. An older record does not, and
  // then "nothing matched" would say more than the record shows.
  fixesKnown: boolean;
}

// The one sentence the Plain Memory block opens with. "Matched" is an overlap of ids the Referee's
// own data shows; the sentence never says a lesson caused the result.
export function summaryWords(facts: SummaryFacts): string {
  const words = MEMORY.plain.summary;
  if (facts.matched > 0)
    return fill(facts.finished ? words.helped : words.helpedLive, {
      n: facts.matched,
    });
  if (!facts.fixesKnown) return fill(words.unknown, { n: facts.recalled });
  return fill(facts.finished ? words.none : words.noneLive, {
    n: facts.recalled,
  });
}

export const foundNoneWords = (why: string | null): string =>
  why
    ? fill(MEMORY.plain.summary.foundNoneWhy, { why })
    : MEMORY.plain.summary.foundNone;
