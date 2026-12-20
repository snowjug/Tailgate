import { countermeasureLabel } from "./labels";

// What each countermeasure of the catalog is, in plain words. These describe the protection, never
// a result: whether it held is the Verifier's to say, in the run's own events.
export const COUNTERMEASURE_WORDS: Record<string, string> = {
  reservation_validation:
    "Check that a hold is still valid before a late payment is applied to it.",
  payment_reconciliation:
    "Compare payments with reservations and refund a payment whose hold has expired.",
  state_transition_rules:
    "Allow only legal changes of state, so something that has ended (cancelled, refunded, rolled back) cannot come back.",
  idempotency_keys:
    "Give each operation a unique key, so a repeat is recognised and applied once.",
  dedupe_events: "Drop an event that has already been seen.",
  waiting_queue:
    "Queue demand instead of rejecting it when every worker is busy.",
  capacity_increase: "Add processing capacity for the burst.",
  atomic_reservation_updates:
    "Update an allocation in one indivisible step, so two workers cannot both take it.",
  atomic_seat_updates:
    "Update a seat's owner in one indivisible step, so two customers cannot both book it.",
  compensating_refund:
    "Refund a payment automatically when what was paid for could not be delivered.",
  lease_validation:
    "Check that a lock lease is still valid before a deploy is applied.",
  deploy_reconciliation:
    "Compare what was deployed with the release records and correct a mismatch.",
  release_state_machine:
    "Allow only legal release state changes, so a rolled-back release stays rolled back.",
  atomic_environment_lock:
    "Take an environment's lock in one indivisible step, so only one pipeline holds it.",
  compensating_unpublish:
    "Unpublish an artifact when its release record could not be written.",
  hold_validation:
    "Check that a funds hold is still valid before a late settlement is applied to it.",
  settlement_reconciliation:
    "Compare settlements with funds holds and reverse a settlement whose hold has expired.",
  ledger_state_machine:
    "Allow only legal changes of state, so a reversed payment or a declined withdrawal cannot come back.",
  atomic_ledger_update:
    "Update a ledger record in one indivisible step, so two writers cannot both succeed.",
  compensating_reversal:
    "Reverse a debit automatically when its credit could not be posted.",
  slot_validation:
    "Check that a dock slot reservation is still valid before a late pickup notice is applied to it.",
  pickup_reconciliation:
    "Compare pickup notices with dock slot reservations and rebook a shipment whose reservation has expired.",
  shipment_state_machine:
    "Allow only legal changes of state, so a rebooked shipment or a cancelled pick cannot come back.",
  atomic_stock_update:
    "Update a stock record in one indivisible step, so two scanners or two warehouses cannot overwrite each other.",
  compensating_backorder:
    "Backorder or refund an order automatically when no unit can be shipped.",
};

export function countermeasureWords(id: string): string {
  return (
    COUNTERMEASURE_WORDS[id] ?? `The countermeasure ${countermeasureLabel(id)}.`
  );
}
