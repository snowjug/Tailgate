# Case report

## Your case

> Quillfeather Sneakers experiences oversold pairs and double charges during sneaker drops due to confirmation timing issues and retries.

Read by: Read by gemini-3.5-flash-lite; the model's words are labelled as its own.

## What we tested and why

- World: E-commerce, the closest of the worlds (The case describes an online web shop selling limited-edition physical goods with payment processing limits and inventory holds.)
- Fit: strong. Every failure class named for your case has a test in this world.
- Async payment after reservation expiry (high confidence; The hold lasts 15 minutes but payment confirmation can take up to 20 minutes, causing confirmations to arrive after expiry.): tested by EC-RESERVATION-EXPIRY
- Duplicate event (high confidence; The provider sends each confirmation again up to 5 times when it does not hear back quickly.): tested by EC-DUPLICATE-CALLBACK
- Capacity overload (high confidence; About 30,000 shoppers try to pay in the first few minutes while the payment service handles only 1,000 at the same time.): tested by EC-LOAD-TIMEOUT
- Assumptions: 3x load (set by you), 1,000 workers (suggested from your case), confirmation 1.33x the hold (set by you), 5 redeliveries (suggested from your case). Every other value is the simulator's own default.

## PROVED

_The Verifier executed it in a simulator; the numbers come from that execution._

- **EC-LOAD-TIMEOUT**: A burst of orders arrives at a finite-capacity payment processor. Run at 3x load, 1,000 workers. It failed and still fails in the final check.
  - Before: failed with atomic reservation updates, dedupe events, idempotency keys, payment reconciliation, reservation validation, state transition rules.
  - Violated: 96.7% of 30,000 payments timed out \(limit 1%\)
  - Violated: 29,000 customer retries re-entered the system
  - After: failed with atomic reservation updates, capacity increase, dedupe events, idempotency keys, payment reconciliation, reservation validation, state transition rules, waiting queue.
  - Payments that timed out: 96.7%, then 60%
  - Customer retries: 29,000, then 18,000
  - Payment workers available: 1,000, then 4,000
- **EC-RESERVATION-EXPIRY**: Payment confirms after an inventory hold has expired and stock is resold. Run at confirmation 1.33x the hold. It failed first, and passed in the final check.
  - Before: failed with no countermeasure.
  - Violated: 2 customers hold the same stock unit \(limit 1\)
  - Violated: the late payment re-claimed a stock unit after its inventory hold expired
  - Violated: the payment for an expired inventory hold was never refunded
  - Violated: payment state is 'paid' but its reservation expired \(expected 'refunded'\)
  - After: passed with atomic reservation updates, capacity increase, dedupe events, idempotency keys, payment reconciliation, reservation validation, state transition rules, waiting queue.
  - Customers holding the same stock unit: 2, then 1
  - Payment refunded: no, then yes
  - Expired payer re-claimed the stock unit: yes, then no
- **EC-DUPLICATE-CALLBACK**: Concurrent workers receive repeated and distinct payment confirmations. Run at 5 redeliveries. It failed first, and passed in the final check.
  - Before: failed with no countermeasure.
  - Violated: 7 orders were created for 1 payment
  - Violated: 3 stock unit allocations were made for one payment \(expected 1\)
  - After: passed with atomic reservation updates, capacity increase, dedupe events, idempotency keys, payment reconciliation, reservation validation, state transition rules, waiting queue.
  - Stock allocations for one payment: 3, then 1
  - Orders created: 7, then 1
  - Payments received: 1, then 1

## MAPPED

_The case's failure class matches one proved in the closest simulator: it shows how that class behaves there, not how your system behaves._

Proved in the E-commerce simulator, the closest match, fit strong: this shows how those failure classes behave there, not how your system behaves. The numbers you stated were run as stated: they are your assumptions, not measurements of your system.

## HYPOTHETICAL

_Model reasoning that was not executed. It carries no numbers and is never stored in memory. Figures a model wrote are removed: the only numbers in this report are the Verifier's._

- **HYPOTHETICAL** First round, the Nemesis supposed: Asynchronous payment confirmations arriving after reservation expiry cause oversold pairs, and duplicate callbacks trigger double charges unless idempotent handling and state validation are enforced.
- **HYPOTHETICAL** Second round, the Nemesis supposed: A surge of … shoppers exceeding the … concurrent request payment processor capacity will lead to widespread timeouts, retries, and dropped requests unless a waiting queue or capacity-bounding mechanism is introduced.
- **HYPOTHETICAL** Third round, the Nemesis supposed: Implementing a waiting queue to throttle incoming shoppers to sustainable payment capacity limits, combined with extended or decoupled inventory reservation lifecycles for pending asynchronous payments, will prevent both capacity overload timeouts and post-expiry resource re-allocations.

## Not tested

- Not known (the analyst's words): The exact database isolation level used for inventory stock checks.
- Not known (the analyst's words): Whether webhook processing is idempotent.
- Cannot be tested here (the analyst's words): Actual network latency fluctuations between the third-party payment provider and our servers.

## What to do next

With the final plan, 2 of 3 executed tests passed in the final check. Still failing: EC-LOAD-TIMEOUT. The Verifier ran each test against the whole plan, never one countermeasure alone, so this shows the plan holds, not which part of it mattered.

- **atomic reservation updates**: Update an allocation in one indivisible step, so two workers cannot both take it. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **dedupe events**: Drop an event that has already been seen. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **idempotency keys**: Give each operation a unique key, so a repeat is recognised and applied once. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **payment reconciliation**: Compare payments with reservations and refund a payment whose hold has expired. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **reservation validation**: Check that a hold is still valid before a late payment is applied to it. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **state transition rules**: Allow only legal changes of state, so something that has ended \(cancelled, refunded, rolled back\) cannot come back. Added in round 1, after EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree), EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **waiting queue**: Queue demand instead of rejecting it when every worker is busy. Added in round 2, after EC-LOAD-TIMEOUT (Timeout rate \<= 1% and no retry storm) failed.
- **capacity increase**: Add processing capacity for the burst. Added in round 3, after EC-LOAD-TIMEOUT (Timeout rate \<= 1% and no retry storm) failed.

## Scope

Synthetic deterministic system, not a production safety guarantee.

Run cad508e37fc54bf782c686fd960b2e87, gemini-3.5-flash-lite \(real model; the Verifier is real\), Memory ON, 3 rounds.
