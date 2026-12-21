import banking from "../../../results/demo/world-banking.json";
import devops from "../../../results/demo/world-devops.json";
import logistics from "../../../results/demo/world-logistics.json";
import ecommerce from "../../../results/story/ecommerce.json";
import ticketing from "../../../results/story/ticketing.json";
import type { Domain, RunRecord } from "../types";

// One finished run of each world, as the server recorded it: the e-commerce and ticketing runs are
// the committed story (Memory ON, a real Hindsight bank), the others are scripted runs with Memory OFF.
// Tests of what the interface says about a run use all five, so no world is left to chance.
const RECORDS = { ecommerce, ticketing, devops, banking, logistics };

export const WORLD_DOMAINS = Object.keys(RECORDS) as Domain[];

export function worldRun(domain: Domain): RunRecord {
  return structuredClone(RECORDS[domain]) as unknown as RunRecord;
}
