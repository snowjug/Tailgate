import type { RunEvent } from "../types";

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
  completed: 0,
};

export const CHAPTER_HOLD_MS = 1800;

export function dwell(event: RunEvent, next: RunEvent | undefined): number {
  if (event.kind === "test_result" && next?.kind === "test_result") return 550;
  if (event.kind === "swarm" && next?.kind === "swarm") return 250;
  return DWELL_MS[event.kind] ?? 700;
}

// Time still to wait before the next event may be revealed. Events that arrive late
// (a real model is slow) are never delayed: the hold has already elapsed.
export function revealDelay(
  events: RunEvent[],
  revealed: number,
  lastRevealAt: number,
  now: number,
): number {
  if (revealed <= 0 || revealed >= events.length) return 0;
  return Math.max(
    0,
    lastRevealAt + dwell(events[revealed - 1], events[revealed]) - now,
  );
}
