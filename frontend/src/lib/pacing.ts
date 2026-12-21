import type { Provider, RunEvent } from "../types";
import { resultOf } from "./events";
import { isReal } from "./providers";

// Scripted runs finish in about two seconds, so their events arrive as one burst.
// Each event is held on screen for a beat so a viewer can follow the story.
const DWELL_MS: Record<string, number> = {
  started: 500,
  recalled: 900,
  strategy: 650,
  attack: 800,
  test_result: 900,
  swarm: 350,
  revision: 800,
  regression: 900,
  retained: 700,
  error: 600,
  resumed: 700,
  converged: 900,
  completed: 0,
};

export const CHAPTER_HOLD_MS = 1800;

// A failure the Verifier proved is the moment of the story: the camera moves in on the broken
// shield and the number that broke counts up, so it is held longer than any other event.
export const KILL_HOLD_MS = 1900;
const KILL_HOLD_MORE_MS = 1300;

export function dwell(event: RunEvent, next: RunEvent | undefined): number {
  if (event.kind === "test_result" && resultOf(event)?.passed === false)
    return next?.kind === "test_result" ? KILL_HOLD_MORE_MS : KILL_HOLD_MS;
  if (event.kind === "test_result" && next?.kind === "test_result") return 550;
  if (event.kind === "swarm" && next?.kind === "swarm") return 250;
  // The status after a re-run predicts another round; do not hold that guess on screen.
  if (event.kind === "regression" && next?.kind === "converged") return 300;
  return DWELL_MS[event.kind] ?? 700;
}

// Time still to wait before the next event may be revealed. Events that arrive late
// (a real model is slow) are never delayed: the hold has already elapsed. `reading` holds how long
// the narrator's line for an event needs to be read: an event is held at least that long, so a
// sentence is never taken off the screen before it can be read.
export function revealDelay(
  events: RunEvent[],
  revealed: number,
  lastRevealAt: number,
  now: number,
  reading?: ReadonlyMap<number, number>,
): number {
  if (revealed <= 0 || revealed >= events.length) return 0;
  const shown = events[revealed - 1];
  const hold = Math.max(
    dwell(shown, events[revealed]),
    reading?.get(shown.sequence) ?? 0,
  );
  return Math.max(0, lastRevealAt + hold - now);
}

export const MODEL_WAIT_MS = 20_000;

interface WaitInput {
  source: Provider;
  phase: "queued" | "running" | "completed" | "failed" | "interrupted";
  following: boolean;
  caughtUp: boolean;
  idleMs: number;
}

// A real model may be held back by its provider's limits, or just be slow. The only signal is
// silence: nothing new has arrived for a while although every received event has been shown.
export function isWaitingForModel({
  source,
  phase,
  following,
  caughtUp,
  idleMs,
}: WaitInput): boolean {
  return (
    isReal(source) &&
    following &&
    caughtUp &&
    (phase === "queued" || phase === "running") &&
    idleMs >= MODEL_WAIT_MS
  );
}
