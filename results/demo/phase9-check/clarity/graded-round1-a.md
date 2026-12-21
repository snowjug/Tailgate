Grading of simulated newcomer reviews of version A, the interface before Phase 9 (an AI played each newcomer; this is not user research and not evidence that real people understood the site).

Sources: `materials/ground-truth-before.json` and `raw/round1/{margaret,sam,okafor,min}-a.md`. Nothing else was read.

## Task 1 - eight facts per character

| Character | F1 | F2 | F3 | F4 | F5 | F6 | F7 | F8 |
|---|---|---|---|---|---|---|---|---|
| Margaret | partly | right | right | right | right | right | partly | partly |
| Sam | partly | right | right | right | right | right | partly | right |
| Okafor | partly | right | right | right | right | right | partly | right |
| Min | missing | right | right | right | right | right | partly | partly |

F1 decision, F2 how the loop works, F3 what broke first and its figure, F4 plan changed, F5 changed plan checked again, F6 how it ended, F7 what Memory did, F8 recording by a fixed script.

**Totals: right 22 of 32; right or partly 31 of 32** (partly 9, missing 1, wrong 0). By character, right / right or partly: Margaret 5 / 8, Sam 6 / 8, Okafor 6 / 8, Min 5 / 7.

Rating notes:
- F1: "partly" means the review says the page did not state it but offers a vague guess near it (Margaret "a plan for selling seats where payments, cancellations and repeated messages can go wrong"; Sam "a plan for a ticket-booking system"; Okafor "a plan for how bookings and payments are handled"). Min only says "a plan for a system" and that the page did not say, so "missing".
- F3: all four give "four bookings committed for one seat" (4, then 1). They also report a second Round 1 failure ("customers holding the same seat: 2 to 1") that the ground-truth file does not list (it lists one failure in round 1, 4 bookings for one seat). It is quoted from the page, so it was not counted against them.
- F7: the ground truth says 9 lessons were found at the start and 4 saved. The reviews quote the page as "recalled 3, stored 4", so the saved number matches and the recalled number differs from the file. Margaret and Sam give only "4 lessons stored". All four are therefore "partly".
- F8: Sam ("a replay by scripted agents, so it is not an AI deciding anything now") and Okafor ("Nothing here is computed now") are "right". Margaret and Min see a replay or film but list "Scripted" as not understood.

## Task 2 - four checks per review

| Character | (a) said what the site is for | (b) found the example unaided | (c) middle of the example (screen 2) | (d) what to do after the result (screen 3) |
|---|---|---|---|---|
| Margaret | right: "tries fixes round after round, and checks the fix holds" | yes: "Pick 'Recording' ... then 'Launch'" | partly: "'Recorded' tells me it is a replay"; what is decided "the page did not say" | yes: "Press 'Battle' ... the place that tells the story" |
| Sam | right: "some kind of enemy tries to break it, a planner fixes it, and a checker reports what broke" | yes: "Tap 'Recording' then the big 'Launch'" | partly: "a red enemy and a blue planner fight over an online shop"; "did not say ... who does what or why" | yes: "Tap 'Battle' ... the story behind 5, 4 and 4" |
| Okafor | right: "attacked by ready-made tests to find where its plan breaks. The plan is changed and tested again" | yes: "choose 'Recording' and press Launch" | partly: "Blue seems to build something and red to attack it, but the page does not say so in words" | yes: "click 'Battle' ... I expect the full account there" |
| Min | right: "one side makes a plan, another attacks it to find what breaks, the plan is improved" | no: "Press 'Launch'" (the Recording mode is not named) | partly: "I guess one side makes a plan and the other attacks it, but the page did not say so" | yes: "Click 'Battle' ... I want the result in words" |

## Task 3 - distinct confusions, merged

Row rule: one row per distinct word, phrase or element; look-alike terms the reviews quote together are one row. "all" = Margaret, Sam, Okafor and Min. Category "capture artefact" marks anything that comes from the screens being separate captures (the Vault was captured against the public site, the other screens against a private server with no AI or Memory keys).

| # | Word or element | Screen | Raised by | Category |
|---|---|---|---|---|
| 1 | No sentence says what the site is for, who it is for, or what you get (the slogan explains nothing) | 1 | all | missing information |
| 2 | Site name "tailgate." (small logo; what it means) | 1 | Sam, Min | missing information |
| 3 | "simulation" | 1 | Margaret | unknown word |
| 4 | "Synthetic sandbox" | 1 | all | unknown word |
| 5 | "LIVE" | 1 | all | unknown word |
| 6 | "Run / Story / Recording" | 1 | all | unknown word |
| 7 | "Scripted / Real model" | 1, 7 | all | unknown word |
| 8 | "Memory Off / On / Both" (no heading; memory of what?) | 1, 7 | all | unknown word |
| 9 | "Hindsight" (also "Hindsight key") | 1, 2, 5, 7 | all | unknown word |
| 10 | "The Verifier is real" / "Verifier" | 1-4 | all | unknown word |
| 11 | "Customize" | 1 | all | unknown word |
| 12 | "⌘ K" and the status dots | 1 | all | unknown word |
| 13 | "Studio, Arena, Battle, Vault, Lab" | 1 | all | unknown word |
| 14 | "DevOps" | 1 | Margaret, Sam, Min | unknown word |
| 15 | Card subtitles ("The release gauntlet", "The midnight settlement", "Operation Flash Sale") | 1 | Margaret, Min | unknown word |
| 16 | "world" / "closest world" | 1, 7 | Okafor | unknown word |
| 17 | "3 tests / 5 tests" (shown only on hover) | 1 | Okafor, Margaret | unknown word |
| 18 | "scripted agents" / "simulator" | 1, 7 | Margaret, Min | unknown word |
| 19 | "Memory is off here: No Hindsight key on this server" reads like an error or is unclear | 1 | all | other |
| 20 | "LIVE" lit beside "Synthetic sandbox" and "Recorded" | 1, 2 | all | contradiction |
| 21 | "Launch" and "Real model": cost, whether anything is sent or a real system touched, is not said | 1 | all | trust |
| 22 | "Real model" greyed out with no reason shown | 1 | Margaret, Sam, Min | missing information |
| 23 | Last line "Scripted agents, labelled. The Verifier is real." small, low, near the bar | 1 | all | layout or cut off |
| 24 | Pale headline, dim cards, small grey text hard to read | 1 | Min | layout or cut off |
| 25 | "Strategist" | 2 | all | unknown word |
| 26 | "Nemesis" | 2 | all | unknown word |
| 27 | "v4 / v3 / plan v3" | 2-4 | all | unknown word |
| 28 | "Recorded with Memory ON, nothing recalled, stored 3" / "recalled 3, stored 4" | 2, 3 | all | unknown word |
| 29 | "executed checks" ("passes 3 of 3 executed checks") | 2, 3 | all | unknown word |
| 30 | Test code names (EC-DUPLICATE-CALLBACK, TK-CANCEL-BOOK-RACE, TK-PAY-AFTER-EXPIRY ...) | 2-5 | all | unknown word |
| 31 | "Scene / Inspect / Present" | 2 | all | unknown word |
| 32 | "½× 1× 2×" | 2 | Margaret | unknown word |
| 33 | "Round 3 of 3" | 2 | Sam | unknown word |
| 34 | "verified lessons" | 3 | Sam, Min | unknown word |
| 35 | "committed records" / "computed" (hover) | 2 | Min | unknown word |
| 36 | Who does what, and what is being decided, is not said in words | 2 | all | missing information |
| 37 | Bare numbers and icons (5, 3, ×3, 5 /5, red 4, book 4, rings); meaning only in hover hints | 2, 3 | all | missing information |
| 38 | Red "4" beside green "5 /5" looks like failures in a passing run | 3 | all | contradiction |
| 39 | "Run complete · plan v4 passes 3 of 3 executed checks" is in the page text but not visible, and appears while the picture still plays | 2, 3 | all | contradiction |
| 40 | The example moves from E-commerce to Ticket booking with no announcement | 2, 3 | all | missing information |
| 41 | Control bar covers or crowds the scene (Nemesis under it, top ring cut) | 2 | Margaret, Sam, Min | layout or cut off |
| 42 | Coloured timeline strip has no key | 2, 3 | Margaret, Sam, Okafor | missing information |
| 43 | Icons with unclear effect (screen / Present icon, ">>", cart and armchair icons, replay arrow) | 2-4 | all | missing information |
| 44 | Reassurance "A replay of committed records. Nothing here is computed now, and nothing was invented." only in a hover hint | 2 | Sam, Min | missing information |
| 45 | Titles and key lines in the page text but not in the picture ("Battle Room", "Intelligence Lab", "Chapter 2 of 2") | 2-6 | Margaret, Sam | layout or cut off |
| 46 | "Battle Room" | 4 | Margaret, Sam | unknown word |
| 47 | "Converged" | 4 | all | unknown word |
| 48 | "catalog tests" | 4 | all | unknown word |
| 49 | "final regression" | 4 | all | unknown word |
| 50 | "failures proved" | 4 | Margaret, Sam, Min | unknown word |
| 51 | "Attack / Attacked" | 4 | all | unknown word |
| 52 | "Verdict / Measured" | 4 | Margaret, Sam | unknown word |
| 53 | "Held / held" | 4 | all | unknown word |
| 54 | The seven protection names (atomic_seat_updates ... idempotency_keys) | 4 | all | unknown word |
| 55 | "failure class" | 4, 7 | all | unknown word |
| 56 | "Synthetic deterministic system, not a production safety guarantee" | 4 | Margaret, Sam, Min | unknown word |
| 57 | "E-commerce · 2/3" on a ticket-booking page | 4 | all | unknown word |
| 58 | "Reuses" / "Reused by N runs" | 4, 5 | all | unknown word |
| 59 | Reuse figures differ: "216 Reuses", "Reused by 12 runs", "reused by 1 run" | 4, 5 | Margaret, Okafor | contradiction (capture artefact for the Battle Room vs Vault figures) |
| 60 | Round cards and test chips cut off ("TK-DUP-ALLOCAT"), cards run below the screen, sideways scroll with no hint | 4 | Margaret, Sam | layout or cut off |
| 61 | Big "2 → 1" on card 1 shows one test only (the other went 4 → 1) | 4 | Okafor | other |
| 62 | "Not a guarantee" is only a small grey tag | 4 | Okafor | layout or cut off |
| 63 | "Details": what it opens | 4 | Margaret, Sam, Min | missing information |
| 64 | Very long abstract sentences ("Asynchronous payment completion must be coordinated with the lifecycle of the reserved resource"; the assumptions paragraph) | 4, 7 | Min | other |
| 65 | "Memory Vault" / "The lesson outlives the scenario" | 5 | Margaret, Sam, Min | unknown word |
| 66 | "bank" / "curated bank" / "read-only" | 5 | all | unknown word |
| 67 | "Observations" | 5 | all | unknown word |
| 68 | "verified-only" | 5 | Margaret, Okafor, Min | unknown word |
| 69 | "constellation" | 5 | Margaret, Okafor, Min | unknown word |
| 70 | "Orphan payment" | 5 | Margaret, Okafor, Min | unknown word |
| 71 | "seed 42" / "seed 242" / "seed" | 5, 6, 7 | all | unknown word |
| 72 | "Directive and missions" | 5 | Margaret, Sam, Okafor | unknown word |
| 73 | "invariant" / "countermeasures" / "retry storm" in the Observation lines | 5 | all | unknown word |
| 74 | "Memory activity" | 5 | Sam | unknown word |
| 75 | Crowded bubble picture: labels overlap, cut by the bottom bar, lesson list hidden behind the list icon | 5 | all | layout or cut off |
| 76 | Vault says "Live: Read from the real Hindsight bank just now" and its hover says "Real model: Gemini ... Hindsight is ready", while other screens say "No Hindsight key" and "no model key" | 1, 5 | all | contradiction (capture artefact) |
| 77 | "Memory activity: No run yet" after a run was just watched, or beside "216 Reuses" | 5 | Min, Sam | contradiction (capture artefact) |
| 78 | A "verified" lesson beside "no countermeasure has been verified" under a "verified-only" badge | 5 | Margaret, Okafor | contradiction |
| 79 | "You have no bank of your own yet" and the lock icon feel like an account hook | 5 | Sam | trust |
| 80 | "Refresh", "Watch demo", lock icon: unclear whether they change or send anything | 5 | all | missing information |
| 81 | "Intelligence Lab" | 6 | Margaret, Sam | unknown word |
| 82 | "metrics" | 6 | Margaret, Sam, Min | unknown word |
| 83 | Tile names (Detection, Repeats, Valid tests, Regressions, Transfer, Rounds) | 6 | all | unknown word |
| 84 | "pre-registered" | 6 | all | unknown word |
| 85 | "5 pairs. Descriptive, small sample" | 6 | all | unknown word |
| 86 | "Exploratory / Redundant / Distinct" | 6 | all | unknown word |
| 87 | Model names ("gemini-3.5-flash-lite", "gpt-oss-120b", "v1 v2 v3") | 6 | all | unknown word |
| 88 | "model" / "budget" | 6 | Margaret, Sam | unknown word |
| 89 | "transferred class" | 6 | Sam, Min | unknown word |
| 90 | "The race" | 6 | Min | unknown word |
| 91 | Two numbers or bars per line with no OFF / ON labels | 6 | all | missing information |
| 92 | Headline "Memory ON was not better on 5 of 7 metrics": double negative, lumps equal with worse, unexpected for a memory site | 6 | all | other |
| 93 | Arrow colours: unclear whether higher or lower is good (red "Rounds" with a down arrow) | 6 | Margaret, Okafor, Min | other |
| 94 | "Same model, same budget" above three different model names | 6 | Margaret, Sam | contradiction |
| 95 | Lab hover says "Real model" while the status says "no model key"; not said if the numbers are from today or recorded | 6 | Sam, Okafor, Min | contradiction |
| 96 | Race lanes: empty boxes, lane numbers explained only on hover | 6 | Margaret, Min | missing information |
| 97 | "your system" / "case" / "Analyze my case" | 7 | Margaret, Sam, Min | unknown word |
| 98 | "this server" ("The case stays on this server") | 7 | all | unknown word |
| 99 | "keyword table" ("SCRIPTED: the keyword table read the case, no model") | 7 | all | unknown word |
| 100 | "claim the same item" | 7 | all | unknown word |
| 101 | "Downtime" / "A handful" / "hurt most" | 7 | Sam, Min | unknown word |
| 102 | "HYPOTHETICAL" | 7 | Margaret, Min | unknown word |
| 103 | "MEDIUM" | 7 | all | unknown word |
| 104 | "Fit: partial" | 7 | all | unknown word |
| 105 | "Concurrent allocation" / "Race" / "interleave" | 7 | all | unknown word |
| 106 | "Concurrent actors" / "DEFAULT" / "pipelines or workers" | 7 | all | unknown word |
| 107 | "Both runs it twice" | 7 | all | unknown word |
| 108 | "No answers will be added" / "Starts blank" | 7 | Margaret, Sam, Min | unknown word |
| 109 | "providers" / "dependencies" | 7 | Margaret | unknown word |
| 110 | Text in the box but counter "0 / 4000", "Analyze my case" looks greyed, text cut with "…" | 7 | all | layout or cut off |
| 111 | Fear of typing real or private details; where the text goes | 7 | all | trust |
| 112 | Hospital case read as ticket booking: questions and result speak of items, bookings, seats, customers | 7 | all | other |
| 113 | "PROVED" above "What will be run" although nothing has run | 7 | all | contradiction |
| 114 | "Continue", "Start the run", "Edit my case", number boxes, "Both": unclear whether they start something, cost, or lose text | 7 | all | missing information |
| 115 | Assumption limits "said from the keyword table" are guesses too | 7 | Okafor | trust |
| 116 | Floating bottom bar covers text and buttons ("Customize", Round 2 line, the graph, "Continue", the privacy note, "Start the run") | 1, 4-7 | all | layout or cut off |
| 117 | No named owner, author, reviewer or date; who decided, checked or approved is not stated; "committed records" with no way to open them; sales-page styling | whole site | Okafor | trust |
| 118 | "Win in reality" promised, "Not a guarantee" only in small print | whole site | Min | trust |

Capture artefacts: rows 59, 76 and 77 (3). Row 95 (Lab hover "Real model" against "no model key") is not marked, because only the Vault capture is named as separate.

**Distinct confusions: 118 (115 without the 3 capture artefacts). Distinct unknown words or phrases: 73 (rows with category "unknown word"; the other 45 rows are 14 missing information, 10 contradiction, 9 layout or cut off, 6 trust, 6 other).**

## Reading

Of 32 fact ratings, 22 are right and 31 are right or partly, with 1 missing and none wrong; F1 (the decision) has 0 right, 3 partly and 1 missing, and F7 (Memory) has 0 right and 4 partly. All four reviews gave a purpose rated right (4 of 4), three of four named Recording then Launch unaided (3 of 4), none was rated right on the middle of the example (0 of 4 right, 4 of 4 partly), and all four named a sensible step after the result (4 of 4). The merged list has 118 distinct confusions, 73 of them unknown words or phrases, and 3 of the 118 are capture artefacts.
