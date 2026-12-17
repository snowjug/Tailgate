import ecommerce from "../../../results/scripted-ec291f4620b4411b94cc8bea15cdb57c/0-on-ecommerce.json";
import ticketing from "../../../results/scripted-ec291f4620b4411b94cc8bea15cdb57c/0-on-ticketing.json";
import type { Domain, RunRecord } from "../types";

// The first generation of recorded runs (a scripted benchmark repetition): a Strategist-drafted first
// plan, no converged event and no memory calls. The unit tests keep using them as fixtures, reshaped
// by ./records.ts into what the current backend emits, so both generations of record stay covered.
// The app itself replays the story in results/story (see ../replay.ts).
export function recordedRun(domain: Domain): RunRecord {
  return structuredClone(
    domain === "ecommerce" ? ecommerce : ticketing,
  ) as unknown as RunRecord;
}

export function recordedStory(): RunRecord[] {
  return [recordedRun("ecommerce"), recordedRun("ticketing")];
}
