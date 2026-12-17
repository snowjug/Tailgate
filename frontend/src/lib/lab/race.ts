import type {
  RepetitionSequence,
  SequenceAttack,
  SequenceRound,
} from "../../types";

export type Lane = "off" | "on";

export interface RaceColumn {
  round: number;
  off: SequenceAttack[];
  on: SequenceAttack[];
}

export interface LaneStats {
  attacks: number;
  failures: number;
  transferred: number;
  // The first round that attacked the failure class learned in the other domain.
  firstTransfer: number | null;
}

export interface Race {
  repetition: number;
  seed: number;
  columns: RaceColumn[];
}

export const START_MS = 450;
export const STEP_MS = 1050;
// The finished race stays put long enough to read before it runs again.
export const HOLD_MS = 3200;

// Both lanes advance one round at a time, so a column holds what each lane attacked in that round.
export function buildRace(sequence: RepetitionSequence): Race {
  const rounds = (list: SequenceRound[]) =>
    new Map(list.map((round) => [round.number, round.attacks]));
  const off = rounds(sequence.off);
  const on = rounds(sequence.on);
  const numbers = [...new Set([...off.keys(), ...on.keys()])].sort(
    (a, b) => a - b,
  );
  return {
    repetition: sequence.repetition,
    seed: sequence.seed,
    columns: numbers.map((round) => ({
      round,
      off: off.get(round) ?? [],
      on: on.get(round) ?? [],
    })),
  };
}

// What one lane has done after its first `revealed` rounds.
export function laneStats(
  race: Race,
  lane: Lane,
  revealed = race.columns.length,
): LaneStats {
  const stats: LaneStats = {
    attacks: 0,
    failures: 0,
    transferred: 0,
    firstTransfer: null,
  };
  for (const column of race.columns.slice(0, revealed)) {
    for (const attack of column[lane]) {
      stats.attacks += 1;
      if (!attack.passed) stats.failures += 1;
      if (attack.transferred) {
        stats.transferred += 1;
        stats.firstTransfer ??= column.round;
      }
    }
  }
  return stats;
}
