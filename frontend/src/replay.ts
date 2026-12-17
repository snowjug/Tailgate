import ecommerce from "../../results/story/ecommerce.json";
import ticketing from "../../results/story/ticketing.json";
import type { Domain, RunRecord } from "./types";

// Recorded by `python -m tailgate.story`: the labelled scripted agents, the real Verifier and a
// real Hindsight bank. The lessons the e-commerce run retained are the ones the ticketing run
// recalled, and every memory call carries the latency Hindsight really took.
export function recordedRun(domain: Domain): RunRecord {
  return structuredClone(
    domain === "ecommerce" ? ecommerce : ticketing,
  ) as unknown as RunRecord;
}

export function recordedStory(): RunRecord[] {
  return [recordedRun("ecommerce"), recordedRun("ticketing")];
}
