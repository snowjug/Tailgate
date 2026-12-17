# A three-minute demo for judges

One path through the running app, with the exact clicks, what appears, and what to say. Everything below is behaviour
the app really has. Nothing in the main path spends model quota: the live run uses the labelled scripted agents, and the
memory screens replay a recorded story whose Hindsight calls were real.

## Before you start

- `make demo`, then open <http://localhost:5173> in a window of at least 1280×720 at 100% zoom. The shell shows
  **Backend connected**. In the Studio the three dots (Backend, Memory, Model) are green when the Hindsight key and a
  real-model key (Gemini or Groq) are configured; the main path works without them.
- No backend? The same path works on the public page, <https://snowjug.github.io/Tailgate/>, except step 2 (a live run):
  start with **Recorded demo** instead. The page says "Live runs need the backend." on the controls it disables.

## The path

### 0:00 The decision studio (20 s)

The app opens on **Decision Studio**: "Pick a world, then try to break the plan." You see three worlds (E-commerce, Ticket
booking, DevOps) with the number of Verifier tests each has, the decision text, **Scripted** selected, a big **Launch**, and
the loop underneath: plan, attack, prove, fix, learn, reuse.

> Say: "Tailgate attacks a decision before reality does. An adversary proposes failures, a deterministic Verifier executes
> them, and Hindsight remembers only what was proven."

### 0:20 Watch a plan break (45 s)

Click **Launch** (E-commerce, Scripted, Memory off). The Arena opens. Strategist is on the left, the plan in the middle,
Nemesis on the right, Hindsight below. After a few seconds Nemesis lands an attack: a chip `EC-LOAD-TIMEOUT 90%` and
the plan cracks; the Strategist glows while it revises. Click **Skip to result**: the plan has grown rings of
countermeasures and the counters read 3 of 3 checks passed, 3 failures found.

> Say: "The agents are scripted here, so the demo costs no quota and repeats exactly, and the badge says so. What breaks is
> not scripted: the Verifier runs a simulator, and 90% of 10,000 payments time out."

Playback is yours: pause, step, scrub, or ½× / 1× / 2×.

### 1:05 The proof (30 s)

Click **Inspect**, then **List**. The inspector on the right shows the verifier test `EC-LOAD-TIMEOUT`: FAIL, seed 42, the
invariant that must hold (timeout rate at most 1%, no retry storm), the measured evidence (90.0% of 10,000 payments timed
out) and the numbers before and after the fix (90% to 0%). Then click **Battle Room**: round one, with the baseline plan,
Nemesis' attack, the Verifier's before and after, the revision and the re-run.

> Say: "A fix only counts when the same test, with the same seed, passes with the countermeasures added. Stakeholder
> consequences from the Swarm are labelled hypothetical; they are never measured."

### 1:35 The lesson outlives the scenario (45 s)

Click **Recorded demo** (top right), then **Skip to result**. The Arena opens on the second chapter, Ticket booking. Click
**Inspect**, then **Graph**: at the top, "Recalled lessons · 3 · E-commerce", then the plan versions and rounds; the
inspector lists where this run verified those lessons again (`TK-PAY-AFTER-EXPIRY`: failed, then fixed).

Click **Memory Vault**. You see "The lesson outlives the scenario.", three lessons, a **Memory activity** strip with one bar
per Hindsight call and its measured latency, and the constellation: each lesson tied to the e-commerce test it came from and
to the ticket-booking test that verified the same failure class again.

> Say: "The agents in this recording are scripted; the memory is real: twelve Hindsight calls on a disposable bank, each
> timed. A lesson is stored only after the Verifier executed the failure, and an unverified idea can never get in.
> `docs/HINDSIGHT.md` shows every call."

### 2:20 Does memory help? (30 s)

Click **Intelligence Lab**. It opens on the second benchmark, v2 (the lock means it was pre-registered), with the first, v1, as
a chip beside it. The race starts by itself: a Memory OFF lane against a Memory ON lane, round by round, for five repetitions
(the numbers pick one). The verdict reads "Memory ON was not better on 4 of 7 metrics", and one metric is an amber `TBD`. Click
the **v1** chip for the first benchmark ("not better on 5 of 7"). Click **Data**, then **Verify in browser**: every raw record
of the selected benchmark is hashed again and compared with its manifest ("All 15 records match the manifest").

> Say: "These are the two real benchmarks, shown exactly as measured. The second was pre-registered before it ran, so we could
> not tune it, and it did not support its hypothesis: in this sample memory did not make the agents find more failure modes.
> We publish that. What memory demonstrably does is carry a verified lesson into a new domain, which the Vault shows.
> `docs/BENCHMARK_V2.md` has the reading."

### 2:50 Close (10 s)

Press `P`: presenter mode hides the chrome and gives the story the whole screen. `Esc` leaves it, `1` to `5` switch screens.

## If there is more time

- **Real run** (Studio): a recorded run of the real model, labelled **Recorded** and **Real model**, with real Hindsight
  memory. It works offline, spends no quota, and is shown as it happened: in the e-commerce chapter the model never got one
  check to pass (the Battle Room says "1 unresolved"), and in ticket booking it recalled the lessons and passed both checks.
  It is one run, not a benchmark, so use it to show that the real path works, not to claim a result.
- **Live story** (Studio): runs both chapters through the real API with Memory on. The agents are scripted unless **Real
  model** is chosen, but the Hindsight calls are real and go to the persistent bank, so it needs the Hindsight key and is
  slower than the scripted path: every Hindsight call is a network round trip (several seconds each in the recording).
- **Real model** (Studio, walked in a real browser with Gemini): choose **Real model**, and a real provider plays Strategist
  and Nemesis. With both keys configured a small Gemini | Groq choice appears; Gemini is the default. Click **Launch** (or
  **Live story**): the Arena and the Battle Room carry a **Real model** badge and "Swarm off". A run takes about a minute
  (20 to 74 s in the ten saved runs of [docs/REAL_TEST.md](REAL_TEST.md)) and spends 5 to 10 Gemini requests of the app's own
  cap; the Studio's quota chip counts what is left of its 400 requests per rolling 24 hours. Say so when it happens: Google sometimes answers "high
  demand" (a 503), and the app retries and falls back to a second model, so the run goes on. A real run can also end with a
  failure it never fixed; the Battle Room then says "1 unresolved" and "Not a guarantee", and that is the honest result, not a
  bug. For Groq, a short wait is shown as "Waiting N s for the Groq free tier", and if the daily quota is used up the run stops
  with "Paused for the Groq free tier", the time the next request should be possible, and a **Resume** button; Gemini says
  "Waiting N s for the Gemini request limit" and "Paused at the Gemini request limit", with the same Resume. Both pauses are
  tested against stand-ins for the endpoints and a mocked backend; neither has been seen against a real quota, so treat this as
  an extra, not as the demo.

## What not to claim

- Not that memory made the agents better: neither measured benchmark shows that. Claim the verified transfer.
- Not that the scripted agents are a model, or that a completed run is a production safety guarantee ("Not a guarantee" is
  on the Battle Room for a reason).
- Not that a real-model run proves anything: it is one run of a small model on synthetic worlds, and some end with failures
  unresolved. Say what it shows (the real path works end to end), not a result.
- Not a number the Lab shows as `TBD`.

## If something goes wrong

| What you see | What it means | What to do |
|---|---|---|
| "Backend offline" in the Studio | the API is not running | **Recorded demo** works without it, or use the public page |
| The Memory or Model dot is not green | a key is missing | the main path still works; skip the extras |
| The Lab says it has no validated evidence | no benchmark passed validation on this server | say so; it shows `TBD` instead of numbers |
