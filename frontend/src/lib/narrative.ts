import { getView, type ViewMode } from "../copy/view";
import { describeRunError } from "./errors";
import type { Pause } from "./events";
import { formatTimeOfDay, formatWait } from "./format";
import { domainLabel } from "./labels";
import { crossDomainLessons } from "./lessons";
import { limitCopy } from "./providers";
import type { RoundView, RunView } from "./runView";
import type { Provider } from "../types";

// One sentence about a pause for a provider's limits, shared by the status bar and the alert.
export function pauseDetail(
  paused: Pause,
  source: Provider,
  view: ViewMode = getView(),
): string {
  const until = paused.until ? formatTimeOfDay(paused.until) : "";
  if (view === "plain")
    return until
      ? `Everything proved so far is saved. The next request to the AI can go out from about ${until}.`
      : `Everything proved so far is saved. ${limitCopy(source, view).resume}`;
  return until
    ? `Everything verified so far is saved. The next model request is possible from about ${until}.`
    : `Everything verified so far is saved. ${limitCopy(source).resume}`;
}

// Memory calls are telemetry for the memory timeline, not steps of the story.
const storyEvents = (view: RunView) =>
  view.events.filter(
    (event) => event.kind !== "error" && event.kind !== "memory_op",
  );

export type Actor =
  | "system"
  | "historian"
  | "strategist"
  | "nemesis"
  | "verifier"
  | "done"
  | "problem";

export type StepId =
  "decision" | "attack" | "proof" | "fix" | "lesson" | "reuse";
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
  place: string | null;
  converged: boolean;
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
    blurb: "The Verifier runs it and shows the evidence",
  },
  {
    id: "fix",
    label: "Fix",
    blurb: "Countermeasures are added, then re-verified",
  },
  {
    id: "lesson",
    label: "Lesson",
    blurb: "Only verified failures are stored",
  },
  {
    id: "reuse",
    label: "Reuse in a new domain",
    blurb: "Hindsight recalls it somewhere new",
  },
];

const plural = (count: number, word: string, many = `${word}s`) =>
  `${count} ${count === 1 ? word : many}`;

export const BASELINE_NOTE =
  "Baseline plan: the decision as submitted, no model call";

function status(
  partial: Pick<NowStatus, "actor" | "headline"> & Partial<NowStatus>,
): NowStatus {
  const full = {
    detail: "",
    outcome: null,
    step: null,
    round: null,
    rounds: null,
    converged: false,
    working: false,
    ...partial,
  };
  return {
    ...full,
    place:
      partial.place !== undefined
        ? partial.place
        : full.round && full.rounds
          ? `Round ${full.round} of ${full.rounds}`
          : null,
  };
}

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

function convergedText(view: RunView): string {
  const { round = 0, tests = 0 } = view.converged ?? {};
  return `Converged in round ${round}: all ${tests} catalog tests ran and pass`;
}

function latestOutcome(view: RunView): Outcome | null {
  const real = storyEvents(view);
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
    case "strategy":
      return view.openingSource === "baseline"
        ? { tone: "neutral", text: BASELINE_NOTE }
        : view.openingSource === "degraded"
          ? {
              tone: "neutral",
              text: "The Strategist step failed: continuing from the baseline system",
            }
          : null;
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
    case "converged":
      return { tone: "good", text: convergedText(view) };
    case "resumed":
      return {
        tone: "neutral",
        text: `Resumed after round ${view.resumes.at(-1) ?? 0}: continuing where the run stopped`,
      };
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
  const last = storyEvents(view).at(-1);
  const base = {
    outcome: latestOutcome(view),
    round: view.converged?.round ?? round,
    rounds: view.request.max_rounds,
    converged: view.converged !== null,
    // The outcome pill already says it while the convergence is the latest news.
    place: view.converged
      ? last?.kind === "converged"
        ? null
        : `Converged in round ${view.converged.round}`
      : undefined,
    working: true,
  };
  if (view.request.memory && stored < failures)
    return status({
      ...base,
      actor: "historian",
      headline: `Historian is storing a verified lesson in Hindsight (${stored + 1} of ${failures})`,
      detail: "Only failures the Verifier executed are stored.",
      step: "lesson",
    });
  return status({
    ...base,
    actor: "verifier",
    headline: "Verifier is assembling the final report",
    step: view.request.memory ? "lesson" : "proof",
  });
}

// The plan comes from the Strategist unless the request asked for the baseline.
// Records made before the baseline existed carry no setting: the Strategist drafted them.
function openingPlan(view: RunView, base: Partial<NowStatus>): NowStatus {
  if (view.request.initial_plan === "baseline")
    return status({
      ...base,
      actor: "system",
      headline: BASELINE_NOTE,
      step: "decision",
    });
  return status({
    ...base,
    actor: "strategist",
    headline: "Strategist is drafting the opening plan",
    step: "decision",
  });
}

function nextRound(view: RunView, base: Partial<NowStatus>): NowStatus {
  const done = view.rounds[view.rounds.length - 1]?.number ?? 0;
  if (view.converged || done >= view.request.max_rounds)
    return finalizing(view, done);
  return status({
    ...base,
    actor: "nemesis",
    headline: `Nemesis is choosing an attack against plan v${view.planVersion}`,
    step: "attack",
    round: done + 1,
  });
}

function running(view: RunView): NowStatus {
  const { request } = view;
  const real = storyEvents(view);
  const last = real[real.length - 1];
  const current: RoundView | undefined = view.rounds[view.rounds.length - 1];
  const base = {
    outcome: latestOutcome(view),
    working: true,
    rounds: request.max_rounds,
  };

  switch (last?.kind) {
    case undefined:
      return status({
        ...base,
        actor: "system",
        headline: "Starting the simulation",
        step: "decision",
      });
    case "started":
      return request.memory
        ? status({
            ...base,
            actor: "historian",
            headline: "Historian is recalling verified lessons from Hindsight",
            detail: "Memory is ON: only verified experience is recalled.",
            step: "decision",
          })
        : openingPlan(view, {
            ...base,
            detail: "Memory is OFF for this run.",
          });
    case "recalled":
      return openingPlan(view, base);
    case "strategy":
      return status({
        ...base,
        actor: "nemesis",
        headline: `Nemesis is choosing an attack against plan v${view.planVersion}`,
        step: "attack",
        round: 1,
      });
    case "attack":
    case "test_result":
    case "swarm":
    case "revision": {
      if (!current) break;
      const pending = current.tests.find((row) => !row.result);
      const failures = current.tests.filter(
        (row) => row.result && !row.result.passed,
      );
      const place = { ...base, round: current.number };
      if (pending)
        return status({
          ...place,
          actor: "verifier",
          headline: `Verifier is executing ${pending.testId} (seed ${request.seed})`,
          step: "proof",
        });
      if (!failures.length)
        return status({
          ...place,
          actor: "verifier",
          headline: `Verifier is re-running ${plural(testCount(view), "earlier test")} against plan v${view.planVersion}`,
          step: "proof",
        });
      if (last.kind === "revision")
        return status({
          ...place,
          actor: "verifier",
          headline: `Verifier is re-running ${plural(testCount(view), "earlier test")} against plan v${view.planVersion}`,
          step: "fix",
        });
      return status({
        ...place,
        actor: "strategist",
        headline: "Strategist is revising the plan after a verified failure",
        step: "fix",
      });
    }
    case "regression":
    case "resumed":
      return nextRound(view, base);
    case "converged":
    case "retained":
      return finalizing(view, current?.number ?? null);
  }
  return status({
    ...base,
    actor: "system",
    headline: "Working",
    round: current?.number ?? null,
  });
}

export interface StatusContext {
  starting?: boolean;
  recorded?: boolean;
  notice?: string | null;
}

export function nowStatus(
  view: RunView | null,
  context: StatusContext = {},
): NowStatus {
  if (context.notice)
    return status({
      actor: "problem",
      headline: view
        ? "The connection to the backend was lost"
        : "The run could not start",
      detail: context.notice,
    });
  if (!view && context.starting && context.recorded)
    return status({
      actor: "system",
      headline: "Loading the recorded demo",
      detail: "A saved run, replayed here. Nothing is sent to a backend.",
      step: "decision",
      working: true,
    });
  if (!view && context.starting)
    return status({
      actor: "system",
      headline: "Sending the decision to the backend",
      detail: "The run starts as soon as the backend accepts it.",
      step: "decision",
      working: true,
    });
  if (!view)
    return status({
      actor: "system",
      headline: "No simulation running",
      detail:
        "Start the recorded demo or enter the arena to watch Nemesis attack a plan.",
    });
  switch (view.phase) {
    case "queued":
      return status({
        actor: "system",
        headline: "Waiting for the backend to start the run",
        detail: "The run is queued.",
        working: true,
      });
    case "failed":
      return status({
        actor: "problem",
        headline: "The run failed",
        detail: view.errors[0]
          ? describeRunError(view.errors[0], view.source).message
          : "The backend reported a failure.",
      });
    case "interrupted":
      return view.paused
        ? status({
            actor: "system",
            headline: limitCopy(view.source).pausedTitle,
            detail: pauseDetail(view.paused, view.source),
          })
        : status({
            actor: "problem",
            headline: "The run was interrupted before it finished",
            detail:
              "The backend restarted while it was running. Resume it from its saved record, or start again.",
          });
    case "completed": {
      const passed = view.finalRegression.filter(
        (entry) => entry.passed,
      ).length;
      const total = view.finalRegression.length;
      const clean = total > 0 && passed === total;
      return status({
        actor: "done",
        headline: total
          ? `Run complete · plan v${view.planVersion} passes ${passed} of ${total} executed checks`
          : "Run complete",
        detail: view.converged
          ? `${convergedText(view)}.`
          : clean
            ? "Every failure the Verifier found was fixed and re-verified."
            : total
              ? "Some executed checks still fail. See the report for unresolved risks."
              : "",
      });
    }
    default:
      if (view.waiting !== null)
        return status({
          actor: "system",
          headline: `Waiting ${formatWait(view.waiting)} for ${limitCopy(view.source).waitingFor}`,
          detail: limitCopy(view.source).waitingDetail,
          working: true,
        });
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
  const finished =
    seen.length > 0 &&
    seen.length === views.length &&
    seen.every((view) => ["completed", "failed"].includes(view.phase));
  const domain = seen[0]?.request.domain;

  const milestone: Record<
    StepId,
    { done: boolean; caption: string; off: string }
  > = {
    decision: {
      done: seen.some((view) => view.events.length > 0),
      caption: domain ? domainLabel(domain) : "",
      off: "",
    },
    attack: {
      done: rounds.length > 0,
      caption: plural(rounds.length, "attack"),
      off: "",
    },
    proof: {
      done: results.length > 0,
      caption: `${plural(failures.length, "failure")} verified`,
      off: "",
    },
    fix: {
      done: fixed > 0,
      caption: `${plural(fixed, "fix", "fixes")} verified`,
      off:
        finished && results.length > 0
          ? failures.length
            ? "Failures remain"
            : "Nothing needed fixing"
          : "",
    },
    lesson: {
      done: stored > 0,
      caption: `${plural(stored, "lesson")} stored`,
      off: memoryOff
        ? "Needs Memory ON"
        : finished && results.length > 0
          ? failures.length
            ? "Nothing was stored"
            : "Nothing to store"
          : "",
    },
    reuse: {
      done: foreign.length > 0,
      caption: `${plural(new Set(foreign.map((l) => l.id)).size, "lesson")} from ${[...new Set(foreign.map((l) => domainLabel(l.domain)))].join(", ")}`,
      off: memoryOff ? "Needs Memory ON" : "",
    },
  };

  return STORY.map(({ id, label, blurb }) => {
    const { done, caption, off } = milestone[id];
    return {
      id,
      label,
      blurb,
      caption: done ? caption : off,
      state: done ? "done" : off ? "off" : "pending",
      current: id === active,
    };
  });
}
