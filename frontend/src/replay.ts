import ecommerce from "../../results/scripted-ec291f4620b4411b94cc8bea15cdb57c/0-on-ecommerce.json";
import ticketing from "../../results/scripted-ec291f4620b4411b94cc8bea15cdb57c/0-on-ticketing.json";
import type { Domain, RunRecord } from "./types";

// Both records come from the same benchmark repetition: the three lessons that the
// e-commerce run retained are the ones the ticketing run recalls, by id.
export function recordedRun(domain: Domain): RunRecord {
  return structuredClone(
    domain === "ecommerce" ? ecommerce : ticketing,
  ) as unknown as RunRecord;
}

export function recordedStory(): RunRecord[] {
  return [recordedRun("ecommerce"), recordedRun("ticketing")];
}
