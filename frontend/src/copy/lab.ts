import type { Outcome } from "../types";
import type { ViewMode } from "./view";

// The words of the Intelligence Lab, which Plain calls "Does it work?": the tests we ran to check
// whether Memory really helps the Planner and the Attacker. Plain says everything in everyday
// language and the Technical view keeps the words the Lab has always used (a value under a key
// called `technical` is not scanned by the copy gate). A sentence that holds a number has a
// placeholder and takes the number from the data of a record, never from this file.
//
// The Plain-only parts (the answer, what we measured, the empty state and the problems) are named
// exports of their own: the Technical view keeps today's screen and has none of them.

export interface MeasureCopy {
  // Two to four words, for a tile, a row and a block of the table.
  name: string;
  // One sentence of what it counts. It comes from the definitions in tailgate/benchmark.py and
  // from the pre-registrations (docs/BENCHMARK_V2.md, docs/BENCHMARK_V3.md); nothing here is a guess.
  what: string;
  // What a reader needs to know to read the numbers fairly; empty when nothing needs adding.
  note: string;
}

// The seven registered measures, then the two exploratory ones. `technical.short` is the one or two
// words the Technical view puts on a tile.
export const MEASURES: Record<
  string,
  { plain: MeasureCopy; technical: { short: string } }
> = {
  known_failure_modes: {
    plain: {
      name: "Weak spots found",
      what: "How many different situations broke the plan, counting each situation once.",
      note: "That is because the Attacker's job is to find weak spots.",
    },
    technical: { short: "Failures" },
  },
  failure_detection_rate: {
    plain: {
      name: "Attacks that broke it",
      what: "The share of the Attacker's situations that broke the plan.",
      note: "More of them breaking the plan means the Attacker found more weak spots, which is its job.",
    },
    technical: { short: "Detection" },
  },
  repeated_failed_approaches: {
    plain: {
      name: "Same failure again",
      what: "How many times the plan broke again in a situation it had already failed, with the same protections.",
      note: "",
    },
    technical: { short: "Repeats" },
  },
  valid_executable_tests: {
    plain: {
      name: "Situations tried",
      what: "How many situations the Attacker picked and the Referee really ran.",
      note: "A situation picked twice counts twice, so repeats raise this number.",
    },
    technical: { short: "Valid tests" },
  },
  regression_tests_passed: {
    plain: {
      name: "Still held at the end",
      what: "How many earlier situations the final plan still held against, when the Referee checked them all again.",
      note: "",
    },
    technical: { short: "Regressions" },
  },
  rounds_required: {
    plain: {
      name: "Rounds needed",
      what: "How many rounds it took to try every situation on the list, with the plan holding against all of them.",
      note: "A try that never got there has no number, so we say how many tries finished instead.",
    },
    technical: { short: "Rounds" },
  },
  cross_domain_transfer: {
    plain: {
      name: "Lessons carried over",
      what: "In round 1, how many situations broke the plan and matched a lesson Memory learned in another kind of situation.",
      note: "Memory off starts with no lessons, so it always scores 0. This measure checks that Memory's lessons were used, not that they helped.",
    },
    technical: { short: "Transfer" },
  },
  redundant_selections: {
    plain: {
      name: "Situations picked again",
      what: "From round 2 on, how many situations the Attacker picked that it had already picked.",
      note: "",
    },
    technical: { short: "Redundant" },
  },
  distinct_tests_selected: {
    plain: {
      name: "Different situations picked",
      what: "How many different situations the Attacker picked during one try.",
      note: "",
    },
    technical: { short: "Distinct" },
  },
};

export interface OutcomeWords {
  // The accessible name of a tile and of an outcome chip.
  tile: string;
  chip: string;
  // The words beside an icon.
  word: string;
  // What follows a number: "2 better".
  count: string;
}

export interface LabWords {
  intro: string;
  // What a screen reader hears while the first answer is on its way.
  loading: string;
  empty: string;
  arms: { off: string; on: string };
  outcome: Record<Outcome, OutcomeWords>;
  direction: {
    higher: { sentence: string; note: string };
    lower: { sentence: string; note: string };
  };
  // A repetition with no number: what the dash means, and how the middle of those that have one is said.
  censoring: { key: string; middle: string };
  picker: {
    group: string;
    // The words "first" to "tenth"; later ones are numbers.
    ordinals: string[];
    name: string;
    record: string;
    stateComplete: string;
    invalid: string;
    of: string;
    ofUnknown: string;
    complete: string;
    partial: string;
    incomplete: string;
    paused: string;
    measuring: string;
    waiting: string;
    saved: string;
  };
  badge: {
    invalid: string;
    incomplete: string;
    incompleteOf: string;
    // The Plain view's words for a test that stopped early and for one being measured or paused.
    stopped: string;
    running: string;
    paused: string;
  };
  verdict: {
    region: string;
    heading: string;
    caption: string;
    strip: string;
    empty: string;
    invalid: string;
    tileTip: string;
    chipTip: string;
    technicalName: string;
    prereg: { label: string; word: string; tip: string; checked: string };
    sample: { label: string; word: string; tip: string };
  };
  race: {
    region: string;
    heading: string;
    caption: string;
    scroll: string;
    lane: {
      off: { head: string; name: string };
      on: { head: string; name: string };
    };
    totals: string;
    stats: Record<
      "attacks" | "failures" | "transferred",
      { label: string; hint: string; short: string }
    >;
    statTip: string;
    pagerGroup: string;
    pagerLabel: string;
    pagerShort: string;
    round: string;
    held: string;
    broke: string;
    matched: string;
    flagTip: string;
    flagLabel: string;
    pause: string;
    play: string;
    replay: string;
  };
  plots: {
    region: string;
    heading: string;
    caption: string;
    captionUnfinished: string;
    empty: string;
    extra: string;
    extraRow: string;
    notMeasured: string;
    axis: string;
    signHead: string;
    signCounts: string;
    pValue: string;
    pUndefined: string;
    extraNote: string;
    small: string;
    technicalName: string;
    arrowMore: string;
    arrowFewer: string;
  };
  data: {
    button: string;
    title: string;
    lead: string;
    how: string;
    verify: string;
    verifyLead: string;
    inBrowser: string;
    onServer: string;
    checking: string;
    none: string;
    allMatch: string;
    someFail: string;
    failNext: string;
    asking: string;
    serverOk: string;
    serverFail: string;
    stillRunning: string;
    serverDown: string;
    rules: string;
    records: string;
    noRecords: string;
    matches: string;
    differs: string;
    checkingFile: string;
    why: { mismatch: string; missing: string; failed: string };
    every: string;
    everyLead: string;
    reproduce: string;
    technicalSummary: string;
    table: {
      region: string;
      caption: string;
      arm: string;
      mean: string;
      off: string;
      on: string;
      diff: string;
      extra: string;
    };
    unit: { points: string };
  };
}

export const LAB: Record<ViewMode, LabWords> = {
  plain: {
    intro:
      "Anyone can check here whether Memory really helps the Planner and the Attacker, using the tests we ran.",
    loading: "Loading the test results",
    empty: "No test results yet.",
    arms: { off: "Memory off", on: "Memory on" },
    outcome: {
      better: {
        tile: "Memory did better",
        chip: "Memory did better",
        word: "Memory did better",
        count: "better",
      },
      equal: {
        tile: "No difference",
        chip: "No difference",
        word: "No difference",
        count: "no difference",
      },
      worse: {
        tile: "Memory did worse",
        chip: "Memory did worse",
        word: "Memory did worse",
        count: "worse",
      },
      unmeasurable: {
        tile: "Could not be compared",
        chip: "Could not be compared",
        word: "Could not be compared",
        count: "could not be compared",
      },
    },
    direction: {
      higher: { sentence: "More is better.", note: "more is better" },
      lower: { sentence: "Fewer is better.", note: "fewer is better" },
    },
    censoring: {
      key: "A dash means that try did not finish, so it has no number of rounds. We say how many tries finished, and how many rounds the middle one took.",
      middle: "the middle one was {middle}",
    },
    picker: {
      group: "Choose a round of tests",
      ordinals: [
        "first",
        "second",
        "third",
        "fourth",
        "fifth",
        "sixth",
        "seventh",
        "eighth",
        "ninth",
        "tenth",
      ],
      name: "{ordinal} round of tests",
      record: "A test record",
      stateComplete: "Finished",
      invalid: "This record did not pass its check.",
      of: "{pairs} of {target} tries",
      ofUnknown: "tries",
      complete: "Finished: {of} done.",
      partial: "Not finished: {of} done so far.",
      incomplete: "Stopped early: {of} done.",
      paused: "Paused.",
      measuring: "Being measured right now.",
      waiting: "Waiting for the AI service to allow more requests.",
      saved: "Last saved {ago}.",
    },
    badge: {
      invalid: "Failed its check",
      incomplete: "Not finished",
      incompleteOf: "{word}, {pairs} of {target} tries",
      stopped: "Stopped early",
      running: "Being measured now",
      paused: "Paused",
    },
    verdict: {
      region: "At a glance",
      heading: "At a glance",
      caption:
        "Each tile is one measure. The top bar is Memory off and the lower bar is Memory on. A tile with no bars could not be compared.",
      strip: "What happened on each measure",
      empty: "",
      invalid: "",
      tileTip: "{title}. Memory off: {off}. Memory on: {on}.",
      chipTip: "",
      technicalName: "Technical name: {name}.",
      prereg: {
        label: "",
        word: "Planned in advance",
        tip: "We wrote down how we would measure before we measured anything, and locked that plan with a fingerprint.",
        checked: "Tailgate's server checks that it was not changed.",
      },
      sample: {
        label: "{pairs} {pairs|try|tries}. A small test.",
        word: "{pairs} {pairs|try|tries}",
        tip: "A small test. It shows a direction, not a guarantee.",
      },
    },
    race: {
      region: "One try, side by side",
      heading: "Watch one try",
      caption:
        "Pick a try. Each box is a situation the Attacker picked. A tick means the plan held. A cross means it broke.",
      scroll: "Both lanes, round by round",
      lane: {
        off: { head: "Memory off", name: "Memory off" },
        on: { head: "Memory on", name: "Memory on" },
      },
      totals: "{name}: totals",
      stats: {
        attacks: {
          label: "situations tried",
          hint: "How many situations this lane picked and ran.",
          short: "tried",
        },
        failures: {
          label: "broke the plan",
          hint: "How many of them broke the plan, as the Referee showed.",
          short: "broke it",
        },
        transferred: {
          label: "matched a lesson",
          hint: "How many were about the kind of problem Memory learned about in a different kind of situation.",
          short: "matched a lesson",
        },
      },
      statTip: "{label}: {hint}",
      pagerGroup: "Choose a try",
      pagerLabel: "Try {n}",
      pagerShort: "Try",
      round: "Round {n}",
      held: "the plan held",
      broke: "the plan broke",
      matched: ", matches a lesson",
      flagTip:
        "First match: the first round with a situation that matched a lesson.",
      flagLabel: "First match",
      pause: "Pause",
      play: "Play",
      replay: "Replay",
    },
    plots: {
      region: "Every try, compared",
      heading: "Every try, compared",
      caption:
        "Each line is one try. It joins the Memory off dot (light blue) to the Memory on dot (purple). The line is green when Memory did better, red when worse, and grey when the same. The tall marks show each side's average.",
      captionUnfinished: "A hollow dot means that try did not finish.",
      empty: "Nothing measured yet.",
      extra: "Extra measures",
      extraRow: "{label}, an extra measure",
      notMeasured: "Not measured yet.",
      axis: "The scale runs from {lo} to {hi}.",
      signHead: "",
      signCounts:
        "Memory on scored higher in {positive} {positive|try|tries}, lower in {negative}, and the same in {ties}.",
      pValue: "",
      pUndefined: "",
      extraNote: "An extra measure. It is not part of the answer.",
      small: "This is a small test, so it shows a direction, not a guarantee.",
      technicalName: "Technical name: {name}.",
      arrowMore: "More is better",
      arrowFewer: "Fewer is better",
    },
    data: {
      button: "Data",
      title: "Data",
      lead: "The saved record behind these results, and a way to check that nobody changed it.",
      how: "How it was run",
      verify: "Check the record",
      verifyLead:
        "Every saved record has a fingerprint that was written down when it was measured. These buttons check that none has changed since.",
      inBrowser: "Check in this browser",
      onServer: "Check on the server",
      checking: "Checking {done} of {total} records",
      none: "No records to check",
      allMatch: "All {total} records match what was written down.",
      someFail:
        "Something does not match: only {matched} of {total} records are unchanged.",
      failNext:
        "Nothing on your computer was changed. Check again, or open the technical details to see which record differs.",
      asking: "Asking the server to check",
      serverOk:
        "The server's check passed: {matched} of {total} records match.",
      serverFail:
        "The server's check failed: only {matched} of {total} records match.",
      stillRunning: " The test is still running.",
      serverDown:
        "The server could not run the check. Nothing was changed. Try again in a moment.",
      rules: "What the server checks",
      records: "Saved records",
      noRecords: "No saved records yet",
      matches: "Matches what was written down",
      differs: "Does not match what was written down",
      checkingFile: "Checking",
      why: {
        mismatch: "Fingerprint differs",
        missing: "Not found",
        failed: "Could not load",
      },
      every: "Every try, side by side",
      everyLead:
        "Each column is one try. Memory off, Memory on and the difference are in rows. The last column is the average.",
      reproduce: "Run the tests again",
      technicalSummary: "Technical details",
      table: {
        region: "The numbers for every try",
        caption: "Memory off, Memory on and the difference, for every try",
        arm: "Memory",
        mean: "Average",
        off: "Memory off",
        on: "Memory on",
        diff: "Difference",
        extra: "extra measure",
      },
      unit: { points: "points" },
    },
  },
  technical: {
    intro: "Same model, same budget: only memory differs.",
    loading: "Loading the benchmarks",
    empty: "No benchmark yet",
    arms: { off: "Memory OFF", on: "Memory ON" },
    outcome: {
      better: {
        tile: "Memory ON was better",
        chip: "Memory ON was better",
        word: "Better",
        count: "",
      },
      equal: {
        tile: "Memory ON was equal",
        chip: "Memory ON was equal",
        word: "Equal",
        count: "",
      },
      worse: {
        tile: "Memory ON was worse",
        chip: "Memory ON was worse",
        word: "Worse",
        count: "",
      },
      unmeasurable: {
        tile: "not compared",
        chip: "Not compared",
        word: "Not compared",
        count: "",
      },
    },
    direction: {
      higher: { sentence: "Higher is better.", note: "higher is better" },
      lower: { sentence: "Lower is better.", note: "lower is better" },
    },
    censoring: {
      key: "A dash means the repetition did not finish, so it has no number of rounds. Finished counts the repetitions that have one; the median is over those alone.",
      middle: "median {middle}",
    },
    picker: {
      group: "Benchmark",
      ordinals: [],
      name: "",
      record: "",
      stateComplete: "",
      invalid: "This record failed validation.",
      of: "{pairs} of {target} pairs",
      ofUnknown: "pairs",
      complete: "Complete: {of} measured.",
      partial: "Incomplete: {of} measured so far.",
      incomplete: "Incomplete: stopped at {of}.",
      paused: "Paused.",
      measuring: "Being measured right now.",
      waiting: "",
      saved: "Last saved {ago}.",
    },
    badge: {
      invalid: "Invalid",
      incomplete: "Incomplete",
      incompleteOf: "Incomplete, {pairs} of {target} pairs",
      stopped: "",
      running: "",
      paused: "",
    },
    verdict: {
      region: "Verdict",
      heading: "",
      caption: "",
      strip: "Outcome of each metric",
      empty: "No pair measured yet",
      invalid: "This record failed validation.",
      tileTip: "{title}. Memory OFF {off}, ON {on}.",
      chipTip: "{detail}. Descriptive, small sample.",
      technicalName: "",
      prereg: {
        label: "{tag}, pre-registered",
        word: "",
        tip: "",
        checked: "",
      },
      sample: {
        label: "{pairs} pairs. Descriptive, small sample.",
        word: "",
        tip: "Descriptive, small sample: signs and counts per repetition, not significance.",
      },
    },
    race: {
      region: "The race",
      heading: "",
      caption: "",
      scroll: "Race lanes",
      lane: {
        off: { head: "OFF", name: "Memory OFF" },
        on: { head: "ON", name: "Memory ON" },
      },
      totals: "{name} totals",
      stats: {
        attacks: {
          label: "attacks",
          hint: "Tests this lane chose to run.",
          short: "",
        },
        failures: {
          label: "failures proved",
          hint: "Attacks where the Verifier proved a failure.",
          short: "",
        },
        transferred: {
          label: "transferred",
          hint: "Attacks on the failure class learned in the other domain.",
          short: "",
        },
      },
      statTip: "{label}: {hint}",
      pagerGroup: "Repetition",
      pagerLabel: "Repetition {n}, seed {seed}",
      pagerShort: "",
      round: "Round {n}",
      held: "held",
      broke: "failure proved",
      matched: ", transferred class",
      flagTip:
        "First transfer: the first round that attacked the failure class learned in the other domain.",
      flagLabel: "First transfer",
      pause: "Pause",
      play: "Play",
      replay: "Replay",
    },
    plots: {
      region: "Paired results",
      heading: "",
      caption: "",
      captionUnfinished: "",
      empty: "Nothing measured yet.",
      extra: "Exploratory",
      extraRow: "{label}, exploratory",
      notMeasured: "Not measured yet.",
      axis: "Axis from {lo} to {hi}.",
      signHead: "Sign test, ties dropped: {pairs} {pairs|pair|pairs}.",
      signCounts:
        "Memory ON higher in {positive}, lower in {negative}, tied in {ties}.",
      pValue: "p = {p}, smallest possible p = {smallest}.",
      pUndefined: "p is undefined: no pair could be compared.",
      extraNote: "Exploratory: not one of the registered metrics.",
      small: "Descriptive, small sample.",
      technicalName: "",
      arrowMore: "",
      arrowFewer: "",
    },
    data: {
      button: "Data",
      title: "Data",
      lead: "",
      how: "How it was measured",
      verify: "Verify",
      verifyLead: "",
      inBrowser: "Verify in browser",
      onServer: "Verify on server",
      checking: "",
      none: "No records to check",
      allMatch: "All {total} records match the manifest",
      someFail: "Verification failed: {matched} of {total} records match",
      failNext: "",
      asking: "Asking the server",
      serverOk: "The server's checks pass: {matched}/{total} records match",
      serverFail: "The server's checks fail: {matched}/{total} records match",
      stillRunning: " (benchmark still running)",
      serverDown: "",
      rules: "What the server checks",
      records: "Raw records",
      noRecords: "No raw records yet",
      matches: "Matches the manifest",
      differs: "Does not match the manifest",
      checkingFile: "Checking",
      why: {
        mismatch: "Hash differs",
        missing: "Not found",
        failed: "Could not load",
      },
      every: "Every repetition",
      everyLead: "",
      reproduce: "Reproduce",
      technicalSummary: "",
      table: {
        region: "Per-repetition values",
        caption:
          "Memory OFF, Memory ON and the difference, for every repetition",
        arm: "Arm",
        mean: "Mean",
        off: "OFF",
        on: "ON",
        diff: "Δ",
        extra: "exploratory",
      },
      unit: { points: "pp" },
    },
  },
};

export const labWords = (view: ViewMode): LabWords => LAB[view];

// The facts of the Plain Data drawer.
export const FACTS = {
  tries: { label: "Tries", value: "{pairs} of {target} planned" },
  rounds: {
    label: "Length of a try",
    value:
      "up to {rounds} {rounds|round|rounds}, {tests} {tests|situation|situations} each",
  },
  requests: { label: "AI requests used" },
  discarded: { label: "Tries redone after a fault" },
  created: { label: "Started" },
  completed: { label: "Finished" },
  waited: { label: "Waited for the AI service" },
  notRecorded: "Not recorded",
  notFinished: "Not finished yet",
};

// The answer at the top of the Plain Lab. It is built from the outcomes the server computed for each
// measure, and says no more than they do.
export const ANSWER = {
  heading: "Does Memory help?",
  tested: "We tested it {pairs} {pairs|time|times} each way.",
  testedSoFar:
    "So far we have tested it {pairs} {pairs|time|times} each way, out of {target} planned.",
  testedStopped:
    "The test stopped early. We tested it {pairs} {pairs|time|times} each way, out of {target} planned.",
  honest: "The honest answer: {answer}",
  honestSoFar: "The honest answer so far: {answer}",
  allBetter: "Memory did better on all {total} {total|measure|measures}.",
  noneBetter:
    "Memory was not better on any of the {total} {total|measure|measures}.",
  someBetter:
    "Memory was not better on {notBetter} of the {total} {total|measure|measures}.",
  nothing: "There is nothing to compare yet.",
  breakdown:
    "It did better on {better}, made no difference on {equal}, did worse on {worse}, and could not be compared on {unmeasurable}.",
  limit:
    "This is a small test. It shows a direction, not a guarantee, and it covers only the situations we tried.",
  limitSoFar:
    "This test is not finished, so these numbers can still change. Even then, it shows a direction, not a guarantee.",
  showing: "Showing the {name}.",
  noTries:
    "No try has finished yet. The answer will appear here when the first one does.",
  how: {
    summary: "How is this worked out?",
    same: "Each try runs the same practice problem twice, once with Memory off and once with Memory on, with the same AI and budget.",
    compare:
      "For each measure we compare the two results across all the tries.",
    outcomes:
      "Memory either did better, made no difference or did worse; could not be compared means some tries never finished.",
    technicalSummary: "Technical details",
  },
  invalid: {
    title: "We cannot answer from this record.",
    what: "It did not pass our check, so we show none of its numbers.",
    lost: "Nothing was lost. The record is still saved, and the other tests are not affected.",
    other: "Look at another test",
    retry: "Check again",
    technicalSummary: "Technical details",
  },
};

// The list of what we measured, under the answer.
export const MEASURED = {
  heading: "What we measured",
  lead: "We compared {total} {total|measure|measures}. Each one was counted with Memory off and with Memory on.",
  off: "Memory off",
  on: "Memory on",
  technicalSummary: "Technical details",
  technicalLead: "The builders' names for these measures.",
};

// What the Plain Lab says before there is anything to show.
export const EMPTY = {
  what: "This page shows the tests we ran to check whether Memory really helps the Planner and the Attacker.",
  how: "Each test plays the same practice problem twice, once with Memory off and once with Memory on, and compares the two.",
  nothing:
    "No test has been published yet, so there is nothing to show here. No number has been made up.",
  running:
    "A test is being measured right now. {done} of {planned} tries are done.",
  paused: "A test is paused for now. {done} of {planned} tries are done.",
  link: "Read how the tests work",
  technicalSummary: "Technical details",
};

// A problem in the Plain Lab: what happened, whether anything was lost, and the one next step.
export type ProblemKind = "offline" | "static" | "other";

export const PROBLEM = {
  retry: "Try again",
  technicalSummary: "Technical details",
  kinds: {
    offline: {
      title: "Tailgate's server did not answer.",
      lost: "Nothing was lost. The results are saved on the server, and they will show here when it answers.",
      keptTitle: "The latest check did not get through.",
      kept: "Nothing was lost. The results below were loaded a moment ago, and a test still running may have moved on.",
    },
    static: {
      title: "The saved test results did not load.",
      lost: "Nothing was lost. They are stored with this page, so loading it again may fix this.",
      keptTitle: "The latest check did not get through.",
      kept: "Nothing was lost. The results below were loaded a moment ago.",
    },
    other: {
      title: "The server answered, but not with the test results.",
      lost: "Nothing was lost. The results are saved on the server, and they will show here when it answers properly.",
      keptTitle: "The latest check did not get through.",
      kept: "Nothing was lost. The results below were loaded a moment ago, and a test still running may have moved on.",
    },
  } satisfies Record<
    ProblemKind,
    { title: string; lost: string; keptTitle: string; kept: string }
  >,
};
