import type { CaseContext } from "../types";

// An authored case, as a run of the closest world carries it (the ticket-booking recording has
// these three tests). It exists for tests of the report and the pages around it; it is never
// shown as the reading of a model.
const PLAN_TESTS = [
  ["TK-DUP-ALLOCATION", "concurrent-allocation"],
  ["TK-PAY-AFTER-EXPIRY", "async-payment-after-reservation-expiry"],
  ["TK-CANCEL-BOOK-RACE", "race"],
] as const;

export function caseContext(extra: Partial<CaseContext> = {}): CaseContext {
  return {
    analysis_id: "a".repeat(32),
    source: "model",
    model: "gemini-test",
    restatement: "A hospital wants to assign beds without double booking.",
    classes: [
      {
        failure_class: "concurrent-allocation",
        reason: "Two nurses can take the same bed.",
        confidence: "high",
      },
      {
        failure_class: "capacity-overload",
        reason: "Admissions spike at night.",
        confidence: "low",
      },
    ],
    unknowns: ["How many beds there are."],
    cannot_test: ["Clinical safety."],
    plan: {
      world: "ticketing",
      world_reason: "Beds behave like seats.",
      fit: "partial",
      analyst_fit: "strong",
      fit_note:
        "The analyst called the fit strong, but 1 of 2 failure classes…",
      tests: PLAN_TESTS.map(([id, failure_class]) => ({
        id,
        failure_class,
        description: `The catalog's line for ${id}.`,
      })),
      covers: ["concurrent-allocation"],
      untestable: ["capacity-overload"],
      closest_only: false,
    },
    answers: [{ question: "How many nurses assign beds?", answer: "Two" }],
    ...extra,
  };
}
