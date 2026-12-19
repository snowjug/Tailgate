# Case report

## Your case

> Tarragon Dispatch experiences concurrent courier assignments, restaurant cancellations, and peak load surges during Friday dinner hours.

Read by: Read by gemini-3.5-flash-lite; the model's words are labelled as its own.

Your answers:

- How are couriers prevented from simultaneously accepting the exact same order? Database locks
- What happens when a restaurant cancels an order after dispatch? Courier is recalled

## What we tested and why

- World: Ticket booking, the closest of the worlds (The ticketing simulator best models concurrent resource claims and race conditions between bookings and cancellations.)
- Fit: partial. At least half of the failure classes named for your case have a test here.
- Concurrent allocation (high confidence; Multiple couriers can accept the same order at the exact same moment, risking double assignment.): tested by TK-DUP-ALLOCATION
- Capacity overload (high confidence; Thousands of orders arrive within a few minutes during the Friday dinner rush, testing system capacity.): no test in this world
- Race (high confidence; Restaurant cancellations and courier acceptance interleave, which can lead to contradictory states.): tested by TK-CANCEL-BOOK-RACE

## PROVED

_The Verifier executed it in a simulator; the numbers come from that execution._

- **TK-DUP-ALLOCATION**: Two customers concurrently attempt to book the same available seat. It failed first, and passed in the final check.
  - Before: failed with no countermeasure.
  - Violated: 4 bookings were committed for one seat \(limit 1\)
  - After: passed with atomic seat updates, state transition rules.
  - Bookings committed for one seat: 4, then 1
  - Customers competing for the seat: 4, then 4
- **TK-CANCEL-BOOK-RACE**: Cancellation, new booking and delayed confirmation interleave. It failed first, and passed in the final check.
  - Before: failed with no countermeasure.
  - Violated: seat ownership is 'nobody' although booking B was confirmed
  - Violated: cancelled booking A is 'confirmed' after a late confirmation
  - After: passed with atomic seat updates, state transition rules.
  - Booking A: confirmed, then cancelled
  - Seat owner: nobody, then b
  - Booking B: confirmed, then confirmed

## MAPPED

_The case's failure class matches one proved in the closest simulator: it shows how that class behaves there, not how your system behaves._

Proved in the Ticket booking simulator, the closest match, fit partial: this shows how those failure classes behave there, not how your system behaves.

## HYPOTHETICAL

_Model reasoning that was not executed. It carries no numbers and is never stored in memory. Figures a model wrote are removed: the only numbers in this report are the Verifier's._

- **HYPOTHETICAL** First round, the Nemesis supposed: Under high concurrency during the Friday dinner rush, database locks may fail to prevent multiple couriers from simultaneously accepting the same order, and interleaving cancellations with new dispatches will lead to race conditions.

## Not tested

- No test of Capacity overload in this world.
- Tests of this world that are not part of your case and did not run: TK-PAY-AFTER-EXPIRY, TK-REPEATED-CALLBACK, TK-PAID-NO-SEAT.
- Not known (the analyst's words): What database isolation level or locking mechanism is used for assignments?
- Not known (the analyst's words): How are restaurant cancellations communicated to assigned couriers?
- Cannot be tested here (the analyst's words): Physical traffic conditions and courier movement speeds in the city

## What to do next

With the final plan, 2 of 2 executed tests passed in the final check. The Verifier ran each test against the whole plan, never one countermeasure alone, so this shows the plan holds, not which part of it mattered.

- **atomic seat updates**: Update a seat's owner in one indivisible step, so two customers cannot both book it. Added in round 1, after TK-DUP-ALLOCATION (At most one booking per seat), TK-CANCEL-BOOK-RACE (Seat ownership agrees with active bookings; no lost updates) failed.
- **state transition rules**: Allow only legal changes of state, so a refunded payment cannot become paid again. Added in round 1, after TK-DUP-ALLOCATION (At most one booking per seat), TK-CANCEL-BOOK-RACE (Seat ownership agrees with active bookings; no lost updates) failed.

## Scope

Synthetic deterministic system, not a production safety guarantee.

Run b1b1b3862cc4421787743e5706c8ce94, gemini-3.5-flash-lite \(real model; the Verifier is real\), Memory ON, 1 round.
