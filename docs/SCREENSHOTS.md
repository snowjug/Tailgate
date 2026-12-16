# Running application

These are browser screenshots, not mockups, taken at 1280×720 (desktop) and
390×844 (phone). Generate them with `make demo` running in another terminal, then
`cd frontend && npm run capture`. The capture script drives a real local API/SSE
run (scripted agents, Memory OFF, so the persistent Hindsight bank is never
written to), replays the committed recorded story for the memory screens, asserts
that unmeasured benchmark cells stay `TBD` and that no screen scrolls sideways,
and writes its raw scripted run and browser assertions under `results/demo/`.

The Arena and Battle Room show actual deterministic verifier execution with
scripted agents, labelled as such. The recorded story (e-commerce, then ticket
booking) replays two committed scripted runs: the three lessons the first run
stored are the ones the second recalls. Scripted agents ignore recalled lessons,
so that part of the story shows the data flow, not a behavioural benefit. The Lab
intentionally shows `TBD` because no real model benchmark exists.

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

![Intelligence Lab awaiting real evidence](screenshots/intelligence-lab.png)

Every unmeasured cell reads `TBD`, with a plain explanation of what would fill
it: a real Groq model run against real Hindsight, with every raw record saved.
Scripted runs never fill these cells.

## Mobile

On phones the five screens move to a bottom tab bar, the status bar stays pinned
above the content, and the Arena offers the readable step list instead of a canvas.

![Mobile Decision Studio](screenshots/mobile-studio.png)
![Mobile Simulation Arena, mid-run](screenshots/mobile-arena.png)
![Mobile Battle Room](screenshots/mobile-battle-room.png)
![Mobile Memory Vault](screenshots/mobile-memory-vault.png)
![Mobile Intelligence Lab](screenshots/mobile-intelligence-lab.png)
