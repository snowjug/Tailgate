import type { RunView } from "../lib/runView";
import { deriveRun } from "../lib/runView";
import type { CaseContext, Domain } from "../types";
import { caseContext } from "./cases";
import { worldRun } from "./worldRuns";

// A finished run of one of the five worlds, as the run of a visitor's own case that was matched to
// that world: the case names the world and the tests the run played. For tests of what the Case
// report says in every world, so that no world's measurements are left to chance.
export function caseRunOf(
  domain: Domain,
  stated = false,
): { shown: RunView; context: CaseContext } {
  const record = worldRun(domain);
  const shown = deriveRun(record, record.events.length)!;
  const played = new Map<string, string>();
  for (const round of shown.rounds)
    for (const row of round.tests)
      if (row.result) played.set(row.testId, row.result.failure_class);
  const base = caseContext();
  const context = caseContext({
    plan: {
      ...base.plan,
      world: domain,
      tests: [...played].map(([id, failure_class]) => ({
        id,
        failure_class,
        description: `The catalog's line for ${id}.`,
      })),
    },
    assumptions: stated
      ? [
          {
            knob: "concurrency",
            label: "Concurrent actors",
            value: 12,
            phrase: "12 at once",
            source: "visitor",
          },
          {
            knob: "confirmation_ratio",
            label: "Confirmation time",
            value: 1.5,
            phrase: "confirmation 1.5x the hold",
            source: "suggested",
          },
        ]
      : [],
  });
  return { shown: { ...shown, case: context }, context };
}
