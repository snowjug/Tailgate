# A three-minute demo for judges

One path through the running app, with the exact clicks, what appears, and what to say. Everything below is behaviour
the app really has; each step was walked in a real browser against the running app. Nothing in the main path spends
model quota: the live run uses the labelled scripted agents, and the memory screens replay a recorded story whose
Hindsight calls were real.

The site opens in **Plain** words, for someone who has never written code: the walk for that audience is the first section
below, and it spends nothing either. The three-minute path for judges uses the builders' names, so press **Technical** in
the top bar (or open `/?view=technical`) before its first step; the other view is one click away at any moment, and
[docs/PLAIN_LANGUAGE.md](PLAIN_LANGUAGE.md) maps each plain name to the technical one.

## Walk it as a newcomer (the default view, about four minutes)

Open <https://tailgate-live.centralindia.cloudapp.azure.com/> with nothing stored (a private window does it), in a window of
at least 1280×720. Everything below was walked that way in a real browser, on the site, after the last deploy.

1. **0:00 The first screen (20 s).** The header says **ONLINE the app is ready** and **Practice world: nothing real is
   touched**. The headline is "Fail in simulation. Win in reality.", and one sentence under it says what this is: "An AI makes
   a plan. Another AI tries to break it. A referee program checks what really happens, in a practice world where nothing real is
   touched." A line offers a 30-second tour ("New here? ...", **Show me around**, **No thanks**). Then the four steps (Plan,
   Attack, Prove, Remember), five situations and **Your own situation**, **Start** ("Runs the situation you picked, now.") and
   **Watch an example** ("Free and recorded. Under two minutes.").
   > Say: "Nothing here is real. It is a practice world. The only thing I would ask you to believe is the referee, and it is a
   > program, not an AI, so nobody can talk it into a verdict."
2. **0:20 Watch an example (under two minutes).** Press **Watch an example**. The picture is on the left: the Planner, the plan,
   the Attacker and Memory. The story is on the right, one short paragraph at a time, with **Why?** under each and **Back**,
   **Pause**, **Next** and **Skip to the end** whenever you want them. It begins "Here is the situation: A shop starts a big sale
   and a huge crowd tries to pay at the same moment. A fixed script plays the Planner and the Attacker here, instead of AIs."
   About 25 seconds in, the Referee reports the first failure ("90.0% of 10,000 payments timed out. No more than 1% should
   have. The plan broke.") and the picture closes in on **90%**. The Planner then adds protections and the Referee tries the
   same situations again, until "none of the 3 breaks the plan".
   > Say: "The Planner wrote a plan with nothing in it, and the Attacker found a way to break it. The referee ran it on a computer
   > model and counted: nine in ten payments failed. That number is measured, not guessed. Then the plan was fixed and tried again."
3. **The result card.** "Nothing we tried breaks the plan now." Under it: what broke first (with an example of what it could mean,
   marked as an example and not a prediction), what was tried, the protections the plan ended with, what was learned, the limits
   ("It is not a guarantee about your real system") and **What to do next**: see every round, see the story again, see what
   changed, try your own situation, save the summary as a file.
4. **Results, Memory, Does it work? (60 s).** In the bar at the bottom, **Results** tells each round as a small story;
   **Memory** shows what the app has learned (with **Mine** and **Shared**) and, for this example, says that it did not keep its
   notebook; **Does it work?** answers first, in a sentence: "Does Memory help? ... The honest answer: Memory was not better on 5 of
   the 7 measures", and then shows what was measured.
   > Say: "We tested whether Memory helps, three times, and it did not make the agents find more problems. We show that. What
   > Memory does do is carry a proven lesson from one kind of system into another."
5. **Your own situation (45 s).** On the first screen choose **Your own situation** and write two or three sentences about a
   system of your own (at least 40 characters). **Read my case** shows how it was read, labelled as a guess that was not tested;
   the **card** says what will be checked, how close the nearest practice world is (a partial match is said to be one), and what
   cannot be checked. **Check my case** runs it and ends in the same result card, with a **Case report** beside it. If you do not
   want the case read by a real AI (one request of the shared allowance, which the card says before the button is pressed), open
   **Options** while a situation is chosen and pick **A fixed script** first: the choice stays when you pick your own situation.
6. **Technical (5 s).** Press **Technical** at the top: the same product in the builders' names (Strategist, Nemesis, Verifier,
   Hindsight). Carry on with the path below.

**What this walk costs:** nothing. The example is a recording; **Start** with **A fixed script** and a case read by the keyword
table are labelled scripted. **Start** with **A real AI** is the one thing that spends the shared Gemini allowance: the real runs
of Phase 9 took 5 to 11 requests each (the ledger and the records are in
[results/real-test/phase9/](../results/real-test/phase9/README.md)).

## Before you start

- Open the live site, <https://tailgate-live.centralindia.cloudapp.azure.com/>, in a window of at least 1280×720 at 100%
  zoom (locally: `make demo`, then <http://localhost:5173>). Top right, the badge says **LIVE** and four small dots are the
  lamps: backend, memory, model and quota. Hover or focus them to read each one ("Backend connected", "Memory Hindsight is
  ready", the model, what is left of the request cap); the main path works without the last three.
- **With a model key the Home opens on Run, Real model and Memory ON.** Choose **Scripted** before you launch (the Home
  says what each choice does in one line under the launch button), or the first click spends real requests. A visitor of
  the live site has 3 real runs an hour and 30 scripted ones; the page says so, in words, if a limit is reached.
- No backend? The offline replay, <https://snowjug.github.io/Tailgate/>, has the same interface with the badge **REPLAY**:
  the same path works there, except step 2 (a live run): choose **Recording** instead. The page says "Live runs need the
  backend." on the controls it disables.
- `Ctrl` or `Cmd` + `K` opens the command palette from anywhere: it jumps to any place and can play the recorded story, the
  recorded real-model run, start a real run, or start presenter mode. A command that cannot run stays listed, with its reason.

## The path

### 0:00 The Home (20 s)

The app opens on **Decision Studio**: a headline, "Fail in simulation. Win in reality.", six gates (E-commerce, Ticket
booking, DevOps, Banking, Logistics and **Your own case**), and one launch bar. **Mode** is Run, Story or Recording; **Agents** is Scripted or Real model;
**Memory** is Off, On or Both, with one line under it that changes with the choice; **Customize** opens the decision, the
success and guardrail text and the provider. Along the bottom is the dock: Studio, Arena, Battle, Vault, Lab.

> Say: "Tailgate attacks a decision before reality does. An adversary proposes failures, a deterministic Verifier executes
> them, and Hindsight remembers only what was proven."

### 0:20 Watch a plan break (45 s)

Pick **Scripted**, keep **Run** and **E-commerce**, and click **Launch**. The Arena fills the screen: the Strategist on the
left, the plan in the middle, Nemesis on the right, Hindsight below. The strip along the top is the run itself, one frame
per round. When Nemesis lands an attack the camera follows, and when the Verifier proves the failure it moves in on the
broken shield while the measured number counts up: **90% timeouts**, `EC-LOAD-TIMEOUT`. Then the Strategist glows while it
revises. Click **Skip to result**: the plan has grown rings of countermeasures and the numerals read 3 of 3 checks passed,
3 failures found.

> Say: "The agents are scripted here, so the demo costs no quota and repeats exactly, and the badge says so. What breaks is
> not scripted: the Verifier runs a simulator, and 90% of 10,000 payments time out."

Playback is yours: pause, step, scrub the strip, or ½× / 1× / 2×.

### 1:05 The proof (30 s)

Click **Inspect**, then **List**. The inspector on the right shows the verifier test `EC-LOAD-TIMEOUT`: FAIL, seed 42, the
invariant that must hold (timeout rate at most 1%, no retry storm), the measured evidence (90.0% of 10,000 payments timed
out) and the numbers before and after the fix (90% to 0%). Then click **Battle** in the dock: one card per round, each with
a still of the round, its before and after numbers (90% to 0%) and its tests. **Details** on round 1 opens the whole account
in a sheet: the baseline plan, Nemesis' attack, the Verifier's before and after, the revision and the re-run.

> Say: "A fix only counts when the same test, with the same seed, passes with the countermeasures added. Stakeholder
> consequences from the Swarm are labelled hypothetical; they are never measured."

### 1:35 The lesson outlives the scenario (45 s)

Click **Studio**, choose **Recording** (Scripted stays selected), **Launch**, then **Skip to result**. The Arena opens on the
second chapter, Ticket booking. Click **Inspect**, then **Graph**: at the top, "Recalled lessons · 3 · E-commerce", then the
plan versions and rounds; the inspector lists where this run verified those lessons again (`TK-PAY-AFTER-EXPIRY`: failed,
then fixed).

Click **Vault**. You are inside the memory map: "The lesson outlives the scenario.", 3 lessons, 3 reuses, a **Memory
activity** strip with one bar per Hindsight call of this run (six, each timed: one recall, one reflect, four retains) and the
constellation: each lesson tied to the e-commerce test it came from and to the ticket-booking test that verified the same
failure class again. Click a lesson: a sheet shows it verbatim with its provenance and where it was reused.

> Say: "The agents in this recording are scripted; the memory is real: twelve Hindsight calls across the two chapters, on a
> disposable bank, each timed. A lesson is stored only after the Verifier executed the failure, and an unverified idea can
> never get in. `docs/HINDSIGHT.md` shows every call."

### 2:20 Does memory help? (30 s)

Click **Lab**. It opens on the newest benchmark, v3 (Gemini, five rounds; the padlock means it was pre-registered), with v2
and v1 as chips beside it. The verdict is the headline: "Memory ON was not better on 5 of 7 metrics". Under it, seven
metrics with paired bars (Memory OFF against Memory ON), and the race, round by round, for five repetitions (the numbers
pick one). Click the **v2** chip: its Rounds tile (dashed, not coloured) says in words how many repetitions finished, "0 of 5
finished" for Memory OFF and "3 of 5 finished" for Memory ON (the median, 3, is in its tooltip and in **Data**), and its
verdict reads "not better on 4 of 7". Click **Data**, then **Verify in browser**: every raw record of the selected
benchmark is hashed again and compared with its manifest ("All 15 records match the manifest").

> Say: "These are three real benchmarks, shown exactly as measured. The second and the third were pre-registered before
> they ran, so we could not tune them, and neither supported its hypothesis: in these samples memory did not make the agents
> find more failure modes. We publish that. What memory demonstrably does is carry a verified lesson into a new domain,
> which the Vault shows. `docs/BENCHMARK_V3.md` has the reading."

### 2:50 Close (10 s)

Press `P`: presenter mode hides the chrome and gives the story the whole screen. `Esc` leaves it, `1` to `5` switch places.

## If there is more time

- **Your own case** (Home, live site; in the offline replay the gate is shown closed, with its reason): choose the fourth
  gate, **Your own case**, and write two or three sentences about a system of your own ("A hospital bed reservation system
  where two nurses can assign the last free bed at the same moment..."). With **Scripted** nothing is spent: a labelled
  keyword table reads it; with **Real model** the line under the button says the case is sent to Google Gemini. Press
  **Analyze my case**. A few optional questions appear (every answer can be skipped, and nothing is searched on the web); then
  the **case card**, before anything runs: what will be PROVED (the closest world, the failure classes and the catalog tests that
  will run), the fit, what cannot be tested here (HYPOTHETICAL, in the analyst's words) and what it costs. Under the tests are
  **Assumptions you can change**: type a number a test uses (for instance 12 actors at once) inside the range shown, or leave a
  box empty for the simulator's default; a number the analyst proposed from your text starts in its box and says so. **Start
  the run**,
  watch it in the Arena like any other, then open **Case report** beside **What changed**: the Verifier's numbers before and after
  each fix (PROVED, with "Run at 12 at once" beside the test that used the number), the one sentence that says what that shows about the closest simulator and not about your system
  (MAPPED, and that the numbers you stated are assumptions, not measurements), the model's suppositions with every figure removed (HYPOTHETICAL), what was not tested, and **Download Markdown**.
  Say that the report cannot show how the visitor's system behaves, only how failure classes behave in a world that resembles
  it, and that a weak fit is said as such on the card ("Run the closest simulator anyway").
- **Memory Both, with a real model** (Home): choose **Real model** and **Memory: Both**. The launch bar says what it costs
  (about 10 to 20 Gemini requests) and the page starts the same decision twice, once with Memory OFF and once with Memory ON.
  The Arena shows the two as chapters, and **What changed** opens one sentence per round, the Memory block (what was recalled,
  which lessons match the plan, what was stored) and a comparison computed from numbers only, always labelled "One pair of
  runs, not a benchmark". It can say that Memory ON did worse: the pair recorded on 2026-12-18 did, with 2 checks still
  failing against 0 (`results/real-test/phase6/memory-both/`), and the page said so plainly. Say that it is one pair and
  that the Lab holds the benchmarks.
- **Recording and Recorded real model** (Home): a recorded run of the real model, labelled **Recorded** and **Real model**, with real
  Hindsight memory. It works offline, spends no quota, and is shown as it happened: in the e-commerce chapter the model never
  got one check to pass (the Battle Room says "1 unresolved"), and in ticket booking it recalled the lessons and passed both
  checks. It is one run, not a benchmark, so use it to show that the real path works, not to claim a result.
- **Story** (Home): runs both chapters through the real API with Memory on. The agents are scripted unless **Real model** is
  chosen, but the Hindsight calls are real and go to the persistent bank, so it needs the Hindsight key and is slower than
  the scripted path: every Hindsight call is a network round trip (several seconds each in the recording).
- **Run with Real model** (Home, walked in a real browser with Gemini): leave **Real model** selected, which is the default
  when a key is configured. With both keys configured, **Customize** has a small Gemini | Groq choice; Gemini is the
  default. Click **Launch**: the Arena and the Battle Room carry a **Real model** badge and "Swarm off". A run takes about a
  minute (20 to 74 s in the ten saved runs of [docs/REAL_TEST.md](REAL_TEST.md)) and spends 5 to 10 Gemini requests of the
  app's own cap; the lamps' quota line counts what is left of its 400 requests per rolling 24 hours. Say so when it happens:
  Google sometimes answers "high demand" (a 503), and the app retries and falls back to a second model, so the run goes on.
  A real run can also end with a failure it never fixed; the Battle Room then says "1 unresolved" and "Not a guarantee", and
  that is the honest result, not a bug. For Groq, a short wait is shown as "Waiting N s for the Groq free tier", and if the
  daily quota is used up the run stops with "Paused for the Groq free tier", the time the next request should be possible, and
  a **Resume** button; Gemini says "Waiting N s for the Gemini request limit" and "Paused at the Gemini request limit", with
  the same Resume. Both pauses are tested against stand-ins for the endpoints and a mocked backend; neither has been seen
  against a real quota, so treat this as an extra, not as the demo.

## What not to claim

- Not that memory made the agents better: none of the three measured benchmarks shows that. Claim the verified transfer.
- Not that the scripted agents are a model, or that a completed run is a production safety guarantee ("Not a guarantee" is
  on the Battle Room for a reason).
- Not that the Case report says how the visitor's own system behaves: it is MAPPED onto the closest simulator, it says so in
  one sentence, and a weak fit means the match is loose.
- Not that a real-model run proves anything: it is one run of a small model on synthetic worlds, and some end with failures
  unresolved. Say what it shows (the real path works end to end), not a result.
- Not a number for a metric the Lab says was not measured: it says so in words, so say it the same way.

## If something goes wrong

| What you see | What it means | What to do |
|---|---|---|
| The lamps say "Backend offline" | the API is not running | **Recording** works without it, or use the public page; the lamps' **Try again** asks again |
| The memory or model lamp is dim | a key is missing | the main path still works; skip the extras |
| The Lab says it has no validated evidence | no benchmark passed validation on this server | say so; it says no benchmark yet, with no numbers |
