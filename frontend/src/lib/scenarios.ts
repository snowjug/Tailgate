import type { Decision, Domain, Provider } from "../types";

export const SCENARIOS: Record<Domain, string> = {
  ecommerce:
    "Launch a festival flash sale on our existing payment and inventory infrastructure. Protect the customer experience when demand spikes.",
  ticketing:
    "Launch a ticket-booking platform that holds seats while customers complete payment. Prevent double bookings and inconsistent payments.",
  devops:
    "Roll out a new release pipeline that deploys to a shared production environment.",
  banking:
    "Launch instant transfers on our existing ledger and payment network. Keep every balance exact when messages repeat, arrive late or race.",
  logistics:
    "Roll out same-day dispatch across our warehouses and carriers. Keep stock, allocations and shipments consistent when events repeat, arrive late or race.",
};

export const DEFAULT_OBJECTIVES: Record<Domain, string> = {
  ecommerce:
    "Maximize successful orders while keeping payment and allocation states consistent.",
  ticketing:
    "Maximize successful orders while keeping payment and allocation states consistent.",
  devops: "Keep environments, release records and artifacts consistent.",
  banking: "Keep balances, ledger postings and transfers consistent.",
  logistics: "Keep stock records, allocations and shipments consistent.",
};
export const DEFAULT_CONSTRAINTS =
  "Prefer existing infrastructure. Every recommendation must survive an executable test.";

export function decisionFor(
  domain: Domain,
  overrides: Partial<Decision> = {},
): Decision {
  return {
    decision: SCENARIOS[domain],
    objectives: DEFAULT_OBJECTIVES[domain],
    constraints: DEFAULT_CONSTRAINTS,
    domain,
    memory: false,
    provider: "scripted",
    seed: 42,
    max_rounds: 3,
    tests_per_round: 2,
    ...overrides,
  };
}

// The guided story: the lesson stored by e-commerce is recalled by ticket booking. A real provider
// plays it without the Swarm narration, which costs a model request per failure.
export function storyDecisions(provider: Provider = "scripted"): Decision[] {
  const players: Partial<Decision> =
    provider === "scripted" ? {} : { provider, swarm: false };
  return [
    decisionFor("ecommerce", { memory: true, ...players }),
    decisionFor("ticketing", { memory: true, ...players }),
  ];
}
