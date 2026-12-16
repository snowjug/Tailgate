import ecommerce from "../../results/scripted-4aa1025b85b142838510af54cb839f66/0-off-ecommerce.json";
import ticketing from "../../results/scripted-4aa1025b85b142838510af54cb839f66/0-on-ticketing.json";
import type { Domain, RunRecord } from "./types";

export function recordedRun(domain: Domain): RunRecord {
  return structuredClone(
    domain === "ecommerce" ? ecommerce : ticketing,
  ) as unknown as RunRecord;
}

export function recordedPrefix(run: RunRecord, eventCount: number): RunRecord {
  const events = run.events.slice(0, eventCount);
  const completed = events.some((event) => event.kind === "completed");
  return {
    ...run,
    events,
    status: completed ? run.status : "running",
    rounds: run.rounds.filter((round) =>
      events.some(
        (event) =>
          event.kind === "regression" && event.data.round === round.number,
      ),
    ),
    final_regression: completed ? run.final_regression : [],
    final_strategy: completed ? run.final_strategy : null,
    report: completed ? run.report : {},
    retained: completed ? run.retained : [],
  };
}
