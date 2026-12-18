# Running application

These are browser screenshots, not mockups: 1280×720 on a desktop and 390×844 on a phone. Generate them with `make demo`
running in another terminal, then `cd frontend && npm run capture`. The capture script drives a real local API/SSE run
(scripted agents, Memory OFF, so the persistent Hindsight bank is never written to) and replays the committed
real-memory story for the memory screens. It fails on any page error or console error and on sideways scrolling, and it
writes its raw scripted run and its browser assertions, including which Lab state it saw, under `results/demo/`.

What is real in them: the Verifier executes the tests (deterministic), the Hindsight calls in the recorded story are
real (see [results/story/NOTE.md](../results/story/NOTE.md)), and the Lab shows only validated benchmark records. What
is scripted is labelled on screen: the agents of the live run and of the recorded story carry a `SCRIPTED` badge, and
the recording carries `RECORDED`.

The interface is one world with five places: a scene behind everything, a rail at the top (the name, the badges of what
is on screen, the four lamps) and a dock at the bottom. [ARCHITECTURE.md](ARCHITECTURE.md#the-interface) describes how it
is built; the pictures below are what it looks like.

## Decision Studio

![Decision Studio](screenshots/decision-studio.png)

The Home: a headline, three worlds as gates (E-commerce, Ticket booking, DevOps) and one launch bar. **Mode** is Run,
Story (two runs: what e-commerce learns, ticket booking recalls) or Recording (a saved run replayed, nothing computed).
**Agents** is Scripted or Real model; **Real model** names the provider and its model (here Gemini,
`gemini-3.5-flash-lite`), and it is the default whenever the server has a key. A line under **Launch** says what the
chosen combination does. The four dots top right are the lamps (backend, memory, model, quota) and say all of it on hover
or focus.

![The Customize sheet](screenshots/studio-customize.png)

**Customize** opens the sheet: the decision, what success means and the guardrails, the Memory switch, and, with both
keys configured, the Gemini | Groq choice and what is left of the app's own request cap.

## Simulation Arena

![The Arena at the moment the Verifier proves a failure](screenshots/arena-killcam.png)

The scene is drawn from the run's events and fills the screen. The glass line along the top is the run: the chapter, the
agents' badge, playback, and a film strip with one frame per round (rose where a test failed, emerald where it passed
after the fix) that is also the scrubber. When the Verifier proves a failure the camera slows and moves in on the broken
shield, and the number the executed test measured counts up: here 90% of the payments timed out (`EC-LOAD-TIMEOUT`, plan
v1). The number is that test's own evidence; a failure with no measurement shows its class instead.

![The Arena while the Strategist revises](screenshots/arena-attack.png)

A moment later the camera follows the Strategist, who is revising the plan. Nemesis' chip shows the same failure
(`EC-LOAD-TIMEOUT 90%`) and Hindsight shows 0 because this run has Memory OFF.

![The finished run](screenshots/simulation-arena.png)

The same run finished: plan v4 passes 3 of 3 executed checks, the countermeasures the Strategist added are drawn as icons
on rings around the plan, and the numerals say 3 passing, 3 failures proved, 0 lessons stored.

![Inspect mode with the failing test opened](screenshots/arena-inspect.png)

**Inspect** says in words what happened (Failed, Fixed, Verified). The inspector shows the violated invariant, the measured
evidence (90.0% of 10,000 payments timed out, limit 1%) and the numbers before and after the fix.

![Recorded story, ticket-booking chapter](screenshots/story-reuse.png)

In the second chapter the three lessons recalled from e-commerce are listed with the tests where the Verifier executed
the same failure class again: two of the three matched a test in this run, and the capacity lesson has no matching test.
The agents are scripted, so this shows what memory recalled and which tests matched, not a behavioural benefit; whether
memory helps is what the Lab measures.

![Presenter mode](screenshots/presenter-mode.png)

Presenter mode (`P`): the rail, the dock and the lamps disappear, the control line fades while the pointer is idle, and
the story gets the whole screen (the capture is taken a moment after it starts, so the line is still showing). `Esc`
exits, `1` to `5` switch places and the arrow keys step through the story.

![The recorded run of a real model](screenshots/real-run.png)

**Recording** with **Real model** chosen in the Studio replays one recorded run of a real model (`openai/gpt-oss-120b` through Groq, 11 requests) with
real Hindsight memory, labelled both **Recorded** and **Real model**. It is shown as it happened: in the e-commerce chapter
the model selected tests it had already run again and never found the countermeasure for `EC-RESERVATION-EXPIRY`, so plan v4
passes 1 of 2 executed checks and the Battle Room counts 1 unresolved. Ticket booking then recalled the lessons, attacked the
matching test in round 1 and passed 2 of 2. The recording also keeps a real 42-second wait for the free tier, which the status
shows as "Waiting 42 s for the Groq free tier". It is one run, not a benchmark.

## Battle Room

![Battle Room: one card per round](screenshots/battle-room.png)

A replay booth: one card per round, each with a still of the round (the plan's shield cracked where a test failed), the
number that changed (here 90% to 0% of payments timed out, then 2 to 1 customers holding the same stock unit) and the
tests that ran, failed first and fixed after the arrow. The line above the cards is the whole run: 3 of 3 checks passing,
3 failures proved, and the provenance badges ("Not a guarantee", "Scripted"). With more rounds than fit, the cards snap
along a strip.

![The sheet behind Details](screenshots/battle-details.png)

**Details** opens the full transcript of that round in a sheet: the baseline plan, Nemesis' attack, the Verifier's result
with a before and after for every measured quantity, the revision and the re-run. Swarm consequences are always labelled
hypothetical.

## Memory Vault

![Recorded Memory Vault](screenshots/memory-vault.png)

The lessons of the recorded story as a map you are inside: each lesson was stored only after the Verifier executed the
failure, and sits with the e-commerce test it came from. A ticket-booking test that verified the same failure class again
links back to it, and a lesson that was reused more is drawn larger. The numerals in the header are the lessons, the
observations and the reuses; **Memory activity** below it lists every Hindsight call of the run with its measured
latency, and a Memory OFF run has none. Live, the Vault reads the real Hindsight bank and shows designed loading, empty,
unconfigured and unreachable states instead of invented content. How memory is used: [HINDSIGHT.md](HINDSIGHT.md).

![A lesson's details](screenshots/memory-vault-details.png)

Selecting a lesson opens its sheet from the bottom: the lesson verbatim, its provenance (the document, the test and the run
that stored it) and where it was reused. The map rises so the selected lesson stays in view above the sheet.

## Intelligence Lab

![Intelligence Lab race](screenshots/intelligence-lab.png)

The verdict is the headline. Under it, seven metrics sit in a row, each a short label with its two bars (Memory OFF in cyan,
Memory ON in violet; the values are in each tile's tooltip and in the table behind **Data**), and under those, the race:
the same model and budget with Memory OFF against Memory ON, round by round, drawn from the raw records of the newest
benchmark that passed server-side validation (here the second, pre-registered one, `gpt-oss-120b` at temperature 0.6 and five
paired repetitions; the v1 chip switches to the first benchmark and the numbers switch repetition). The verdict states the
result as measured, and a metric the benchmark could not measure stays `TBD` (amber), never an estimate. While no validated
run exists the Lab says so, and a benchmark that is still running or incomplete is listed beside the validated one and
labelled incomplete wherever its numbers appear. Scripted and mock runs never fill it. Analyses:
[BENCHMARK.md](BENCHMARK.md) for v1 and [BENCHMARK_V2.md](BENCHMARK_V2.md#reading-the-v2-result) for v2.

## A live run with a real model

These are not produced by `npm run capture`. They are 1280×720 JPEGs from the real-model test (a real Gemini run, real
Hindsight memory, shot by Playwright; [REAL_TEST.md](REAL_TEST.md) has the numbers and what failed), kept with the records
they show under `results/real-test/`. Each is one run, not a benchmark. They were shot before the interface was redesigned,
so they show the earlier layout (a sidebar and cards); what they record, the runs and their numbers, is unchanged.

![The Arena at the end of a real-model ticket-booking run](../results/real-test/gemini-20261217T1833Z-demo-story/screens/story-4-arena-done.jpg)

The Live story on the running demo, second chapter: the real model has revised the plan to v2, the Verifier passes all of
its executed checks, and the chip on Nemesis says it started from lessons recalled from the persistent bank. The **Real
model** badge replaces the scripted one.

![A real run that left a failure unresolved](../results/real-test/gemini-20261217T1807Z-ui/screens/ecommerce-on-4-battle.jpg)

The same Battle Room for a real run that never fixed one check: "1 unresolved" and "Not a guarantee", with **Swarm off**
(a real provider skips the Swarm narration). The model's plan is the honest outcome of what it did, not an error.

![The Memory Vault on the persistent bank after the story](../results/real-test/gemini-20261217T1833Z-demo-story/screens/story-6-vault.jpg)

The Vault live, on the demo's persistent bank `tailgate` (**LIVE**, not a recording): 18 verified lessons, 28 observations and
the Memory activity of the run that was just played, with each Hindsight call timed.

## Mobile

On phones the dock becomes a bottom tab bar, the lamps stay in the rail, and the Arena's control line wraps to three rows
above the scene. Nothing scrolls sideways down to 360 px (a test checks it on every screen).

![Mobile Decision Studio](screenshots/mobile-studio.png)
![Mobile Simulation Arena, mid-run](screenshots/mobile-arena.png)
![Mobile Battle Room](screenshots/mobile-battle-room.png)
![Mobile Memory Vault](screenshots/mobile-memory-vault.png)
![Mobile Intelligence Lab](screenshots/mobile-intelligence-lab.png)
