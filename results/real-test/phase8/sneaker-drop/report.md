# Case report

## Your case

> Quillfeather Sneakers experiences oversold pairs and double charges due to slow payment confirmations, reservation expiry, and redelivered callbacks.

Read by: Read by gemini-3.5-flash-lite; the model's words are labelled as its own.

Your answers:

- Are the double charges primarily caused by payment retries or duplicate webhook delivery? Duplicate webhooks
- What database isolation level is currently used for inventory holds? Read committed

## What we tested and why

- World: E-commerce, the closest of the worlds (The case describes an e-commerce web shop selling limited-edition shoes with payment processor limits and inventory holds.)
- Fit: partial. At least half of the failure classes named for your case have a test here. The analyst called the fit strong, but 3 of 4 failure classes named for this case have a test in this world, so it is partial.
- Capacity overload (high confidence; About 30000 shoppers try to pay while the payment service handles about 1000 requests simultaneously.): tested by EC-LOAD-TIMEOUT
- Async payment after reservation expiry (high confidence; Holds last 15 minutes but payment confirmation can take up to 20 minutes, causing late confirmations.): tested by EC-RESERVATION-EXPIRY
- Duplicate event (high confidence; The payment provider sends each confirmation again up to 5 times when it does not hear back quickly.): tested by EC-DUPLICATE-CALLBACK
- Payment without resource (medium confidence; Past drops resulted in double charges and oversold pairs indicating money moved without valid delivery.): no test in this world
- Assumptions: 1,000 workers (suggested from your case), 5 redeliveries (suggested from your case). Every other value is the simulator's own default.

## PROVED

_The Verifier executed it in a simulator; the numbers come from that execution._

- **EC-LOAD-TIMEOUT**: A burst of orders arrives at a finite-capacity payment processor. Run at 1,000 workers. It failed and still fails in the final check.
  - Before: failed with no countermeasure.
  - Violated: 90.0% of 10,000 payments timed out \(limit 1%\)
  - Violated: 9,000 customer retries re-entered the system
  - After: failed with atomic reservation updates, dedupe events, payment reconciliation, reservation validation, state transition rules, waiting queue.
  - Payments that timed out: 90%, then 70%
  - Customer retries: 9,000, then 7,000
  - Payment workers available: 1,000, then 1,000
- **EC-RESERVATION-EXPIRY**: Payment confirms after an inventory hold has expired and stock is resold. It failed first, and passed in the final check.
  - Before: failed with no countermeasure.
  - Violated: 2 customers hold the same stock unit \(limit 1\)
  - Violated: the late payment re-claimed a stock unit after its inventory hold expired
  - Violated: the payment for an expired inventory hold was never refunded
  - Violated: payment state is 'paid' but its reservation expired \(expected 'refunded'\)
  - After: passed with atomic reservation updates, dedupe events, payment reconciliation, reservation validation, state transition rules, waiting queue.
  - Customers holding the same stock unit: 2, then 1
  - Payment refunded: no, then yes
  - Expired payer re-claimed the stock unit: yes, then no
- **EC-DUPLICATE-CALLBACK**: Concurrent workers receive repeated and distinct payment confirmations. Run at 5 redeliveries. It failed and still fails in the final check.
  - Before: failed with dedupe events, reservation validation, state transition rules, waiting queue.
  - Violated: 2 orders were created for 1 payment
  - Violated: 3 stock unit allocations were made for one payment \(expected 1\)
  - After: failed with atomic reservation updates, dedupe events, payment reconciliation, reservation validation, state transition rules, waiting queue.
  - Stock allocations for one payment: 3, then 1
  - Orders created: 2, then 2
  - Payments received: 1, then 1

## MAPPED

_The case's failure class matches one proved in the closest simulator: it shows how that class behaves there, not how your system behaves._

Proved in the E-commerce simulator, the closest match, fit partial: this shows how those failure classes behave there, not how your system behaves. The numbers you stated were run as stated: they are your assumptions, not measurements of your system.

## HYPOTHETICAL

_Model reasoning that was not executed. It carries no numbers and is never stored in memory. Figures a model wrote are removed: the only numbers in this report are the Verifier's._

- **HYPOTHETICAL** First round, the Nemesis supposed: A high concurrency burst will overwhelm the payment processor capacity, while asynchronous payment confirmations will arrive after inventory holds expire, leading to oversold stock.
- **HYPOTHETICAL** Second round, the Nemesis supposed: Even with the waiting queue and reservation validation in place, duplicate payment webhook deliveries will still cause double charges and incorrect state updates because event deduplication has not been tested or verified yet.
- **HYPOTHETICAL** Third round, the Nemesis supposed: The system still suffers from capacity overload and asynchronous payment race conditions despite existing countermeasures.

## Not tested

- No test of Payment without resource in this world.
- Not known (the analyst's words): The exact database technology and transaction isolation levels used by the shop.
- Not known (the analyst's words): The internal architecture of the payment service queue and timeout settings.
- Not known (the analyst's words): How webhook idempotency keys are currently handled or stored.
- Cannot be tested here (the analyst's words): External bank API behavior during actual peak load surges.
- Cannot be tested here (the analyst's words): Third-party network latency fluctuations between the provider and the shop web server.

## What to do next

With the final plan, 1 of 3 executed tests passed in the final check. Still failing: EC-LOAD-TIMEOUT, EC-DUPLICATE-CALLBACK. The Verifier ran each test against the whole plan, never one countermeasure alone, so this shows the plan holds, not which part of it mattered.

- **waiting queue**: Queue demand instead of rejecting it when every worker is busy. Added in round 1, after EC-LOAD-TIMEOUT (Timeout rate \<= 1% and no retry storm), EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree) failed.
- **reservation validation**: Check that a hold is still valid before a late payment is applied to it. Added in round 1, after EC-LOAD-TIMEOUT (Timeout rate \<= 1% and no retry storm), EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree) failed.
- **state transition rules**: Allow only legal changes of state, so something that has ended \(cancelled, refunded, rolled back\) cannot come back. Added in round 1, after EC-LOAD-TIMEOUT (Timeout rate \<= 1% and no retry storm), EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree) failed.
- **dedupe events**: Drop an event that has already been seen. Added in round 1, after EC-LOAD-TIMEOUT (Timeout rate \<= 1% and no retry storm), EC-RESERVATION-EXPIRY (No oversell; payment and fulfilment states agree) failed.
- **payment reconciliation**: Compare payments with reservations and refund a payment whose hold has expired. Added in round 2, after EC-DUPLICATE-CALLBACK (One order and one allocation per payment) failed.
- **atomic reservation updates**: Update an allocation in one indivisible step, so two workers cannot both take it. Added in round 3, after EC-LOAD-TIMEOUT (Timeout rate \<= 1% and no retry storm) failed.

## Scope

Synthetic deterministic system, not a production safety guarantee.

Run ab04aaa6542b4ef3a54354abc71f78e5, gemini-3.5-flash-lite \(real model; the Verifier is real\), Memory ON, 3 rounds.
