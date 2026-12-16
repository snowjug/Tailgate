import type { Decision, Domain } from "../types";

export const SCENARIOS: Record<Domain, string> = {
  ecommerce:
    "Launch a festival flash sale on our existing payment and inventory infrastructure. Protect the customer experience when demand spikes.",
  ticketing:
    "Launch a ticket-booking platform that holds seats while customers complete payment. Prevent double bookings and inconsistent payments.",
};

export const DEFAULT_OBJECTIVES =
  "Maximize successful orders while keeping payment and allocation states consistent.";
export const DEFAULT_CONSTRAINTS =
  "Prefer existing infrastructure. Every recommendation must survive an executable test.";

export function decisionFor(
  domain: Domain,
  overrides: Partial<Decision> = {},
): Decision {
  return {
    decision: SCENARIOS[domain],
    objectives: DEFAULT_OBJECTIVES,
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

// The guided story: the lesson stored by e-commerce is recalled by ticket booking.
export function storyDecisions(): Decision[] {
  return [
    decisionFor("ecommerce", { memory: true }),
    decisionFor("ticketing", { memory: true }),
  ];
}
