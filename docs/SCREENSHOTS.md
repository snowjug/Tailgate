# Running application

These are browser screenshots, not mockups: 1280×720 on a desktop and 390×844 on a phone. The site opens in **Plain** words,
so the first section is that view (`cd frontend && npm run capture:plain`, which drives the public site, or a server of your
own, in a real browser with nothing stored); every section after it is the **Technical** view, with the builders' names
(`?view=technical`, or the switch at the top), generated with `make demo` running in another terminal, then
`cd frontend && npm run capture`. The Technical capture script drives a real local API/SSE run
(scripted agents, Memory OFF, so the persistent Hindsight bank is never written to) and replays the committed
real-memory story for the memory screens. It fails on any page error or console error and on sideways scrolling, and it
writes its raw scripted run and its browser assertions, including which Lab state it saw, under `results/demo/`. (Run it
against `make demo`, or against `vite preview` of a build on another port; do not start a second Vite dev server from
`frontend/` while `make demo` is up: both keep their pre-bundled dependencies in `frontend/node_modules/.vite`, and the one
that did not write last then serves two copies of React, so that the Technical graph, a lazily loaded chunk, shows a blank
page with "Invalid hook call". Restarting the first one, for instance by touching `frontend/vite.config.ts`, cures it.)

What is real in them: the Verifier executes the tests (deterministic), the Hindsight calls in the recorded story are
real (see [results/story/NOTE.md](../results/story/NOTE.md)), and the Lab shows only validated benchmark records. What
is scripted is labelled on screen: the agents of the live run and of the recorded story carry a `SCRIPTED` badge (**Fixed
script** in Plain), and the recording carries `RECORDED`.

The interface is one world with five places: a scene behind everything, a rail at the top (the name, which world you are in,
the badges of what is on screen, the four lamps) and a dock at the bottom. **LIVE** in the rail means a running server with
its real model and memory (**ONLINE the app is ready** in Plain); the same slot on the GitHub Pages build reads **REPLAY** and
links to the live site, because there it is an offline replay of recorded runs. [ARCHITECTURE.md](ARCHITECTURE.md#the-interface)
describes how it is built; the pictures below are what it looks like.

## The default view: plain words

For someone who has never written code: everyday words, the five places named Start, Watch, Results, Memory and Does it
work?, a narrator that tells each step of a run and why, and a result card that says what broke, what stopped it and what to
do next. [PLAIN_LANGUAGE.md](PLAIN_LANGUAGE.md) maps each plain name to the technical one. Taken from the public site after the
last deploy; the example is a recording and nothing here starts a real-model run (the case is read by a fixed script, chosen
first).

**The first screen of a first visit**: what this is in one sentence, a line that offers a 30-second tour, the four steps, the
five situations and your own, **Start** and **Watch an example**. The tour, if you ask for it, is five steps.

![The first screen](screenshots/plain-home.png)
![The tour](screenshots/plain-home-tour.png)

**Watching the example**: the picture on the left, the story on the right (**Why?**, Back, Pause, Next, Skip to the end, the
story so far, who's who, read aloud), and a close-up on the first failure, with the number the Referee measured.

![The example, a few beats in](screenshots/plain-example.png)
![The close-up on the first failure](screenshots/plain-example-closeup.png)

**The result**: the verdict in words, what broke first, what was tried, what the plan now includes, what still breaks, what
was learned, the limits and what to do next.

![The result card](screenshots/plain-result.png)
![The whole result](screenshots/plain-result-open.png)

**Results, Memory and Does it work?**: each round as a small story; what the app has learned, with the lessons as dots you can
open; and an honest answer first about whether Memory helps (here: not better on 5 of the 7 measures).

![Results](screenshots/plain-results.png)
![Results, round by round](screenshots/plain-results-rounds.png)
![Memory](screenshots/plain-memory.png)
![A lesson](screenshots/plain-memory-lesson.png)
![Does it work?](screenshots/plain-lab.png)

**Your own situation**: write a few sentences, read how they were understood (labelled as a guess, with a fixed script or an AI
named), skip or answer the questions, see the card (what will be checked, how close the nearest practice world is, what cannot
be checked), run it, and read the report.

![Your own situation](screenshots/plain-case-box.png)
![The questions](screenshots/plain-case-questions.png)
![The card](screenshots/plain-case-card.png)
![The case report](screenshots/plain-case-report.png)

**Forget my data**, linked from the line that says how long the site keeps what you type: exactly what is deleted, and what is not.

![Forget my data](screenshots/plain-forget-data.png)

**On a phone**:

![Home](screenshots/plain-mobile-home.png)
![The example](screenshots/plain-mobile-example.png)
![The result](screenshots/plain-mobile-result.png)
![Results](screenshots/plain-mobile-results.png)
![Memory](screenshots/plain-mobile-memory.png)
![Does it work?](screenshots/plain-mobile-lab.png)

## Decision Studio (Technical view)

![Decision Studio](screenshots/decision-studio.png)

The Home: a headline, six gates (the five worlds, E-commerce, Ticket booking, DevOps, Banking and Logistics, and **Your own case**) and one
launch bar. **Mode** is Run,
Story (two runs: what e-commerce learns, ticket booking recalls) or Recording (a saved run replayed, nothing computed).
**Agents** is Scripted or Real model; **Real model** names the provider and its model (here Gemini,
`gemini-3.5-flash-lite`), and it is the default whenever the server has a key. **Memory** is Off, On or Both: On recalls
the lessons the Verifier proved earlier before round 1 and stores new ones, Off runs without memory, and Both plays the
same decision twice, once each way, and says what the difference was (the option shows what that costs, about 10 to 20
requests of the real model). A line under **Launch** says what the chosen combination does. The four dots top right are
the lamps (backend, memory, model, quota) and say all of it on hover or focus.

![The Customize sheet](screenshots/studio-customize.png)

**Customize** opens the sheet: the decision, what success means and the guardrails, and, with both keys configured, the
Gemini | Groq choice and what is left of the app's own request cap. (Memory is not here; it is the control on the Home.)
Under the decision, a line says what its words do: they change the plan the agents write, not what is proved, because the
proof runs in the world you picked.

## Your own case

The pictures in this section are the scripted analyst's (a keyword table: no model, nothing spent) and a scripted run with
Memory OFF, taken by `npm run capture`; the raw record of that run is `results/demo/case-run.json`. A real model reads a
case the same way and its words are labelled as its own ([REAL_TEST.md](REAL_TEST.md) has three real cases).

![Your own case: the text](screenshots/your-own-case.png)

The sixth gate. Choosing it swaps **Launch** for a text box (40 to 4000 characters, the count and what is missing shown
under it), who reads it (Scripted or Real model) and **Analyze my case**. Nothing is sent until that button is pressed, and
the line under it says where the text goes: with the scripted agents it stays on this server; with a real model it is sent to
Google Gemini and kept for the days the server says, and Hindsight stores only verified lessons, never the text. In the
offline replay the gate is shown but closed, with the reason ("Needs the live site: the replay has no model to read it.").

![The questions](screenshots/case-questions.png)

One reading, then a few questions, each optional: the suggested answers are chips ("Not sure" is the same as no answer),
there is a line to write in, and **Skip the questions** goes on with none. They are asked once and nothing is searched on the
web; the answers are added to the case as short "question: answer" lines.

![The case card](screenshots/case-card.png)

The card before any run, and nothing on it is a result because nothing has run. **PROVED** is what will be executed: the
closest world, the fit (what share of the failure classes named for the case have a test there) and the failure classes with
the catalog tests that will run. **HYPOTHETICAL** is what cannot be tested here, in the analyst's words and labelled so. Then
the cost, the Memory control and **Start the run**, **Edit my case** and **Pick a world instead**. When the fit is weak the
primary button reads "Run the closest simulator anyway" and the card says what that means.

![Assumptions you can change](screenshots/case-assumptions.png)

Under the tests, **Assumptions you can change**: each number a test of the plan uses that the case may restate, with what it
means, the simulator's own default, the range the server enforces and the tests it changes. A box left empty keeps the
default; a number the analyst proposed from the text starts in its box, tagged "Suggested from your case" with its reason in
the analyst's words, and typing another makes it "Set by you". A number that cannot be run is explained under its box and the
run does not start. Here the visitor stated 12 actors acting at once. The numbers are inputs to a run, never results, so they
do not wear a level tag.

![The Case report](screenshots/case-report.png)

After the run, **Case report** (beside **What changed** in the Arena) opens the report: your case, what was tested and why
(with the assumptions, whose they are, and that every other value is the simulator's default), then what the Verifier
executed, test by test, "Run at 12 at once", with the number before and after each fix (here 12 bookings for one seat, then 1).
**Download Markdown** and **Copy Markdown** export the same report, built from the same data.

![MAPPED, HYPOTHETICAL and what was not tested](screenshots/case-report-levels.png)

The three levels are named once and worn by every line: **MAPPED** says that this shows how the failure class behaves in the
closest simulator, not how your system behaves; **HYPOTHETICAL** lines are model sentences that were not executed, with every
figure removed and every line labelled; **Not tested** lists what the world has no test for. The Battle Room's header says the
run was of your own case and in which world.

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
on rings around the plan, and the numerals say 3 passing, 3 failures proved, 0 lessons stored. The control line says in
words what memory did in this run, "Memory OFF, nothing recalled" (a Memory ON run reads, for example, "Memory ON,
recalled 3, stored 4"), and **What changed** opens the account shown further down.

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

![What changed in the recorded ticket-booking run](screenshots/what-changed.png)

**What changed** (the button in the Arena's control line) is the account of what memory did, every line of it derived from the
run's own events and memory log, never written by hand. It lists the lessons recalled before round 1 (where each was learned,
how many runs reused it, and whether the Verifier ran a test of the same failure class in this run; "No test of this failure
class ran in this run" is said when none did), the lessons the run stored, each with the test whose verified fix it keeps, and
then what changed round by round. A Memory OFF run says that nothing was recalled. When the Home's Memory is **Both**, the
same decision runs twice, and the top of the sheet (and the Battle Room) compares the two: a table of final checks passed,
rounds, model requests and lessons recalled and stored, and one sentence that says what was measured, including "Memory ON
did worse here: 2 checks still failing against 0 without memory." when that is what happened.

![The recorded run of a real model](screenshots/real-run.png)

**Recording** with **Recorded real model** chosen in the Studio (the same option reads **Real model** when the page is live
and the run is new) replays one recorded run of a real model (`openai/gpt-oss-120b` through Groq, 11 requests) with
real Hindsight memory, labelled both **Recorded** and **Real model**. The control line says what memory did: "Recorded with
Memory ON, nothing recalled, stored 2", because the e-commerce chapter started from an empty bank. It is shown as it
happened: in the e-commerce chapter
the model selected tests it had already run again and never found the countermeasure for `EC-RESERVATION-EXPIRY`, so plan v4
passes 1 of 2 executed checks and the Battle Room counts 1 unresolved. Ticket booking then recalled the lessons, attacked the
matching test in round 1 and passed 2 of 2. The recording also keeps a real 42-second wait for the free tier, which the status
shows as "Waiting 42 s for the Groq free tier". It is one run, not a benchmark.

## Battle Room

![Battle Room: one card per round](screenshots/battle-room.png)

A replay booth: one card per round, each with a still of the round (the plan's shield cracked where a test failed), the
number that changed (here 90% to 0% of payments timed out, then 2 to 1 customers holding the same stock unit) and the
tests that ran, failed first and fixed after the arrow. The line above the cards is the whole run: 3 of 3 checks passing,
3 failures proved, and the badges ("Memory OFF, nothing recalled", "Not a guarantee", "Scripted"). With more rounds than
fit, the cards snap along a strip. For a run that used memory, the line above the cards says what it recalled and stored, and a
Memory block under the cards lists the recalled lessons ("Recalled before round 1") and what the run stored. With **Both**,
tabs switch between the Off run and the On run and their comparison sits above the cards.

![The sheet behind Details](screenshots/battle-details.png)

**Details** opens the full transcript of that round in a sheet: the baseline plan, Nemesis' attack, the Verifier's result
with a before and after for every measured quantity, the revision and the re-run. Swarm consequences are always labelled
hypothetical.

![The Battle Room of a banking run](screenshots/world-banking.png)
![The Battle Room of a logistics run](screenshots/world-logistics.png)

The same Battle Room for the **Banking** and **Logistics** worlds, one scripted run each with Memory Off. The Verifier
counts what its own simulator holds, in that world's words: ledger postings made (5 to 1), transfers executed (4 to 1) and
the payments that spent the same funds for banking; shipments created, allocations of the last unit and carriers using
one dock slot for logistics. Each run ends green in three rounds because the scripted agents add the countermeasures of
the failed tests, and the countermeasures that the last test needs were added by the two rounds before it.

## Memory Vault

![Recorded Memory Vault](screenshots/memory-vault.png)

The lessons of the recorded story as a map you are inside: each lesson was stored only after the Verifier executed the
failure, and sits with the e-commerce test it came from. A ticket-booking test that verified the same failure class again
links back to it, and a lesson that was reused more is drawn larger. The numerals in the header are the lessons, the
observations and the reuses; **Memory activity** below it says in words what the run did with memory ("Recorded with
Memory ON, recalled 3, stored 4") and lists every Hindsight call of the run with its measured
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
benchmark that passed server-side validation (here the third, pre-registered one: `gemini-3.5-flash-lite` at temperature
0.6, five paired repetitions and a budget of five rounds; the v2 and v1 chips switch to the two earlier benchmarks, which
used `gpt-oss-120b`, and the numbers switch repetition). The verdict states the result as measured, here "Memory ON was not
better on 5 of 7 metrics". A repetition that did not reach all the tests has no number of rounds, so the Rounds tile and the
data table say how many finished, never an estimate (the v2 chip reads "0 of 5 finished" for Memory OFF and "3 of 5
finished, median 3" for Memory ON). While no validated run exists the Lab says so, and a benchmark that is still running or
incomplete is listed beside the validated one and labelled incomplete wherever its numbers appear. Scripted and mock runs
never fill it. Analyses: [BENCHMARK.md](BENCHMARK.md) for v1, [BENCHMARK_V2.md](BENCHMARK_V2.md#reading-the-v2-result) for
v2 and [BENCHMARK_V3.md](BENCHMARK_V3.md#reading-the-v3-result) for v3.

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

The Phase 6 gate runs (one real Gemini run each with Memory Off, On and Both, through the production stack) kept their
records, not pictures: they are under `results/real-test/phase6/` and described in [REAL_TEST.md](REAL_TEST.md).

## Mobile

On phones the dock becomes a bottom tab bar, the wordmark shrinks to its mark, the sandbox tag to "Sandbox", the rail's provenance
badges to their icons (their words stay for screen readers and are said again in the Arena's control line, the Battle Room's
scoreboard and the Vault's header) and the lamps to a compact button, so that **LIVE** or **REPLAY** and the four lamps fit the
rail at 360 px even with the recorded real-model run (a test checks it on every place). The Arena's control line wraps to rows
above the scene (the Memory state and **What changed** included). Nothing scrolls sideways down to 360 px (a test checks it on
every screen).

![Mobile Decision Studio](screenshots/mobile-studio.png)
![Mobile case card](screenshots/mobile-case-card.png)
![Mobile Simulation Arena, mid-run](screenshots/mobile-arena.png)
![Mobile Battle Room](screenshots/mobile-battle-room.png)
![Mobile Memory Vault](screenshots/mobile-memory-vault.png)
![Mobile Intelligence Lab](screenshots/mobile-intelligence-lab.png)
