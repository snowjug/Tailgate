# Case report

## Your case

> Two patients were assigned the same hospital bed simultaneously, a cancelled transfer remained visible, and heavy ambulance arrivals slowed the system.

Read by: Read by gemini-3.5-flash-lite; the model's words are labelled as its own.

Your answers:

- Were the two bed assignments made using database transactions with row-level locking? Yes
- Did the delayed cancellation update depend on an asynchronous message queue? Yes

## What we tested and why

- World: Ticket booking, the closest of the worlds (The ticketing simulator effectively models concurrent seat allocations and race conditions similar to bed management.)
- Fit: partial. At least half of the failure classes named for your case have a test here. The analyst called the fit strong, but 2 of 3 failure classes named for this case have a test in this world, so it is partial.
- Concurrent allocation (high confidence; Ward clerks and the emergency department assigned free beds from the same screen at the same moment, resulting in double-booked beds.): tested by TK-DUP-ALLOCATION
- Race (high confidence; A cancelled transfer kept showing as confirmed for several minutes, indicating interleaving states.): tested by TK-CANCEL-BOOK-RACE
- Capacity overload (medium confidence; When several ambulances arrive together, the screen becomes very slow.): no test in this world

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

- **HYPOTHETICAL** First round, the Nemesis supposed: Concurrent bed assignments bypass isolation checks when transactions lack repeatable read or serializable guarantees, while delayed asynchronous cancellation messages interleave incorrectly with new booking states.
- **HYPOTHETICAL** Second round, the Nemesis supposed: Interleaving cancellations and new bookings under asynchronous message queue delays causes state inconsistency, requiring strict state transition rules and idempotent coordination.

## Not tested

- No test of Capacity overload in this world.
- Tests of this world that are not part of your case and did not run: TK-PAY-AFTER-EXPIRY, TK-REPEATED-CALLBACK, TK-PAID-NO-SEAT.
- Not known (the analyst's words): The exact database isolation level used by the bed management system.
- Not known (the analyst's words): The queue depth and processing latency during ambulance arrivals.
- Cannot be tested here (the analyst's words): Physical ambulance arrival rates and staff response times.
- Cannot be tested here (the analyst's words): Human visual perception of screen slowness.

## What to do next

With the final plan, 2 of 2 executed tests passed in the final check. The Verifier ran each test against the whole plan, never one countermeasure alone, so this shows the plan holds, not which part of it mattered.

- **atomic seat updates**: Update a seat's owner in one indivisible step, so two customers cannot both book it. Added in round 1, after TK-DUP-ALLOCATION (At most one booking per seat), TK-CANCEL-BOOK-RACE (Seat ownership agrees with active bookings; no lost updates) failed.
- **state transition rules**: Allow only legal changes of state, so a refunded payment cannot become paid again. Added in round 2, after TK-CANCEL-BOOK-RACE (Seat ownership agrees with active bookings; no lost updates) failed.

## Scope

Synthetic deterministic system, not a production safety guarantee.

Run 7352785e853e4007942a63d12326125e, gemini-3.5-flash-lite \(real model; the Verifier is real\), Memory ON, 2 rounds.
