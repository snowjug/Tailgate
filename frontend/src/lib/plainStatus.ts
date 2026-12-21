import type { Words } from "../copy/words";
import type { Narration } from "../narrator/narrate";
import { NARRATOR } from "../copy/narrator";
import { describeRunError } from "./errors";
import { formatWait } from "./format";
import type { Actor, NowStatus, StatusContext, StepId } from "./narrative";
import { limitCopy } from "./providers";
import { pauseDetail } from "./narrative";
import { resultOfRun } from "./result";
import type { RunView } from "./runView";

// In the Plain view the one line that says what is happening is the narrator's: the same words as
// the caption in the Arena, so the status capsule on the other screens never says it differently.

const ACTOR: Record<string, Actor> = {
  planner: "strategist",
  attacker: "nemesis",
  referee: "verifier",
  memory: "historian",
  crowd: "system",
  system: "system",
};

const STEP: Record<string, StepId> = {
  started: "decision",
  recalled: "decision",
  strategy: "decision",
  attack: "attack",
  test_result: "proof",
  swarm: "proof",
  regression: "proof",
  converged: "proof",
  revision: "fix",
  retained: "lesson",
  memory_readonly: "lesson",
};

function status(
  partial: Pick<NowStatus, "actor" | "headline"> & Partial<NowStatus>,
): NowStatus {
  return {
    detail: "",
    outcome: null,
    step: null,
    round: null,
    rounds: null,
    place: null,
    converged: false,
    working: false,
    ...partial,
  };
}

export function plainStatus(
  view: RunView | null,
  narration: Narration,
  words: Words,
  context: StatusContext = {},
): NowStatus {
  if (context.notice)
    return status({
      actor: "problem",
      headline: view
        ? "The connection to the server was lost"
        : "The run could not start",
      detail: context.notice,
    });
  if (!view && context.starting && context.recorded)
    return status({
      actor: "system",
      headline: "Loading the recorded example",
      detail: "A saved run, played back here. Nothing is sent to a server.",
      step: "decision",
      working: true,
    });
  if (!view && context.starting)
    return status({
      actor: "system",
      headline: "Sending your plan to the server",
      detail: "The run starts as soon as the server accepts it.",
      step: "decision",
      working: true,
    });
  if (!view)
    return status({
      actor: "system",
      headline: "No run yet",
      detail: NARRATOR.noRun,
    });
  const place =
    narration.round && narration.rounds
      ? NARRATOR.round(narration.round, narration.rounds)
      : null;
  switch (view.phase) {
    case "queued":
      return status({
        actor: "system",
        headline: "Waiting for the server to start the run",
        detail: "The run is queued.",
        working: true,
      });
    case "failed":
      return status({
        actor: "problem",
        headline: "The run stopped because something went wrong",
        detail: view.errors[0]
          ? describeRunError(view.errors[0], view.source).message
          : "The server reported a problem.",
      });
    case "interrupted":
      return view.paused
        ? status({
            actor: "system",
            headline: limitCopy(view.source, "plain").pausedTitle,
            detail: pauseDetail(view.paused, view.source),
          })
        : status({
            actor: "problem",
            headline: "The run stopped before it finished",
            detail:
              "The server restarted while it was running. Carry on from the saved run, or start again.",
          });
    case "completed": {
      const card = resultOfRun(view, words, context.recorded);
      return status({
        actor: "done",
        headline: card.headline,
        detail: card.summary,
        round: narration.round,
        rounds: narration.rounds,
        converged: view.converged !== null,
      });
    }
    default: {
      if (view.waiting !== null)
        return status({
          actor: "system",
          headline: `Waiting ${formatWait(view.waiting)} for ${limitCopy(view.source, "plain").waitingFor}`,
          detail: limitCopy(view.source, "plain").waitingDetail,
          working: true,
        });
      const line = narration.caption;
      return status({
        actor: line ? (ACTOR[line.actor] ?? "system") : "system",
        headline: line?.now ?? line?.text ?? NARRATOR.waitingStart,
        detail: line?.text ?? "",
        step: line ? (STEP[line.kind] ?? null) : "decision",
        round: narration.round,
        rounds: narration.rounds,
        place,
        converged: view.converged !== null,
        working: true,
      });
    }
  }
}
