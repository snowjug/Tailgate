Simulated review: an AI playing a newcomer (not user research, and not evidence that real people understood the site).

**Character:** Ms Okafor, 48, bank branch manager, formerly an operations officer. Knows payments, refunds, reconciliation, ledgers, audit trails, controls. Has never programmed. Reads for accountability.
**Viewing size:** laptop, 1280 x 720.
**Files read** (only these, the .png and .txt of each, in /tmp/p9/clarity-view/a/laptop/): 01-home, 02-example-in-progress, 03-result, 04-battle-room, 05-vault, 06-lab, 07-case-box, 07-case-questions, 07-case-card.

## Screen 1 (01-home)
- **What is this:** a dark page called "tailgate." with the slogan "Fail in simulation. Win in reality.", six picture cards (E-commerce, Ticket booking, DevOps, Banking, Logistics, Your own case), a settings panel and a big "Launch" button. Nowhere does it say in plain words what Tailgate is or who it is for.
- **What is happening, and why:** nothing is running. It asks me to pick a scenario and some options. The E-commerce card is already selected. "Banking: The midnight settlement" sounds like my world, but it is only a title.
- **Next:** choose "Recording" and press Launch, because the word suggests a replay and not something that touches a real system.
- **Did not understand:** "LIVE"; "Synthetic sandbox" (I would only guess it means pretend data); the four small dots; "⌘ K"; "Run / Story / Recording"; "Scripted / Real model"; "Memory Off / On / Both"; "Hindsight key"; "The Verifier is real"; "Customize"; "world"; "3 tests / 5 tests" (tests of what?); "Studio, Arena, Battle, Vault, Lab". Hover hints "Async payment after reservation expiry" and "Race": I would not know this.
- **Afraid to click:** "Launch" while "LIVE" is lit, because I cannot tell if it sends or spends anything real. "Your own case" invites me to type my situation; I would not type anything real. "Real model": nothing says what it would send, or where.
- **Looks wrong or confusing:** "Memory is off here: No Hindsight key on this server." is dim grey and reads like an error. The last line "Scripted agents, labelled. The Verifier is real." is small and touches the floating navigation bar. The slogan is the biggest thing on the page and explains nothing.

## Screen 2 (02-example-in-progress)
- **What is this:** a moving diagram for "E-commerce": a hexagon with a shopping trolley and "v4", a blue "Strategist" on the left, a red "Nemesis" on the right with a tag "EC-DUPLICATE-CALLBACK" and a "5", and "Hindsight 3" at the bottom. A control strip has play/pause, a coloured timeline, speeds, "What changed", "Scene / Inspect".
- **What is happening, and why:** a replay ("Recorded"; hint: "A replay of committed records. Nothing here is computed now, and nothing was invented."). Blue seems to build something and red to attack it, but the page does not say so in words. "Recorded with Memory ON, nothing recalled, stored 3": I assume three notes were saved.
- **Next:** click "What changed", because I want a plain account and not an animation.
- **Did not understand:** "Strategist"; "Nemesis"; "Hindsight"; "v4"; "EC-DUPLICATE-CALLBACK" and its "5"; "Memory ON, nothing recalled, stored 3"; "Scene / Inspect"; the coloured blocks in the timeline; the small icons round the hexagon; "plan v4 passes 3 of 3 executed checks" (what the "plan" is, the page did not say).
- **Afraid to click:** nothing I could name, but the lamp says "LIVE" while the page also says "Recorded", so I would not touch anything that might turn the replay into a real run.
- **Looks wrong or confusing:** the page text already says "Run complete · plan v4 passes 3 of 3 executed checks" while the picture still looks as if it is playing (pause button showing); I cannot tell whether that is hidden text or a mistake. The figures (5, 3, v4) have no words next to them; their meaning is only in hover hints.

## Screen 3 (03-result)
- **What is this:** the same kind of diagram, now headed "Ticket booking" (seat icon, "v3"). Bottom left: "✓ 5 /5", "× 4", an open-book icon "4". Tags: "Recorded with Memory ON, recalled 3, stored 4", "TK-CANCEL-BOOK-RACE", "×3".
- **What is happening, and why:** the example has ended. It moved from E-commerce to Ticket booking by itself, and no sentence announces that (a hover hint says "3 verified lessons recalled from E-commerce"). The sentence "Run complete · plan v3 passes 5 of 5 executed checks" is in the page text but I cannot see it in the picture.
- **Next:** click "Battle" in the bottom bar, because the diagram gives me no readable result and I expect the full account there.
- **Did not understand:** "×3"; "recalled 3, stored 4"; "v3"; "TK-CANCEL-BOOK-RACE"; the three bare numbers (only hover hints say: tests passing, failures the Verifier proved, lessons stored); "Verifier".
- **Afraid to click:** nothing; the controls look like a video player.
- **Looks wrong or confusing:** no written conclusion is visible. A red "× 4" sits beside a green "5/5" and reads as four errors on a page that says everything passed. The change of chapter is not explained.

## Screen 4 (04-battle-room)
- **What is this:** a results page. "Complete · Run complete · plan v3 passes 5 of 5 executed checks", a scoreboard (5/5 passing in the final regression, 4 failures proved, 4 lessons stored), five test names with ticks, tags ("E-commerce · 2/3", "Not a guarantee", "Recorded"), and three round cards.
- **What is happening, and why:** the first screen with sentences I can follow. Round 1: two tests broke plan v1 ("customers holding the same seat: 2"; "bookings committed for one seat: 4"), the plan was changed, both then passed (1 each). Round 2: "bookings created: 5" and "payment refunded: no" broke plan v2, changed, passed. Round 3: "Nothing broke: every attacked test held." Then a "Memory" list: 3 lessons recalled, 4 stored.
- **Next:** press "Details" on Round 1, because I want the evidence behind "failed" and "now passes": who or what checked, and when.
- **Did not understand:** "plan v1/v2/v3"; "Converged"; "final regression" (I would not know this); "catalog tests"; "Attacked", "Held"; "failure class"; "E-commerce · 2/3"; "reused by 1 run"; "atomic_seat_updates", "reservation_validation", "state_transition_rules", "dedupe_events", "idempotency_keys" (I would not know these; "payment_reconciliation" and "compensating_refund" ring a bell but I cannot tell what is meant here).
- **Afraid to click:** "Replay", in case it re-runs something. Otherwise nothing.
- **Looks wrong or confusing:** the floating bar covers the Round 2 text mid-sentence. The big "2 → 1" on card 1 shows one test only; the other went 4 → 1. "Not a guarantee" is good but is a small grey tag.

## Screen 5 (05-vault)
- **What is this:** "Memory Vault: The lesson outlives the scenario." Clusters of bubbles by type of problem (Overload, Late payment, Duplicates, Double booking, Orphan payment) with test codes; "18 Lessons, 28 Observations, 216 Reuses"; "Live: Read from the real Hindsight bank just now"; "Showing the curated bank, read-only. You have no bank of your own yet."; "verified-only"; "Memory activity: No run yet".
- **What is happening, and why:** it shows a store of things the system says it learned in earlier runs, read-only. The text list holds dated lines such as "Verified ecommerce failure EC-DUPLICATE-CALLBACK occurred on 2026-12-16, resulting in 5 claims, 3 holders, and 1 payment."
- **Next:** click the list icon beside the bubble icon, because the picture is unreadable and I want rows, like a register.
- **Did not understand:** "Hindsight bank" (I run a bank; this "bank" is something else, I would not know this); "curated"; "Reuses" (by whom?); "Observations"; "Constellation"; "Orphan payment" (guess: a payment with nothing behind it); "seed 42"; "run c2161efb..."; "invariant"; "countermeasures"; "Directive and missions" (a heading at the end with nothing under it).
- **Afraid to click:** "Refresh" and "Watch demo", in case they call something real. "real Hindsight bank" worries me: real what? The header says "Synthetic sandbox".
- **Looks wrong or confusing:** bubbles overlap and labels collide; the bottom of the picture is hidden by the navigation bar. A line says countermeasures for EC-LOAD-TIMEOUT are "verified" and then that "no countermeasure has been verified to resolve" it, which contradicts itself next to a "verified-only" badge. Hovering the status lamp here says "Real model: Gemini ... 384 of 400 requests left" and "Hindsight is ready", while the other screens say no model key and no memory key.

## Screen 6 (06-lab)
- **What is this:** "Intelligence Lab: Same model, same budget: only memory differs." Headline "Memory ON was not better on 5 of 7 metrics", seven tiles (Failures =, Detection down, Repeats =, Valid tests up, Regressions =, Rounds down, Transfer up), tabs "v3 gemini-3.5-flash-lite / v2 gpt-oss-120b / v1 gpt-oss-120b", a "Data" button and an animated "race" of two lanes, OFF and ON, repetitions 1 to 5.
- **What is happening, and why:** a comparison of the system with and without its memory. It admits memory did not help on most measures. Hover hints: "5 pairs. Descriptive, small sample." and "v3, pre-registered". The data lists pairs like "Detection 52.6% / 46.6%", "Rounds 3.2 / 3.6", "Valid tests 5.4 / 6.4" with no column labels; I infer OFF first and ON second from the hints.
- **Next:** click "Data", because I want the underlying records and not only tiles.
- **Did not understand:** "Detection"; "Repeats"; "Valid tests"; "Regressions"; "Transfer"; "Exploratory"; "Redundant"; "Distinct"; "pre-registered"; "pairs"; "seed 242"; "gemini" and "gpt-oss-120b"; "Memory ON/OFF" (memory of what?); "Descriptive".
- **Afraid to click:** nothing; pause and replay look harmless.
- **Looks wrong or confusing:** "not better on 5 of 7" lumps three "equal" with two "worse", though two are better. The red arrows look alarming and I cannot tell whether lower or higher is good for each tile. The numbers are not labelled OFF/ON. This page says "Real model" while other screens say "No model key: scripted", and it does not say whether these numbers are from today or recorded.

## Screen 7a (07-case-box)
- **What is this:** after choosing "Your own case": a box "Describe your system and what worries you" holding my hospital sentence, "0 / 4000", a Scripted / Real model switch, "Analyze my case", and "The case stays on this server, and Hindsight stores only verified lessons, never the text."
- **What is happening, and why:** it wants my situation in plain words so it can match it to the closest of its scenarios ("It is read once, and run in the closest world").
- **Next:** press "Analyze my case", the only way forward, after checking that my text holds no real names or data.
- **Did not understand:** "closest world"; "Scripted / Real model"; "Hindsight stores only verified lessons" (I would not know this); "this server" (whose?).
- **Afraid to click:** typing a real case: "stays on this server" does not say whose server it is or who can read it. "Real model": I would assume it sends my text to some outside company; the page does not say.
- **Looks wrong or confusing:** my text is in the box but the counter says "0 / 4000" and the button looks greyed out. The box shows one line and an ellipsis. The note underneath is cut by the navigation bar ("essons, never the text").

## Screen 7b (07-case-questions)
- **What is this:** "A few questions", tagged "Scripted: the keyword table read the case, no model". Three questions with buttons and free-text boxes, then "Continue" and "Skip the questions".
- **What is happening, and why:** the page read my sentence and asks how many could claim at once, whether a cancellation and a new booking can coincide, and what would hurt most. "every answer is optional. Nothing is searched on the web."
- **Next:** "Skip the questions" (it needs scrolling), because I am not sure what the system does with my answers and the page says they are optional.
- **Did not understand:** "keyword table" (guess: a list of words it looks for; I am not sure); "claim the same item"; "Scripted".
- **Afraid to click:** the free-text boxes, because I would not type real data; and "Continue", which may start something.
- **Looks wrong or confusing:** "Continue" is cut by the bottom of the window and the floating bar. The questions talk about items and bookings for my hospital beds, and the harm choices (Lost money, Wrong data, Unhappy customers, Downtime) have nothing for patients.

## Screen 7c (07-case-card)
- **What is this:** "Your case, as we read it": my sentence echoed back. Left box "PROVED: What will be run": "Ticket booking, the closest of the five worlds. Fit: partial", two tests (TK-DUP-ALLOCATION, TK-CANCEL-BOOK-RACE), "Assumptions you can change" ("Concurrent actors DEFAULT ... range 2 to 100"). Right box "HYPOTHETICAL: Cannot be tested here" with six items (real traffic, providers under stress, what my team does by hand, my actual code, real hardware, "People, process and security"). Then Memory Off/On/Both ("Starts blank. Nothing is recalled and nothing is stored."), "Start the run", "Edit my case", "Pick a world instead".
- **What is happening, and why:** before running anything, it says what it can and cannot test for my case. The "cannot be tested" list is honest and matches what I worry about.
- **Next:** "Start the run" with memory Off, to see a result; the page says the run is free and stores nothing.
- **Did not understand:** "PROVED" (before anything has run?); "MEDIUM" (medium what?); "Concurrent allocation"; "Race"; "interleave"; "failure classes"; "catalog"; "Fit: partial" (which part is missing?); "drawn from the seed"; "pipelines or workers"; "Both runs it twice"; "Memory Off / On / Both".
- **Afraid to click:** "Start the run" if it touched a real hospital system; the page says it is a simulator, so only mildly. "Edit my case": would my text be lost?
- **Looks wrong or confusing:** "PROVED" sits above a plan not yet run, under a heading "before any run". A bed becomes a seat and a patient a customer. Even the limits are "Said from the keyword table", so they are guesses too. The navigation bar covers the "No answers will be added..." line and the main button is below the window.

## Whole site
**A. What it is for.** It looks like a practice ground where a pretend business (a shop, a ticket seller, a bank) is attacked by ready-made tests to find where its plan breaks. The plan is changed and tested again until the tests pass. It keeps a memory of what broke before, so a later run can start with that knowledge, and it measures whether that memory helps. It says all of it is pretend data and "Not a guarantee". Who would use it, and what I would do with it in a bank, the page did not say; my guess is it is a demonstration for technical teams.

**B. What happened in the example (told to a friend).** There were two parts. Part 1 was a pretend online shop: the page showed "plan v4 passes 3 of 3 executed checks" and "stored 3", and one failing test named "EC-DUPLICATE-CALLBACK: fixed, 5". What was decided, what broke round by round, and what was changed: the page did not say. Part 2 was a pretend ticket seller with five stored tests, started with 3 lessons from part 1. What was being decided was a "plan" for how bookings and payments are handled; what the plan is in plain words, who wrote it: the page did not say. Round 1: two tests broke it (two customers holding the same seat; four bookings committed for one seat). The plan got four named additions and both then passed. Round 2: the same payment message made five bookings, and a paid customer was not refunded. The plan got three more additions (refund, duplicate removal, "idempotency keys") and both passed. Round 3: the last test, a cancellation racing a booking, held; nothing broke. It ended with all five tests passing, 4 failures proved and 4 lessons stored, and the words "Not a guarantee". Who approved each change, or whether any person did: the page did not say. It names a "Strategist" and a "Nemesis" without saying what they are.

**C. Would I trust it?** Not for any decision. As a demonstration, partly.
- *More:* "Not a guarantee. Synthetic deterministic system, not a production safety guarantee."; "PROVED" kept apart from "HYPOTHETICAL ... Cannot be tested here" and "none of it was executed"; the Lab headline admitting memory "was not better on 5 of 7"; "5 pairs. Descriptive, small sample."; before and after numbers for each failure; "Scripted agents, labelled."; "Nothing here is computed now, and nothing was invented."
- *Less:* no named owner, author, date or reviewer; "committed records" are claimed but I was shown no way to open them (I have not seen what "Data" and "Details" give); status lamps contradict each other (LIVE, Recorded, Scripted, Real model); numbers differ across pages with no reason ("reused by 1 run" vs "Reused by 12 runs"); a "verified" lesson next to "no countermeasure has been verified"; a hospital forced into "Ticket booking"; names and code words I cannot check; bare numbers; the styling feels like a sales page. I would ask my friend who made it, who reviewed it, and where the raw records are.

**D. Confusion list (most blocking first)**
- Screen 1, the slogan "Fail in simulation. Win in reality.": no plain sentence says what the site is, who it is for, or what I would get from it.
- Screens 1, 2, 5, 6, "LIVE" beside "Synthetic sandbox", "Recorded", "Scripted" and "Real model": I cannot tell whether anything real is touched, which is my first fear. Screen 5's hover says a real model and memory are on; the other screens say none.
- Screens 2 and 3, the diagram: bare numbers and icons (5, 3, v4, ×3, "× 4") with no words; the result sentence "Run complete..." is in the text but not visible; the move from E-commerce to Ticket booking is unannounced.
- Screen 4, "atomic_seat_updates", "idempotency_keys", "dedupe_events" and others: the fixes are shown only as code-like names I would not know, so I cannot judge them.
- Screens 2 to 4, "plan", "Strategist", "Nemesis", "Verifier": who decided, who checked and who approved is not stated, and that is what I need for accountability.
- Screen 7c, "PROVED" above "What will be run" under "before any run": proved before it ran? Also a hospital bed is read as a seat and "Fit: partial" does not say what is missing.
- Screen 6, "Memory ON was not better on 5 of 7 metrics": lumps "equal" with "worse"; columns are not labelled OFF/ON; "Detection", "Transfer", "Regressions", "pre-registered" are unexplained; what the memory is for is unclear.
- Screen 5, "real Hindsight bank": "bank" and "real" alarm a bank manager; "Reuses" and "Observations" are unexplained; the "verified" line followed by "no countermeasure has been verified" contradicts itself.
- Screens 4 and 5, numbers: "reused by 1 run" vs "Reused by 12 runs" vs "216 Reuses", and "E-commerce · 2/3", are never explained.
- Screens 4, 5, 7a, 7b, 7c, the floating navigation bar covers text and buttons ("essons, never the text", "Continue", Round 2 text, "Start the run" below the window).
- Screen 7a, the box shows my text but "0 / 4000" and a greyed-out "Analyze my case": did it take my text?
- Screen 7a, "The case stays on this server": whose server, who can read it, for how long?
- Screen 1, "Memory Off / On / Both", "Hindsight key", "Run / Story / Recording": unexplained settings before the first click.
- Screen 7b, "keyword table read the case, no model": I guess it matches words; the questions use "item" and "booking" and have no answer for patient harm.
