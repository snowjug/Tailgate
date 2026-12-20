import type { Decision, Domain, TestResult } from "../types";
import { sentence } from "./labels";
import type { RoundView } from "./runView";

export interface EvidenceStat {
  key: string;
  label: string;
  before: string;
  after: string | null;
  changed: boolean;
}

export interface TraceStep {
  at: string | null;
  text: string;
  count: number;
}

type EvidenceValue = string | number | boolean;

const unit = (domain: Domain) =>
  domain === "ticketing" ? "seat" : "stock unit";

const LABELS: Record<string, (domain: Domain) => string> = {
  orders: () => "Orders in the burst",
  capacity: () => "Payment workers available",
  timeout_rate: () => "Payments that timed out",
  retries: () => "Customer retries",
  holders: (domain) => `Customers holding the same ${unit(domain)}`,
  expired_payer_holds_unit: (domain) =>
    `Expired payer re-claimed the ${unit(domain)}`,
  refunded: () => "Payment refunded",
  in_time: () => "Confirmed before the hold expired",
  payment_state: () => "Payment state",
  payments: () => "Payments received",
  claims: (domain) =>
    domain === "ticketing" ? "Bookings created" : "Orders created",
  customers: () => "Customers competing for the seat",
  bookings: () => "Bookings committed for one seat",
  paid: () => "Customer paid",
  booked: () => "Customer got a seat",
  seat: () => "Seat owner",
  booking_a: () => "Booking A",
  booking_b: () => "Booking B",
  jobs: () => "Pipeline jobs",
  deployments: () => "Deployments applied",
  missed_renewals: () => "Lease renewals missed",
  environment_owners: () => "Pipelines deploying to the environment",
  stale_deploy_applied: () => "Deploy applied after its lease expired",
  rolled_back: () => "Expired deploy rolled back",
  release_state: () => "Release state",
  pipelines: () => "Pipelines claiming the environment",
  lock_holders: () => "Pipelines holding the lock",
  published: () => "Artifacts published",
  recorded: () => "Release records written",
  unpublished: () => "Artifacts unpublished",
  live_release: () => "Release running in the environment",
  latest_deployed: () => "Latest confirmed deploy",
  faulty_release_state: () => "Rolled-back release state",
  instructions: () => "Transfer instructions",
  postings: () => "Ledger postings made",
  spenders: () => "Payments that spent the same funds",
  expired_hold_spends_funds: () => "Expired hold spent the funds again",
  reversed: () => "Late settlement reversed",
  submissions: () => "Submissions of the transfer",
  transfers: () => "Transfers executed",
  debited: () => "Debits made",
  credited: () => "Credits posted",
  reversals: () => "Debits reversed",
  opening_balance: () => "Opening balance",
  withdrawal_amount: () => "Amount of each withdrawal",
  approved: () => "Withdrawals approved",
  balance: () => "Balance shown",
  ledger_balance: () => "Balance the ledger adds up to",
  declined_reopened: () => "Declined withdrawal posted late",
  dispatches: () => "Carrier dispatches",
  shipments: () => "Shipments created",
  slot_users: () => "Carriers using the dock slot",
  expired_carrier_uses_slot: () => "Expired carrier re-claimed the slot",
  rebooked: () => "Late shipment rebooked",
  shipment_state: () => "Shipment state",
  warehouses: () => "Warehouses allocating the last unit",
  allocations: () => "Allocations of the last unit",
  confirmed: () => "Orders confirmed",
  picked: () => "Orders picked",
  backordered: () => "Orders backordered",
  opening_stock: () => "Opening stock",
  units_removed: () => "Units removed from the shelf",
  stock_recorded: () => "Stock the record shows",
  stock_expected: () => "Stock expected",
  cancelled_pick_reopened: () => "Cancelled pick confirmed again",
};

const OVERRIDES: Record<string, Record<string, string>> = {
  "EC-DUPLICATE-CALLBACK": { holders: "Stock allocations for one payment" },
};

// Most telling first when nothing changed between the failing run and its re-run.
const PRIORITY = [
  "timeout_rate",
  "holders",
  "bookings",
  "claims",
  "deployments",
  "lock_holders",
  "environment_owners",
  "live_release",
  "recorded",
  "postings",
  "transfers",
  "spenders",
  "shipments",
  "allocations",
  "slot_users",
  "ledger_balance",
  "stock_recorded",
  "debited",
  "confirmed",
  "retries",
  "refunded",
  "expired_payer_holds_unit",
  "paid",
  "booked",
  "payment_state",
  "booking_a",
  "seat",
  "capacity",
  "customers",
  "payments",
  "orders",
  "booking_b",
];

export function violationsOf(result: TestResult): string[] {
  if (result.passed) return [];
  const clauses = (result.violations ?? []).filter(Boolean);
  return clauses.length
    ? clauses.map(sentence)
    : [`The invariant “${result.invariant}” was violated.`];
}

export function evidenceLabel(key: string, result: TestResult): string {
  const override = OVERRIDES[result.test_id]?.[key];
  if (override) return override;
  const label = LABELS[key];
  return label ? label(result.domain) : sentence(key.replaceAll("_", " "));
}

export function formatEvidenceValue(key: string, value: EvidenceValue): string {
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return value === "" ? "nobody" : value;
  if (/rate|ratio|fraction/.test(key) && value >= 0 && value <= 1)
    return `${Number((value * 100).toFixed(1))}%`;
  return value.toLocaleString("en-US");
}

export function evidenceStats(
  before: TestResult,
  after: TestResult | null,
  limit = 3,
): EvidenceStat[] {
  return Object.entries(before.evidence)
    .filter(([key]) => key !== "valid")
    .map(([key, value], index) => {
      const next = after?.evidence[key];
      const changed = next !== undefined && next !== value;
      const rank = PRIORITY.indexOf(key);
      const kind =
        typeof value === "number" ? 2 : typeof value === "boolean" ? 1 : 0;
      return {
        index,
        score:
          (changed ? 1000 : 0) +
          kind * 100 +
          PRIORITY.length -
          (rank === -1 ? PRIORITY.length : rank),
        stat: {
          key,
          label: evidenceLabel(key, before),
          before: formatEvidenceValue(key, value),
          after: next === undefined ? null : formatEvidenceValue(key, next),
          changed,
        },
      };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.stat);
}

export function traceSteps(trace: string[]): TraceStep[] {
  const steps: TraceStep[] = [];
  for (const line of trace) {
    const match = /^\s*(\d+(?:\.\d+)?)\s*:\s*(.*)$/.exec(line);
    const at = match ? `${Number(match[1]).toFixed(2)}s` : null;
    const text = match ? match[2] : line;
    const previous = steps[steps.length - 1];
    if (previous && previous.text === text && previous.at === at) {
      previous.count += 1;
    } else {
      steps.push({ at, text, count: 1 });
    }
  }
  return steps;
}

export function addedCountermeasures(
  before: TestResult,
  after: TestResult | null,
): string[] {
  return after
    ? after.countermeasures.filter((id) => !before.countermeasures.includes(id))
    : [];
}

export type SwarmState = "none" | "shown" | "off" | "pending" | "missing";

// What the hypothetical-consequences panel of a round should say. Absence is never blank.
export function swarmState(request: Decision, round: RoundView): SwarmState {
  const failed = round.tests.some((row) => row.result && !row.result.passed);
  if (!failed) return "none";
  if (request.swarm === false) return "off";
  if (round.consequences.length) return "shown";
  return round.regression ? "missing" : "pending";
}
