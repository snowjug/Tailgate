import { crossDomainLessons } from "./lessons";
import { domainLabel } from "./labels";
import type { RoundView, RunView } from "./runView";

export type Actor =
  | "system"
  | "historian"
  | "strategist"
  | "nemesis"
  | "verifier"
  | "done"
  | "problem";

export type StepId = "decision" | "attack" | "proof" | "lesson" | "reuse";
export type Tone = "neutral" | "good" | "bad";

export interface Outcome {
  tone: Tone;
  text: string;
}

export interface NowStatus {
  actor: Actor;
  headline: string;
  detail: string;
  outcome: Outcome | null;
  step: StepId | null;
  round: number | null;
  rounds: number | null;
  working: boolean;
}

export interface StoryStep {
  id: StepId;
  label: string;
  blurb: string;
  caption: string;
  state: "done" | "pending" | "off";
  current: boolean;
}

export const STORY: { id: StepId; label: string; blurb: string }[] = [
  { id: "decision", label: "Decision", blurb: "You describe the plan" },
  { id: "attack", label: "Attack", blurb: "Nemesis picks a failure to try" },
  {
    id: "proof",
    label: "Proof",
    blurb: "The Verifier executes it and shows the evidence",
  },
  {
    id: "lesson",
    label: "Lesson",
    blurb: "Only verified failures are stored in memory",
  },
  {
    id: "reuse",
    label: "Reuse in a new domain",
    blurb: "Hindsight recalls the lesson somewhere new",
  },
];

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function failedTests(view: RunView): string[] {
  const failed: string[] = [];
  for (const round of view.rounds)
    for (const row of round.tests)
      if (row.result && !row.result.passed && !failed.includes(row.testId))
        failed.push(row.testId);
  return failed;
}

function testCount(view: RunView): number {
  return new Set(
    view.rounds.flatMap((round) => round.tests.map((row) => row.testId)),
  ).size;
}

function latestOutcome(view: RunView): Outcome | null {
  const real = view.events.filter((event) => event.kind !== "error");
  const last = real[real.length - 1];
  const round = view.rounds[view.rounds.length - 1];
  switch (last?.kind) {
    case "recalled": {
      const lessons = view.recalled?.lessons ?? [];
      const count = new Set(lessons.map((lesson) => lesson.id)).size;
      if (!count)
        return {
          tone: "neutral",
          text: "Nothing recalled: no verified lessons stored yet",
        };
      const origins = [
        ...new Set(crossDomainLessons(view).map((l) => domainLabel(l.domain))),
      ];
      return {
        tone: "neutral",
        text: `Recalled ${plural(count, "verified lesson")}${origins.length ? ` from ${origins.join(", ")}` : ""}`,
      };
    }
    case "test_result": {
      const result = round?.tests
        .map((row) => row.result)
        .filter((entry) => entry !== null)
        .at(-1);
      if (!result) return null;
      return result.passed
        ? { tone: "good", text: `${result.test_id} passed` }
        : {
            tone: "bad",
            text: `${result.test_id} failed: ${(result.violations ?? [])[0] ?? result.invariant}`,
          };
    }
    case "regression": {
      const results = round?.regression ?? [];
      const passed = results.filter((result) => result.passed).length;
      return {
        tone: passed === results.length ? "good" : "bad",
        text: `Plan v${view.planVersion} re-run: ${passed} of ${results.length} pass`,
      };
    }
    case "retained":
      return {
        tone: "neutral",
        text: `Lesson stored: ${view.retained.at(-1)?.testId ?? ""}`,
      };
    default:
      return null;
  }
}

function finalizing(view: RunView, round: number | null): NowStatus {
  const failures = failedTests(view).length;
  const stored = view.retained.length;
  const rounds = view.request.max_rounds;
  if (view.request.memory && stored < failures)
    return {
      actor: "historian",
      headline: `Historian is storing a verified lesson in Hindsight (${stored + 1} of ${failures})`,
      detail: "Only failures the Verifier executed are stored.",
      outcome: latestOutcome(view),
      step: "lesson",
      round,
      rounds,
      working: true,
    };
  return {
    actor: "verifier",
    headline: "Verifier is assembling the final report",
    detail: "",
    outcome: latestOutcome(view),
    step: view.request.memory ? "lesson" : "proof",
    round,
    rounds,
    working: true,
  };
}

function running(view: RunView): NowStatus {
  const { request } = view;
  const total = request.max_rounds;
  const real = view.events.filter((event) => event.kind !== "error");
  const last = real[real.length - 1];
  const current: RoundView | undefined = view.rounds[view.rounds.length - 1];
  const outcome = latestOutcome(view);
  const base = { outcome, working: true, rounds: total, detail: "" };

  switch (last?.kind) {
    case undefined:
      return {
        ...base,
        actor: "system",
        headline: "Starting the simulation",
        step: "decision",
        round: null,
      };
    case "started":
      return request.memory
        ? {
            ...base,
            actor: "historian",
            headline: "Historian is recalling verified lessons from Hindsight",
            detail: "Memory is ON: only verified experience is recalled.",
            step: "decision",
            round: null,
          }
        : {
            ...base,
            actor: "strategist",
            headline: "Strategist is drafting the opening plan",
            detail: "Memory is OFF for this run.",
            step: "decision",
            round: null,
          };
    case "recalled":
      return {
        ...base,
        actor: "strategist",
        headline: "Strategist is drafting the opening plan",
        step: "decision",
        round: null,
      };
    case "strategy":
      return {
        ...base,
        actor: "nemesis",
        headline: `Nemesis is choosing an attack against plan v${view.planVersion}`,
        step: "attack",
        round: 1,
      };
    case "attack":
    case "test_result":
    case "swarm":
    case "revision": {
      if (!current) break;
      const pending = current.tests.find((row) => !row.result);
      const failures = current.tests.filter(
        (row) => row.result && !row.result.passed,
      );
      if (pending)
        return {
          ...base,
          actor: "verifier",
          headline: `Verifier is executing ${pending.testId} (seed ${request.seed})`,
          step: "proof",
          round: current.number,
        };
      if (last.kind === "revision" || !failures.length)
        return {
          ...base,
          actor: "verifier",
          headline: `Verifier is re-running ${plural(testCount(view), "earlier test")} against plan v${view.planVersion}`,
          step: "proof",
          round: current.number,
        };
      return {
        ...base,
        actor: "strategist",
        headline: "Strategist is revising the plan after a verified failure",
        step: "proof",
        round: current.number,
      };
    }
    case "regression": {
      const done = current?.number ?? 0;
      if (done < total)
        return {
          ...base,
          actor: "nemesis",
          headline: `Nemesis is choosing an attack against plan v${view.planVersion}`,
          step: "attack",
          round: done + 1,
        };
      return finalizing(view, done);
    }
    case "retained":
      return finalizing(view, current?.number ?? null);
  }
  return {
    ...base,
    actor: "system",
    headline: "Working",
    step: null,
    round: current?.number ?? null,
  };
}

export interface StatusContext {
  starting?: boolean;
  notice?: string | null;
}

export function nowStatus(
  view: RunView | null,
  context: StatusContext = {},
): NowStatus {
  if (context.notice)
    return {
      actor: "problem",
      headline: view
        ? "The connection to the backend was lost"
        : "The run could not start",
      detail: context.notice,
      outcome: null,
      step: null,
      round: null,
      rounds: null,
      working: false,
    };
  if (!view && context.starting)
    return {
      actor: "system",
      headline: "Sending the decision to the backend",
      detail: "The run starts as soon as the backend accepts it.",
      outcome: null,
      step: "decision",
      round: null,
      rounds: null,
      working: true,
    };
  if (!view)
    return {
      actor: "system",
      headline: "No simulation running",
      detail:
        "Start the recorded demo or enter the arena to watch Nemesis attack a plan.",
      outcome: null,
      step: null,
      round: null,
      rounds: null,
      working: false,
    };
  const idle = {
    outcome: null,
    step: null,
    round: null,
    rounds: null,
    working: false,
  };
  switch (view.phase) {
    case "queued":
      return {
        ...idle,
        actor: "system",
        headline: "Waiting for the backend to start the run",
        detail: "The run is queued.",
        working: true,
      };
    case "failed":
      return {
        ...idle,
        actor: "problem",
        headline: "The run failed",
        detail: view.errors[0] ?? "The backend reported a failure.",
      };
    case "interrupted":
      return {
        ...idle,
        actor: "problem",
        headline: "The run was interrupted before it finished",
        detail: "The backend restarted while it was running. Start it again.",
      };
    case "completed": {
      const passed = view.finalRegression.filter(
        (entry) => entry.passed,
      ).length;
      const total = view.finalRegression.length;
      const clean = total > 0 && passed === total;
      return {
        ...idle,
        actor: "done",
        headline: total
          ? `Run complete · plan v${view.planVersion} passes ${passed} of ${total} executed checks`
          : "Run complete",
        detail: clean
          ? "Every failure the Verifier found was fixed and re-verified."
          : total
            ? "Some executed checks still fail. See the report for unresolved risks."
            : "",
        outcome: null,
      };
    }
    default:
      return running(view);
  }
}

export function storyProgress(
  views: (RunView | null)[],
  active: StepId | null,
): StoryStep[] {
  const seen = views.filter((view): view is RunView => view !== null);
  const rounds = seen.flatMap((view) => view.rounds);
  const results = rounds.flatMap((round) =>
    round.tests.flatMap((row) => (row.result ? [row] : [])),
  );
  const failures = results.filter((row) => !row.result?.passed);
  const fixed = failures.filter((row) => row.rerun?.passed).length;
  const stored = seen.reduce((sum, view) => sum + view.retained.length, 0);
  const foreign = seen.flatMap((view) => crossDomainLessons(view));
  const memoryOff =
    seen.length > 0 && seen.every((view) => !view.request.memory);
  const domain = seen[0]?.request.domain;

  const milestone: Record<StepId, { done: boolean; caption: string }> = {
    decision: {
      done: seen.some((view) => view.events.length > 0),
      caption: domain ? domainLabel(domain) : "",
    },
    attack: {
      done: rounds.length > 0,
      caption: plural(rounds.length, "attack"),
    },
    proof: {
      done: results.length > 0,
      caption: `${plural(failures.length, "failure")} verified · ${fixed} fixed`,
    },
    lesson: { done: stored > 0, caption: `${plural(stored, "lesson")} stored` },
    reuse: {
      done: foreign.length > 0,
      caption: `${plural(new Set(foreign.map((l) => l.id)).size, "lesson")} from ${[...new Set(foreign.map((l) => domainLabel(l.domain)))].join(", ")}`,
    },
  };

  return STORY.map(({ id, label, blurb }) => {
    const { done, caption } = milestone[id];
    const off = !done && memoryOff && (id === "lesson" || id === "reuse");
    return {
      id,
      label,
      blurb,
      caption: done ? caption : off ? "Needs Memory ON" : "",
      state: done ? "done" : off ? "off" : "pending",
      current: id === active,
    };
  });
}
