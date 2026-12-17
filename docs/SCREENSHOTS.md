# Running application

These are browser screenshots, not mockups: 1280×720 on a desktop, 1280×1000 for the Memory Vault (so its whole
constellation fits) and 390×844 on a phone. Generate them with `make demo` running in another terminal, then
`cd frontend && npm run capture`. The capture script drives a real local API/SSE run (scripted agents, Memory OFF,
so the persistent Hindsight bank is never written to) and replays the committed real-memory story for the memory
screens. It fails on any page error or console error and on sideways scrolling, and it writes its raw scripted run and
its browser assertions, including which Lab state it saw, under `results/demo/`.

What is real in them: the Verifier executes the tests (deterministic), the Hindsight calls in the recorded story are
real (see [results/story/NOTE.md](../results/story/NOTE.md)), and the Lab shows only validated benchmark records. What
is scripted is labelled on screen: the agents of the live run and of the recorded story carry a `SCRIPTED` badge, and
the recording carries `RECORDED`.

## Decision Studio

![Decision Studio](screenshots/decision-studio.png)

Pick a world (E-commerce, Ticket booking or DevOps; the number is how many Verifier tests it has), write or keep the
decision, choose scripted or real agents, Memory on or off, and launch. **Real model** names the provider and its model
(here Gemini, `gemini-3.5-flash-lite`), and with both keys configured a small Gemini | Groq choice appears beside it; the
ring at the top counts what is left of the app's own request cap. The three dots say whether the backend, Memory and
the real model are available. **Recorded demo** replays the two-chapter story offline, **Real run** replays the recorded run
of a real model, and **Live story** runs the story live; the strip underneath is the loop: plan, attack, prove, fix, learn,
reuse.

## Simulation Arena

![The Arena while a live run is in progress](screenshots/arena-attack.png)

The scene is drawn from the run's events. Here the Verifier has just executed `EC-LOAD-TIMEOUT` against plan v1 and the
plan cracked (90% of the payments timed out); the Strategist, about to revise, glows. Hindsight shows 0 because this run
has Memory OFF. The bar underneath plays, pauses, steps and scrubs the run.

![The finished run](screenshots/simulation-arena.png)

The same run finished: plan v4 passes 3 of 3 executed checks, and the countermeasures the Strategist added are drawn as
icons on rings around the plan.

![Inspect mode with the failing test opened](screenshots/arena-inspect.png)

Inspect says in words what happened (Failed, Fixed, Verified). The inspector shows the violated invariant, the measured
evidence (90.0% of 10,000 payments timed out, limit 1%) and the numbers before and after the fix.

![Recorded story, ticket-booking chapter](screenshots/story-reuse.png)

In the second chapter the three lessons recalled from e-commerce are listed with the tests where the Verifier executed
the same failure class again: two of the three matched a test in this run, and the capacity lesson has no matching test.
The agents are scripted, so this shows what memory recalled and which tests matched, not a behavioural benefit; whether
memory helps is what the Lab measures.

![Presenter mode](screenshots/presenter-mode.png)

Presenter mode (`P`): the chrome disappears and the story gets the whole screen. `Esc` exits, `1` to `5` switch screens
and the arrow keys step through the story.

![The recorded run of a real model](screenshots/real-run.png)

**Real run** in the Studio replays one recorded run of a real model (`openai/gpt-oss-120b` through Groq, 11 requests) with
real Hindsight memory, labelled both **Recorded** and **Real model**. It is shown as it happened: in the e-commerce chapter
the model selected tests it had already run again and never found the countermeasure for `EC-RESERVATION-EXPIRY`, so plan v4
passes 1 of 2 executed checks and the Battle Room counts 1 unresolved. Ticket booking then recalled the lessons, attacked the
matching test in round 1 and passed 2 of 2. The recording also keeps a real 42-second wait for the free tier, which the status
shows as "Waiting 42 s for the Groq free tier". It is one run, not a benchmark.

## Battle Room

![Battle Room with executed evidence](screenshots/battle-room.png)

The full transcript, round by round: the plan, Nemesis' attack, the Verifier's result with a before and after (here 90%
to 0% of payments timed out), the revision and the re-run. Swarm consequences are always labelled hypothetical.

## Memory Vault

![Recorded Memory Vault](screenshots/memory-vault.png)

The lessons of the recorded story as a constellation: each lesson was stored only after the Verifier executed the
failure, and sits with the e-commerce test it came from. A ticket-booking test that verified the same failure class again
links back to it. **Memory activity** above lists every Hindsight call of the run with its measured latency; a Memory OFF
run has none. Live, the Vault reads the real Hindsight bank and shows designed loading, empty, unconfigured and
unreachable states instead of invented content. How memory is used: [HINDSIGHT.md](HINDSIGHT.md).

## Intelligence Lab

![Intelligence Lab race](screenshots/intelligence-lab.png)

The race: the same model and budget with Memory OFF against Memory ON, round by round, drawn from the raw records of the
newest benchmark that passed server-side validation (here the second, pre-registered one, `gpt-oss-120b` at temperature
0.6 and five paired repetitions; the v1 chip switches to the first benchmark and the numbers switch repetition). The verdict
above it states the result as measured, and a metric the benchmark could not measure stays `TBD` (amber), never an estimate.
While no validated run exists the Lab says so, and a benchmark that is still running or incomplete is listed beside the
validated one and labelled incomplete wherever its numbers appear. Scripted and mock runs never fill it. Analyses:
[BENCHMARK.md](BENCHMARK.md) for v1 and [BENCHMARK_V2.md](BENCHMARK_V2.md#reading-the-v2-result) for v2.

## A live run with a real model

These are not produced by `npm run capture`. They are 1280×720 JPEGs from the real-model test (a real Gemini run, real
Hindsight memory, shot by Playwright; [REAL_TEST.md](REAL_TEST.md) has the numbers and what failed), kept with the records
they show under `results/real-test/`. Each is one run, not a benchmark.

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

On phones the five screens move to a bottom tab bar and the status stays above the content.

![Mobile Decision Studio](screenshots/mobile-studio.png)
![Mobile Simulation Arena, mid-run](screenshots/mobile-arena.png)
![Mobile Battle Room](screenshots/mobile-battle-room.png)
![Mobile Memory Vault](screenshots/mobile-memory-vault.png)
![Mobile Intelligence Lab](screenshots/mobile-intelligence-lab.png)
