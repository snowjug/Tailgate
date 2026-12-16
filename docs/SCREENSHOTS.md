# Running application

These are browser screenshots, not mockups, taken at 1280×720 (desktop) and
390×844 (phone). Generate them with `make demo` running in another terminal, then
`cd frontend && npm run capture`. The capture script drives a real local API/SSE
run (scripted agents, Memory OFF, so the persistent Hindsight bank is never
written to), replays the committed recorded story for the memory screens, asserts
that every benchmark cell is either a validated real-model value or `TBD` and that no
screen scrolls sideways, and writes its raw scripted run and browser assertions
(including which Lab state it saw) under `results/demo/`.

The Arena and Battle Room show actual deterministic verifier execution with
scripted agents, labelled as such. The recorded story (e-commerce, then ticket
booking) replays two committed scripted runs: the three lessons the first run
stored are the ones the second recalls. Scripted agents ignore recalled lessons,
so that part of the story shows the data flow, not a behavioural benefit. The
Intelligence Lab is different: it shows only validated real-model measurements.

## Decision Studio

![Decision Studio](screenshots/decision-studio.png)

The first screen tells the five-step story (decision, attack, proof, lesson,
reuse in a new domain) and offers two obvious starts: the instant offline
**Recorded demo**, and **Run the story live** (e-commerce then ticket booking,
both with Memory ON). Your own decision sits beside it.

## Simulation Arena

![Arena while a live run is in progress](screenshots/arena-live-status.png)

The always-visible status bar names who is acting (here the Strategist, right
after the Verifier proved a failure), which round of how many, and where the run
is in the story. The inspector follows the run and already explains why the first
test failed.

![Finished live run with the failing test opened in the inspector](screenshots/simulation-arena.png)

Every node says in words what happened (Failed, Fixed, Verified), not just in
colour. The inspector shows the violated invariant clauses, the numbers that
matter before and after the fix, and the countermeasures the Strategist added.

![Recorded story, ticket-booking chapter](screenshots/story-reuse.png)

In the second chapter the lessons recalled from e-commerce are linked to the
tests where the Verifier executed the same failure class again.

## Battle Room

![Battle Room with executed evidence](screenshots/battle-room.png)

The full transcript: the plan, Nemesis' challenge, and for every test why it
failed (violated clauses), the measured evidence, a before and after view of the
re-run with the countermeasures added, and a step-by-step trace. Swarm
consequences are always labelled hypothetical.

## Memory Vault

![Recorded Memory Vault](screenshots/memory-vault.png)

Lessons are grouped by failure class. A lesson that e-commerce stored and ticket
booking verified again shows the transfer. Live, the Vault reads the real
Hindsight bank and shows designed loading, empty, unconfigured and unreachable
states instead of invented content.

## Intelligence Lab

![Intelligence Lab with validated real-model evidence](screenshots/intelligence-lab.png)

The Lab loads the newest benchmark that passed server-side validation as real-model
evidence (record checksums, seeds, fairness, one model, no errors). Here:
`openai/gpt-oss-120b`, 5 paired repetitions, mean [min, max], with the model,
repetitions, retries, free-tier limits and protocol next to the numbers. Memory ON
did not outperform OFF in this sample, and the Lab simply shows the numbers; a
censored metric stays `TBD`. While no validated run exists every cell reads `TBD`
with the reason, and a benchmark that is running appears as a live progress card
(a rate-limit wait is shown as normal progress). Scripted and mock runs never
fill these cells. Analysis: [BENCHMARK.md](BENCHMARK.md).

## Mobile

On phones the five screens move to a bottom tab bar, the status bar stays pinned
above the content, and the Arena offers the readable step list instead of a canvas.

![Mobile Decision Studio](screenshots/mobile-studio.png)
![Mobile Simulation Arena, mid-run](screenshots/mobile-arena.png)
![Mobile Battle Room](screenshots/mobile-battle-room.png)
![Mobile Memory Vault](screenshots/mobile-memory-vault.png)
![Mobile Intelligence Lab](screenshots/mobile-intelligence-lab.png)
