# Plain language

Tailgate was built by people who write code, and its screens spoke their language. A friend of the owner looked at it, said the design was good, and could not tell what was going on. Phase 9 rewrites what the screens say so that someone who has never written code, and has never heard of AI agents, can follow what Tailgate is, what is happening at every moment, why, and what the result means for their own decision.

This page is the worklist and the glossary of that rewrite. The table below lists every piece of builders' language that the first audit found, the plain words that replace it, and the screens it was found on. **The last column is also the banned-term list**: the unit test over the copy tables (`frontend/src/copy/copy.test.ts`) and the browser audit (`frontend/scripts/jargon-audit.mjs`) read it from this file, so the list you read here is the list the build enforces. A term in the table may not appear in the default Plain view outside a "Technical details" section (and outside the clearly labelled "AI's notes", which quote what an AI wrote). The Technical view (the Plain | Technical switch in the header, or `?view=technical`) keeps every one of these names.

## Who's who

| Plain name | Technical name | Job |
|---|---|---|
| the Planner | Strategist | Writes the plan, then fixes it each time something breaks. |
| the Attacker | Nemesis | Picks the nastiest situations it can think of, to try to break the plan. |
| the Referee | Verifier | A program, not an AI. It tries each situation on a computer model and says whether the plan held. It cannot be talked into a verdict. |
| the Crowd | Swarm | Pretend customers. An AI guesses how real people would feel when something breaks. It is a guess and it is never tested. |
| Memory (the notebook) | Hindsight, and the Historian that uses it | A notebook of lessons that were proven. The next plan starts smarter. |

## Words that stay

These are everyday words, so they are not banned, even where a builder would call them jargon: *plan, round, run, lesson, practice world, protection, situation, check, Memory, AI, live, replay, recorded*. "Lesson" in particular stays: what is banned is "verified lesson", "lessons stored in Hindsight" and the like. The product's own place names (Studio, Arena, Battle Room, Vault, Lab) stay as secondary text beside what each place is for (Start, Watch, Results, Memory, Does it work?), so they are listed here and not banned.

## The table

The columns: the builders' term, what kind of language it is, the plain words that replace it, the screens it was found on in the first audit (`results/demo/phase9-check/jargon-audit-before.json`), and the pattern the gates ban. A dash means the term is listed and kept.

| Term | Kind | Plain replacement | Screens | Banned pattern |
|---|---|---|---|---|
| Strategist | role | the Planner | Arena, Battle Room, Replay build | `\bStrategist\b` |
| Nemesis | role | the Attacker | Arena, Battle Room, Replay build | `\bNemesis\b` |
| Verifier | role | the Referee (a program, not an AI) | Home, Header, Arena, Battle Room, Vault, Replay build | `\bVerifier\b` |
| Swarm | role | the Crowd (pretend customers; an AI's guess) | Home, Arena, Battle Room | `\bSwarm\b` |
| Historian | role | Memory | Arena | `\bHistorian\b` |
| Hindsight | product | Memory (the notebook) | every screen's status text, Home, Vault, Lab, Your own case, Errors | `\bHindsight\b` |
| Decision Studio, Studio | navigation | Start (the brand name stays as secondary text) | every screen | — |
| Simulation Arena, Arena | navigation | Watch (secondary text) | every screen | — |
| Battle Room | navigation | Results (secondary text) | every screen | — |
| Memory Vault, Vault | navigation | Memory (secondary text) | every screen | — |
| Intelligence Lab, Lab | navigation | Does it work? (secondary text) | every screen | — |
| bank, curated bank, your own bank | memory | the notebook, the shared notebook, your own notebook | Home, Vault | `\b(curated\|own\|persistent\|visitor'?s?\|memory) bank\b\|\bbank (is\|id)\b` |
| recall, recalled | memory | looks up, found, used | Home, Arena, Battle Room, Vault, Replay build | `\brecall(s\|ed\|ing)?\b` |
| retain, retained | memory | save, saved | Arena, Replay build | `\bretain(s\|ed\|ing)?\b` |
| observation | memory | a pattern Memory noticed (written by an AI) | Arena, Vault, Replay build | `\bobservations?\b` |
| verified lesson, verified experience | memory | a lesson that was proven | Home, Arena, Your own case | `\bverified (lessons?\|experience)\b` |
| lesson transfer, cross-domain | lab | lessons carried over to a new situation | Lab, Replay build | `\bcross-domain\b\|\blesson transfer\b` |
| Reuses | memory | Times it helped | Arena, Vault, Replay build | `\breuses\b` |
| reflect | memory | (not shown in Plain) | Arena, Replay build | `\breflect(ion\|ed\|s)?\b` |
| directive, mission | memory | (not shown in Plain) | Vault | `\b(directives?\|missions?)\b` |
| constellation | memory | the map of lessons | Arena, Vault, Replay build | `\bconstellation\b` |
| lesson | memory | kept: an everyday word | Home, Arena, Vault, Lab | — |
| plan v3, v1, v2 (a version tag) | run | the plan, then "the plan after a fix" | Arena, Battle Room, Lab, Replay build | `\b(plan )?v\d+\b` |
| executed checks, executed test | run | situations tried | Home, Arena, Battle Room, Vault, Lab | `\bexecut(ed\|es\|ing\|able)\b` |
| catalog | run | the list of situations | Arena, Battle Room, Replay build | `\bcatalog\b` |
| regression | run | the earlier situations, checked again | Arena, Battle Room, Lab, Replay build | `\bregressions?\b` |
| countermeasure | run | protection | Arena, Battle Room, Vault | `\bcountermeasures?\b` |
| invariant | run | rule | Arena, Battle Room, Vault | `\binvariants?\b` |
| failure class | run | kind of problem | Arena, Replay build | `\bfailure class(es)?\b` |
| seed | run | (only in Technical details) | Arena, Battle Room, Vault, Lab, Replay build | `\bseeds?\b` |
| converged | run | finished early, because everything held | Arena, Battle Room, Replay build | `\bconverge[ds]?\b` |
| baseline | run | your plan, as you wrote it | Battle Room, Replay build | `\bbaseline\b` |
| hypothetical | run | an AI's guess, not tested | Arena, Battle Room | `\bhypothetical\b` |
| trace, event trace | run | (only in Technical details) | Arena, Battle Room | `\btrace\b` |
| domain | run | kind of situation | Arena, Vault, Lab, Replay build | `\bdomains?\b` |
| chapter | run | part | Home, Arena, Replay build | `\bchapters?\b` |
| agents | run | players (the Planner and the Attacker) | every screen's status text, Home, Lab, Vault | `\bagents?\b` |
| synthetic, sandbox | honesty | a practice world: simplified rules, nothing real is touched | Header, Home, Arena, Battle Room, Lab, Vault | `\b(sandbox\|synthetic)\b` |
| deterministic | honesty | gives the same answer every time | Home, Arena, Battle Room, Replay build | `\bdeterministic\b` |
| scripted | honesty | a fixed script plays, with no AI | every screen's status text, Header, Home, Arena, Vault | `\bscripted\b` |
| real model, real-model | honesty | a real AI plays | Header, Home, Lab, Vault, Errors | `\breal[- ]models?\b` |
| Gemini, Groq, a model id | honesty | an AI service (only in Technical details) | Home, Lab, Vault, Replay build | `\b(Gemini\|Groq)\b\|\b(gemini\|gpt-oss\|qwen)-[\w.-]+` |
| quota | limits | allowance, or how many requests are left | every screen's status text, Lab | `\bquota\b` |
| token | limits | (only in Technical details) | Lab | `\btokens?\b` |
| backend, API | limits | Tailgate's server, or the service | Header, Home, Errors, Arena | `\b(backend\|API)\b` |
| benchmark | lab | the test we ran | Lab, Replay build | `\bbenchmarks?\b` |
| repetition, paired, arm | lab | one of the five tries, each way | Lab, Replay build | `\b(repetitions?\|paired\|arm)\b` |
| sign test, p-value, protocol, temperature, median, censored | lab | (only in Technical details) | Lab, Replay build | `\b(sign test\|p-value\|protocol\|temperature\|median\|censored\|descriptive)\b` |
| metric | lab | what we measured | Lab, Replay build | `\bmetrics?\b` |
| Detection | lab | How many of the situations broke the plan | Lab, Replay build | `\bdetection\b` |
| node, Inspector | interface | a step, details | Arena, Replay build | `\b(nodes?\|inspector)\b` |
| command palette | interface | Quick actions | every screen | `\bpalette\b` |
| idempotency (keys) | protection | A unique ID on every request | Arena, Battle Room | `\bidempotency\b` |
| dedupe (events) | protection | Ignore repeated messages | Arena, Battle Room | `\bdedupe\b` |
| atomic (updates) | protection | Change it in one step | Arena | `\batomic\b` |
| reconciliation | protection | Match payments (or releases, settlements, pickups) to what they belong to | Arena, Battle Room | `\breconcil\w+\b` |
| state machine | protection | Only allow changes that make sense | Arena, Battle Room | `\bstate[ _]machine\b` |
| compensating (refund, reversal, backorder, unpublish) | protection | An automatic refund, reversal, back-order or take-down | Arena | `\bcompensating\b` |
| a test id such as `BK-DUPLICATE-TRANSFER` | test id | the plain title of the test (see "The 23 tests") | Arena, Battle Room, Vault, Lab, Replay build | `\b[A-Z]{2}-[A-Z]+(?:-[A-Z]+)+\b` |
| a code name such as `idempotency_keys` | code | the plain name of the protection (see "The protections") | Header, Home, Arena, Battle Room, Vault, Your own case | `\b[a-z]+(?:_[a-z]+)+\b` |
| a long id such as `898263b3` | code | (only in Technical details) | Arena, Vault, Lab, Replay build | `\b[0-9a-f]{8,}\b` |
| UTC | code | the visitor's own clock | Home, Lab | `\bUTC\b` |
| a latency such as `598 ms` | code | (only in Technical details) | Arena, Battle Room, Replay build | `\b\d+ ms\b` |
| JSON, kB | code | (only in Technical details) | Errors, Lab | `\b(JSON\|kB)\b` |

## The 23 tests

Every test the Referee can run has a plain title, a two-sentence story, a plain rule, an example of what it could mean in real life, and words for every number it measures, each next to what it should have been (`frontend/src/copy/tests.json`). The Python test `tests/test_catalog_export.py` fails when a test, a measurement or a rule the Referee can report has no plain words.

| Test id | Plain title | The rule, in plain words |
|---|---|---|
| `EC-LOAD-TIMEOUT` | Too many people pay at once | Almost every payment should go through, and shoppers should not have to try again and again. |
| `EC-RESERVATION-EXPIRY` | A payment arrives after the item was given away | Only one shopper may own the item, and a payment that comes too late should be refunded. |
| `EC-DUPLICATE-CALLBACK` | The same payment is counted more than once | One payment should make one order and take one item from stock. |
| `TK-PAY-AFTER-EXPIRY` | A payment arrives after the seat was given away | Only one customer may own the seat, and a payment that comes too late should be refunded. |
| `TK-DUP-ALLOCATION` | Two people book the last seat | Exactly one customer should get the seat. |
| `TK-REPEATED-CALLBACK` | The same payment message arrives again | One payment should make one booking. |
| `TK-PAID-NO-SEAT` | A customer pays but gets no seat | A customer who pays should get the seat, or get the money back automatically. |
| `TK-CANCEL-BOOK-RACE` | A cancel and a new booking collide | A cancelled booking should stay cancelled, and the seat should belong to the new booking. |
| `DO-RETRIED-JOB` | The same release step runs twice | A release job should be applied once. |
| `DO-STALE-LEASE` | A slow release finishes after its lock ran out | Only one release may change the live system, and a release whose lock ran out should be rolled back. |
| `DO-ENV-CLAIM` | Two releases grab the same system | Only one pipeline may hold the lock on a system at a time. |
| `DO-ARTIFACT-NO-RECORD` | A file goes out but is never written down | Every published file should have a record, or be taken back down. |
| `DO-ROLLBACK-RACE` | A rollback and a new release collide | The live system should run the newest confirmed release, and a rolled-back release should stay rolled back. |
| `BK-DOUBLE-POSTING` | The same transfer is recorded twice | A transfer instruction should be recorded once. |
| `BK-LATE-SETTLEMENT` | A payment settles after its money was spent | The same money may be spent only once, and a late settlement should be reversed. |
| `BK-DUPLICATE-TRANSFER` | Two copies of a transfer both go through | Only one transfer should be made for each payment reference. |
| `BK-PARTIAL-FAILURE` | Money leaves one account and never arrives | Money taken out should arrive, or be put back. |
| `BK-OVERDRAFT-RACE` | Two withdrawals use the same balance | The balance should match the ledger and never go below zero, and a declined withdrawal should stay declined. |
| `LG-DUPLICATE-SHIPMENT` | The same dispatch makes several shipments | One dispatch should make one shipment. |
| `LG-LATE-PICKUP-NOTICE` | A pickup notice arrives after the loading slot was given away | A loading slot may be used by one carrier, and a late shipment should be booked again. |
| `LG-DOUBLE-ALLOCATION` | Two warehouses promise the last item | The last unit should go to one order only. |
| `LG-STOCK-SYNC-LAG` | An order is confirmed for an empty shelf | A confirmed order should be packed, or put on back-order. |
| `LG-LOST-STOCK-UPDATE` | Two scanners overwrite each other | The stock record should match the units that moved, and a cancelled pick should stay cancelled. |

## The protections

| Code name | Plain name |
|---|---|
| `idempotency_keys` | A unique ID on every request |
| `dedupe_events` | Ignore repeated messages |
| `reservation_validation` | Check the hold first |
| `payment_reconciliation` | Match payments to holds |
| `state_transition_rules` | Only allow changes that make sense |
| `waiting_queue` | A waiting line |
| `capacity_increase` | More workers for the rush |
| `atomic_reservation_updates` | Take an item in one step |
| `atomic_seat_updates` | Book a seat in one step |
| `compensating_refund` | An automatic refund |
| `lease_validation` | Check the lock first |
| `deploy_reconciliation` | Match releases to records |
| `release_state_machine` | Only allow release changes that make sense |
| `atomic_environment_lock` | Take the lock in one step |
| `compensating_unpublish` | Take back what has no record |
| `hold_validation` | Check the money hold first |
| `settlement_reconciliation` | Match settlements to holds |
| `ledger_state_machine` | Only allow ledger changes that make sense |
| `atomic_ledger_update` | Write the ledger in one step |
| `compensating_reversal` | An automatic reversal |
| `slot_validation` | Check the loading slot first |
| `pickup_reconciliation` | Match pickups to loading slots |
| `shipment_state_machine` | Only allow shipment changes that make sense |
| `atomic_stock_update` | Update stock in one step |
| `compensating_backorder` | An automatic back-order |

## The audits, before and after

`frontend/scripts/jargon-audit.mjs` drove every place and state of the product in a real browser (Home with and without a server's keys, the five worlds, your own case, the Arena running and finished, the Battle Room and its round sheet, the Vault with the public site's real notebook, the Lab and its Data drawer, eight kinds of refusal, offline, and the replay build) at 1280 x 720 and 390 x 844, first in the interface as it was at the start of Phase 9 (the commit `0bbb8db`, with the seed list of terms of the brief) and then in the Plain view as it is now. It listed every string a person can see or hear: the text, the names and tooltips, and the text that is only read aloud.

| | Before (the interface at `0bbb8db`) | After (the Plain view, 21 December 2026) |
|---|---|---|
| States visited | 123 | 166 |
| Strings listed, outside "Technical details" (the same string on two screens counts twice) | 10,863 | 15,905 |
| Strings with builders' language (the 58 banned patterns of this page) | 3,275 | 0 |
| Different strings | 935 | 1,074 |
| Different strings with builders' language | 425 | 0 |

The first scan used only the seed list of the brief (it found 2,726 of the 10,863 strings, and 355 of the 935 different ones); the table above grew from what it found, and the numbers in the table here are the same strings counted with the table's own patterns (`AUDIT_RESCAN=results/demo/phase9-check/jargon-audit-before.json node frontend/scripts/jargon-audit.mjs`), so that before and after are counted alike. The raw list, with where each string was found, is `results/demo/phase9-check/jargon-audit-before.json`.

The audit after is `results/demo/phase9-check/jargon-audit-after-plain.json`, from a private server with no model or memory key (every run in it is scripted and costs nothing) and the replay build. It read the banned patterns from this page, so a hit in the Plain view fails the run; none was found, and the run reported no problem of its own. The 166 states have 217 more strings (27 different) inside "Technical details", where the builders' names are meant to be, and they are not counted above. Nothing in the audit says that the words are clear to a person: that is what the simulated reviews (`results/demo/phase9-check/clarity/`) tried to find, and what `docs/CLARITY_TEST.md` asks real people.
