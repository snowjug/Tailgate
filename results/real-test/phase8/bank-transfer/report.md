# Case report

## Your case

> Wexcombe Savings experiences duplicate transfers from double taps and delayed confirmations arriving after reservations expire.

Read by: Read by gemini-3.5-flash-lite; the model's words are labelled as its own.

Your answers:

- How does the system handle duplicate transfer requests? Idempotency keys
- What happens when a confirmation arrives after a reservation expires? Funds are refunded

## What we tested and why

- World: E-commerce, the closest of the worlds (The e-commerce simulator handles payment confirmations, duplicate callbacks, and reservation expirations.)
- Fit: strong. Every failure class named for your case has a test in this world.
- Duplicate event (high confidence; Customers tap Send twice, causing the same transfer request to be submitted multiple times.): tested by EC-DUPLICATE-CALLBACK
- Async payment after reservation expiry (high confidence; Reservations time out while confirmations are still in transit from the payment network.): tested by EC-RESERVATION-EXPIRY

## PROVED

_The Verifier executed it in a simulator; the numbers come from that execution._

- **EC-RESERVATION-EXPIRY**: Payment confirms after an inventory hold has expired and stock is resold. It failed first, and passed in the final check.
  - Before: failed with no countermeasure.
  - Violated: 2 customers hold the same stock unit \(limit 1\)
  - Violated: the late payment re-claimed a stock unit after its inventory hold expired
  - Violated: the payment for an expired inventory hold was never refunded
  - Violated: payment state is 'paid' but its reservation expired \(expected 'refunded'\)
  - After: passed with atomic reservation updates, dedupe events, idempotency keys, payment reconciliation, reservation validation, state transition rules.
  - Customers holding the same stock unit: 2, then 1
  - Payment refunded: no, then yes
  - Expired payer re-claimed the stock unit: yes, then no
- **EC-DUPLICATE-CALLBACK**: Concurrent workers receive repeated and distinct payment confirmations. It failed first, and passed in the final check.
  - Before: failed with no countermeasure.
  - Violated: 5 orders were created for 1 payment
  - Violated: 3 stock unit allocations were made for one payment \(expected 1\)
  - After: passed with atomic reservation updates, dedupe events, idempotency keys, payment reconciliation, reservation validation, state transition rules.
  - Stock allocations for one payment: 3, then 1
  - Orders created: 5, then 1
  - Payments received: 1, then 1

## MAPPED

_The case's failure class matches one proved in the closest simulator: it shows how that class behaves there, not how your system behaves._

Proved in the E-commerce simulator, the closest match, fit strong: this shows how those failure classes behave there, not how your system behaves.

## HYPOTHETICAL

_Model reasoning that was not executed. It carries no numbers and is never stored in memory. Figures a model wrote are removed: the only numbers in this report are the Verifier's._

- **HYPOTHETICAL** First round, the Nemesis supposed: Duplicate transfer requests and late-arriving payment confirmations for expired reservations can lead to double-spending or inconsistent ledger states because idempotency keys and asynchronous refunds may not be atomically bound to the transfer reservation lifecycle.
- **HYPOTHETICAL** Second round, the Nemesis supposed: Concurrent duplicate callback events and late-arriving asynchronous payment confirmations can bypass current reservation lifecycles and idempotency checks, leading to duplicate stock allocations and unauthorized resource re-claims after expiration.
- **HYPOTHETICAL** Third round, the Nemesis supposed: The failure classes of duplicate-event and async-payment-after-reservation-expiry remain unmitigated because concurrent callbacks and late payment confirmations bypass existing idempotency checks and reservation lifecycles.

## Not tested

- Tests of this world that are not part of your case and did not run: EC-LOAD-TIMEOUT.
- Not known (the analyst's words): The exact ledger behavior when a reservation times out.
- Not known (the analyst's words): Whether idempotency keys are used for transfer submissions.
- Cannot be tested here (the analyst's words): Actual mobile app user tapping behavior.
- Cannot be tested here (the analyst's words): Proprietary payment network latency characteristics.

## What to do next

With the final plan, 2 of 2 executed tests passed in the final check. The Verifier ran each test against the whole plan, never one countermeasure alone, so this shows the plan holds, not which part of it mattered.

- **idempotency keys**: Give each operation a unique key, so a repeat is recognised and applied once. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **state transition rules**: Allow only legal changes of state, so a refunded payment cannot become paid again. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **payment reconciliation**: Compare payments with reservations and refund a payment whose hold has expired. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **dedupe events**: Drop an event that has already been seen. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **atomic reservation updates**: Update an allocation in one indivisible step, so two workers cannot both take it. Added in round 2, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **reservation validation**: Check that a hold is still valid before a late payment is applied to it. Added in round 3, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree) failed.

## Scope

Synthetic deterministic system, not a production safety guarantee.

Run 78c9644568714bb283735d36c2ee984e, gemini-3.5-flash-lite \(real model; the Verifier is real\), Memory ON, 3 rounds.
