import type { RunEvent } from "../types";
import { resultOf, resultsOf, roundOf } from "./events";

export type Outcome = "failed" | "passed" | "pending";

// One stretch of the run on the film strip. `start` and `end` are positions on the scrubber (the
// number of events revealed), so the frames tile it from 0 to the number of events.
export interface Frame {
  // The setup before the first round, a round, or the memory writes after the last one.
  part: "opening" | "round" | "closing";
  round: number | null;
  start: number;
  end: number;
  // What the Verifier found when it ran the round's tests.
  found: Outcome;
  // What it found when it ran them again after the revision; null while there was no re-run.
  after: Outcome | null;
  // Where in the frame the revision begins, from 0 to 1: the attack comes before it, the fix after.
  split: number;
}

function outcomeOf(results: Array<{ passed: boolean } | null>): Outcome {
  const seen = results.filter((result) => result !== null);
  if (seen.length === 0) return "pending";
  return seen.every((result) => result.passed) ? "passed" : "failed";
}

// Read from the recorded events only: a round is rose when a test failed in it and emerald when
// every test passed, and the re-run after the revision shows whether the fix held.
export function framesOf(events: RunEvent[]): Frame[] {
  const rounds = events.map(roundOf);
  const first = rounds.findIndex((round) => round !== null);
  if (first < 0) return [];
  const last =
    rounds.length -
    1 -
    [...rounds].reverse().findIndex((round) => round !== null);

  const frames: Frame[] = [];
  const cut = (
    part: Frame["part"],
    round: number | null,
    from: number,
    to: number,
  ) => {
    const slice = events.slice(from, to);
    const attacked = slice.filter(
      (event) => event.kind === "test_result" || event.kind === "swarm",
    );
    const rerun = slice.filter((event) => event.kind === "regression");
    const revision = slice.findIndex(
      (event) => event.kind === "revision" || event.kind === "regression",
    );
    frames.push({
      part,
      round,
      start: from,
      end: to,
      found:
        part === "round"
          ? outcomeOf(
              attacked.flatMap((event) => [
                resultOf(event),
                ...resultsOf(event),
              ]),
            )
          : "pending",
      after:
        part === "round" && rerun.length > 0
          ? outcomeOf(rerun.flatMap(resultsOf))
          : null,
      split: revision < 0 ? 1 : revision / (to - from),
    });
  };

  if (first > 0) cut("opening", null, 0, first);
  let open = first;
  let round = rounds[first] as number;
  for (let index = first + 1; index <= last + 1; index++) {
    const next = index <= last ? rounds[index] : null;
    if (index <= last && (next === null || next === round)) continue;
    cut("round", round, open, index);
    open = index;
    if (next !== null) round = next;
  }
  if (last + 1 < events.length) cut("closing", null, last + 1, events.length);
  return frames;
}

// How much of a frame has been revealed, from 0 to 1.
export function filled(frame: Frame, revealed: number): number {
  const length = frame.end - frame.start;
  return length <= 0
    ? 0
    : Math.max(0, Math.min(1, (revealed - frame.start) / length));
}
