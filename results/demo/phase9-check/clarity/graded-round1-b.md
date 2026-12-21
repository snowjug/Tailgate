Grading of simulated newcomer reviews of version B, the Plain interface of Phase 9 as first captured (an AI played each newcomer; this is not user research and not evidence that real people understood the site).

Source facts: `materials/ground-truth-after.json`. Reviews: `raw/round1/margaret-b.md`, `sam-b.md`, `okafor-b.md`, `min-b.md`.

## Task 1. Eight facts per review

Rating rule: right = stated and not contradicted; partly = vague or one part only; missing = the review says the page did not say it, or does not mention it; wrong = contradicts the ground truth. F1 is "partly" when the review gives the sale and the crowd paying at once but not what was being decided, and "missing" when the review itself answers "the page did not say what the decision was" (Margaret). F7 needs both "no earlier lessons at the start" and "3 saved". F8 needs both "a recording" and "played by a fixed script".

| Character | F1 decision | F2 loop | F3 first break | F4 plan changed | F5 checked again | F6 ending | F7 Memory | F8 recording by script |
|---|---|---|---|---|---|---|---|---|
| Margaret | missing | right | right | right | right | right | right | right |
| Sam | partly | right | right | right | right | right | right | right |
| Okafor | partly | right | right | right | right | right | right | right |
| Min | partly | right | right | right | right | right | partly | partly |

Totals: **right 26 of 32**; **right or partly 31 of 32** (5 partly, 1 missing, 0 wrong).

Evidence for the cells that are not "right":
- F1 Margaret: "the page did not say what the decision was. It only said 'A shop starts a big sale and a huge crowd tries to pay at the same moment'".
- F1 Sam: "A pretend shop has a big sale ... What Plan 1 contained: the page did not say."
- F1 Okafor: "Decided: a shop's big sale where a huge crowd pays at once. What the 'plan' was, the page did not say".
- F1 Min: "Decided: a shop starts a big sale and a huge crowd pays at the same moment. The page did not say what the shop's real plan or decision was".
- F7 Min: only "Memory saved 3 lessons"; nothing about no earlier lessons at the start.
- F8 Min: "a saved run played back", but "whether that is how the saved example was made, the page did not say".

## Task 2. Four checks per review

| Character | (a) said what the site is for | (b) found the example unaided | (c) said what is happening in the middle of the example, and why (screen 2) | (d) could name what to do after the result (screen 3) |
|---|---|---|---|---|
| Margaret | right: "One part makes a plan, another part tries to break it, and a 'referee' program checks whether the plan held." | yes: "Card closed: press 'Watch an example', the only button that says it is 'Free and recorded.'" (with the tour card open her first step is the card's "Next") | right: "9,000 of 10,000 pretend payments failed when the allowed number was 100. I understand that as a very bad result." | yes: "Press 'See every round' ... I want to see what was changed each time and why." |
| Sam | right: "one side makes a plan, another side tries to break it, and a referee program checks whether it held" | yes: "Tap 'Skip the tour', then 'Watch an example'" | right: "a pretend shop got swamped and the plan failed (red = bad)" | yes: "Tap 'Read the whole result' ... I want to know what the 3 situations were." |
| Okafor | right: "writes a plan to protect it, tries to break that plan ..., and a referee program reports whether the plan held" | yes: "'Watch an example' ('Free and recorded. About a minute and a half.')" | right: "a plan was tested against a limit and failed" | yes: "'See every round', to get the evidence behind 'All 3 now hold'." |
| Min | right: "One part makes a plan, another part tries to break it, and a 'referee' program shows what really broke" | yes: "Close the guide ('Skip the tour'), then press 'Watch an example'" | partly: "So the first plan failed", but "timed out", "No more than 1% should have (have what?)" and "can a plan break?" are not understood | yes: "'See every round', to learn which protection was added after which problem" |

Counts: (a) 4 right of 4; (b) 4 yes of 4; (c) 3 right, 1 partly of 4; (d) 4 yes of 4.

## Task 3. Distinct confusions, merged across the four characters

Merge rule: one row per distinct word, phrase or element; variants of the same phrase share a row; the screen numbers are in brackets (1 home, 2 example in progress, 3 result, 4 Results tab, 5 Memory tab, 6 Does it work? tab, 7 own case). Categories: unknown word / layout or cut off / contradiction / missing information / trust / other. "Capture artefact" marks what comes from the screens being separate captures. Rows 1-48 are not unknown words; rows 49-149 are the unknown words or phrases.

| # | Words or element (screen) | Raised by | Category |
|---|---|---|---|
| 1 | Headline or page title not visible: headline under the top bar and "tailgate." logo over "HOW IT WORKS" (1), no "Results" title (4), "Does it work?" title off-screen (6) | Margaret, Sam, Okafor, Min | layout or cut off |
| 2 | Guide card "1 of 5 Pick a situation" covers "Start", "Watch an example" and cards (1) | Margaret, Sam | layout or cut off |
| 3 | Bottom bar covers text, buttons, the map or "Memory off" (1, 3, 4, 5, 6, 7) | Margaret, Sam, Okafor, Min | layout or cut off |
| 4 | Scene cramped: Planner and Attacker cut to "er" and "At", "Plan 1" tag over the caption, hexagons half hidden, text box hides half the picture (2) | Margaret, Sam, Okafor, Min | layout or cut off |
| 5 | Story text under the buttons starts mid-sentence ("more than 1% should have...") (2) | Margaret, Okafor, Min | layout or cut off |
| 6 | Unlabelled hexagons, circles, counters (tick, cross, book, "5") and icon-only buttons (2, 3) | Margaret, Sam, Okafor, Min | layout or cut off |
| 7 | Opened result card slides over the top bar ("Recorded" half hidden) and has to be scrolled inside (3) | Margaret, Sam, Min | layout or cut off |
| 8 | Map labels cut with "..." ("A payment arrives after the item...") (5) | Margaret, Sam, Okafor, Min | layout or cut off |
| 9 | Text box, "Read my case", "Continue", "Skip the questions", "Check my case" below the window (7) | Margaret, Sam, Okafor, Min | layout or cut off |
| 10 | Questions panel on the right with empty space on the left (7) | Min | layout or cut off |
| 11 | Results page is long and repeats screen 3; cannot tell what is new or how much is below (4) | Margaret, Sam, Min | other |
| 12 | Hover-only names differ from the labels: "Battle Room", "Memory Vault", "Intelligence Lab", "Decision Studio", "Simulation Arena" vs Results, Memory, Does it work?, Start (1, 4, 5, 6) | Margaret, Sam, Okafor, Min | other |
| 13 | "Start" and "Watch an example" look alike; unclear whether Start is real or costs money (1) | Margaret, Sam, Okafor, Min | other |
| 14 | "An AI makes a plan. Another AI tries to break it." vs "A fixed script plays the Planner and the Attacker, so no AI is used" (1) | Sam, Okafor, Min | contradiction |
| 15 | "LIVE running on a real server now" beside "nothing real is touched" and "Recorded" (1, 2, 4) | Margaret, Sam, Okafor, Min | contradiction |
| 16 | Status lines disagree: "Memory is off here / not set up on this server / No AI is set up here" (1, 6) vs "Live ... real notebook", "A real AI can play", "Memory: ready", "384 of 400 AI requests", four dots lit (5) | Margaret, Sam, Okafor, Min | contradiction; capture artefact |
| 17 | "3 new lessons were saved" (3) vs "Memory is off here / not set up on this server" (1): saved where? | Margaret, Sam | contradiction; capture artefact |
| 18 | "No run yet" on the Memory screen after an example was watched (5) | Margaret, Sam, Okafor, Min | contradiction; capture artefact |
| 19 | "Memory found no earlier lessons" (2, 4) vs 18 lessons in the notebook (5) | Margaret, Okafor | contradiction |
| 20 | "A partial match" vs "2 of the 2 kinds of problem we found have a test here" (7) | Margaret, Sam, Okafor, Min | contradiction |
| 21 | "Things the AI could not know / the AI says cannot be tested" vs "No AI was used" (7) | Margaret, Sam, Okafor, Min | contradiction |
| 22 | Hover "The Referee ran it on a practice world" vs "Nothing has run yet" (7) | Okafor | contradiction |
| 23 | "The first plan is your decision, just as you wrote it" when nothing was written (2) | Margaret, Okafor, Min | contradiction |
| 24 | What the plan or decision is is never shown ("Plan 1", "a plan for what?") (1, 2, 3) | Margaret, Sam, Okafor, Min | missing information |
| 25 | "1 more thing went wrong too": never says what (2) | Margaret, Sam, Okafor, Min | missing information |
| 26 | "3 new lessons saved" against 8 protections: how they relate (3) | Margaret, Sam | missing information |
| 27 | "The run does not show which one did the work": cannot see what fixed what (3) | Sam, Okafor, Min | missing information |
| 28 | "Every situation on the list was tried": which list, who wrote it (3) | Sam, Okafor, Min | missing information |
| 29 | 18 Lessons / 28 Patterns / 216 Times lessons were used: unexplained unless "What do these numbers mean?" is opened (5) | Margaret, Sam, Okafor, Min | missing information |
| 30 | Questions "do not change which situations are tried": why ask (7) | Margaret, Sam, Okafor, Min | missing information |
| 31 | Hospital beds and nurses became booking tickets, "customer", "seat"; questions about items and claims; harm choices have no patient harm (7) | Margaret, Sam, Okafor, Min | other |
| 32 | Scoring feels backwards or built in: "More is better" for "Attacks that broke it" and "Weak spots found"; "Memory did better" on "Situations tried" (repeats raise it) and "Lessons carried over" (Memory off always 0) (6) | Margaret, Sam, Okafor, Min | other |
| 33 | "Does it work?" answers only for Memory, not for the whole site (6) | Margaret, Sam | other |
| 34 | Results page does not say it is a saved replay (hover hint only) (4) | Sam | missing information |
| 35 | No visible name, maker, owner, date, run number or raw record behind the numbers; "Every number was measured" cannot be checked (1-4) | Margaret, Sam, Okafor, Min | trust |
| 36 | "Win in reality" promises more than the small print "not a guarantee about your real system" (1, 3) | Margaret, Sam, Okafor | trust |
| 37 | Example is a recording that ends too neatly ("Everything we tried is handled", 3 of 3) (2, 3) | Margaret, Sam, Okafor, Min | trust |
| 38 | "Used in 12 later runs" on every lesson; 216 = 18 x 12 looks calculated (5) | Okafor, Min | trust |
| 39 | "Run it live": live = real, costs? (3, 4) | Margaret, Sam, Okafor, Min | trust |
| 40 | "Download the summary": what file, what is in it (3, 4) | Margaret, Sam, Okafor, Min | trust |
| 41 | "Try your own case" / "Your own situation" / "Real AI": typing real details, is it sent (1, 3, 7) | Margaret, Sam, Okafor, Min | trust |
| 42 | "Your text stays on this server": whose server, how long (7) | Margaret, Sam, Okafor, Min | trust |
| 43 | "Check my case": spends a limit, inspects my real system (7) | Margaret, Sam, Okafor, Min | trust |
| 44 | "Read aloud": sound in public, does it send anything (2) | Margaret, Sam, Okafor, Min | trust |
| 45 | "Skip to the end" and the icon-only » button: lose the story, cannot tell skip from next (2) | Margaret, Sam, Okafor, Min | other |
| 46 | "Refresh" and "Mine": could change or delete something, could create a notebook in my name (5) | Margaret, Sam, Okafor, Min | trust |
| 47 | "Moving money" card sounds like real money (1) | Min | trust |
| 48 | What the site is and who it is for is not clear at first look (1) | Margaret, Sam, Min | missing information |
| 49 | "tailgate." (the name) (1) | Margaret, Min | unknown word |
| 50 | "simulation" / "Fail in simulation. Win in reality." (1) | Margaret, Okafor, Min | unknown word |
| 51 | "AI" (1) | Margaret, Okafor | unknown word |
| 52 | "Planner" (1) | Margaret, Sam, Okafor | unknown word |
| 53 | "Attacker" (1) | Margaret, Sam, Okafor | unknown word |
| 54 | "Referee" / "referee program" (1, 2) | Margaret, Sam, Okafor, Min | unknown word |
| 55 | "practice world" (1, 7) | Margaret, Sam, Okafor | unknown word |
| 56 | "Memory" as a name / "Memory is off here" (1) | Margaret, Sam, Okafor, Min | unknown word |
| 57 | "lessons" (1, 3) | Margaret, Sam, Okafor | unknown word |
| 58 | "notebook" / "Memory looks in its notebook" (2, 5) | Margaret, Sam, Min | unknown word |
| 59 | "server" (1, 7) | Margaret, Sam, Min | unknown word |
| 60 | "Learn from earlier runs" (1) | Margaret, Sam, Okafor, Min | unknown word |
| 61 | "Compare with and without" (1, 7) | Margaret, Sam, Okafor, Min | unknown word |
| 62 | "Options: How it runs, and who plays" (1) | Margaret, Sam, Okafor, Min | unknown word |
| 63 | "fixed script" / "A fixed script plays" (1, 7) | Margaret, Sam, Okafor, Min | unknown word |
| 64 | "Plain / Technical" (1) | Margaret, Okafor, Min | unknown word |
| 65 | "K" / "⌘ K" button (1) | Margaret, Okafor, Min | unknown word |
| 66 | Four dots top right ("Allowance not reported") (1) | Margaret, Sam, Okafor | unknown word |
| 67 | Round "?" button (hover "Take a tour") (1) | Margaret | unknown word |
| 68 | "one till" (1) | Sam, Min | unknown word |
| 69 | "the plan held" / "now hold" / "holds" ("Match payments to holds", "Check the hold first") (1, 3, 4) | Margaret, Sam, Okafor, Min | unknown word |
| 70 | "talked into a verdict" (1) | Min | unknown word |
| 71 | "the nastiest situations" (1) | Min | unknown word |
| 72 | "starts smarter" (1) | Min | unknown word |
| 73 | "timed out" (2) | Margaret, Sam, Min | unknown word |
| 74 | "computer model" (2) | Margaret, Sam, Okafor, Min | unknown word |
| 75 | "Round 1 of at most 3" (2) | Margaret, Sam, Min | unknown word |
| 76 | "The Crowd" ("imagining how people would feel", "What the Crowd might say") (2, 4) | Margaret, Sam, Okafor, Min | unknown word |
| 77 | "Who's who" (2) | Margaret, Sam, Okafor, Min | unknown word |
| 78 | "What changed" (2) | Margaret, Okafor | unknown word |
| 79 | "Why?" (2) | Margaret, Sam | unknown word |
| 80 | "Go to this step" (2) | Margaret, Min | unknown word |
| 81 | "Recorded" (2, 4) | Margaret, Sam, Okafor, Min | unknown word |
| 82 | Presentation icon / "Presentation mode (P)" (2, 3) | Margaret, Sam, Okafor, Min | unknown word |
| 83 | "The story so far (5)" / "Memory 0" (2) | Sam | unknown word |
| 84 | "nothing was made up" / "worked out" (2) | Min | unknown word |
| 85 | "handled" (3) | Sam, Min | unknown word |
| 86 | "protections" (3, 4) | Sam | unknown word |
| 87 | "How is this decided?" (3) | Margaret, Sam, Okafor, Min | unknown word |
| 88 | "More workers for the rush" ("workers", "rush") (3) | Margaret, Sam, Okafor, Min | unknown word |
| 89 | "Take an item in one step" (3) | Margaret, Sam, Min | unknown word |
| 90 | "A unique ID on every request" ("ID", "request") (3) | Margaret, Sam, Okafor, Min | unknown word |
| 91 | "Ignore repeated messages" ("messages") (3) | Margaret, Sam, Okafor, Min | unknown word |
| 92 | "Only allow changes that make sense" (3) | Margaret | unknown word |
| 93 | "rolled back" (3) | Margaret, Okafor, Min | unknown word |
| 94 | "cannot be cut in half" (3) | Okafor, Min | unknown word |
| 95 | "from scratch" (3) | Min | unknown word |
| 96 | "What each one does" (3) | Okafor | unknown word |
| 97 | "Technical details" (3-7) | Margaret, Sam, Okafor, Min | unknown word |
| 98 | "Broke, then held after the change" (4) | Sam, Min | unknown word |
| 99 | "Payments that timed out: 0%", "Orders made from that payment", "Shoppers who own the same item: 1" (4) | Sam, Min | unknown word |
| 100 | "Saved with a fix that was checked" / "Saved: Too much at once" (4) | Margaret, Okafor, Min | unknown word |
| 101 | "Memory found no earlier lessons: its notebook had nothing for this situation" (2, 4) | Margaret, Sam, Okafor, Min | unknown word |
| 102 | "Mine" / "Curated" (5) | Margaret, Sam, Okafor, Min | unknown word |
| 103 | "Patterns an AI noticed" (5) | Margaret, Sam, Okafor, Min | unknown word |
| 104 | "Times lessons were used" (5) | Margaret, Sam, Min | unknown word |
| 105 | "Memory's rule" (padlock) (5) | Margaret, Sam, Okafor, Min | unknown word |
| 106 | Group names "Late arrivals", "Repeat messages", "Half done", "Double booking" (4, 5) | Margaret, Sam, Min | unknown word |
| 107 | "kind(s) of problem" (5, 7) | Margaret, Sam, Okafor | unknown word |
| 108 | "Live: Read from the real notebook just now" (5) | Margaret, Min | unknown word |
| 109 | Map, list, info and refresh icons; "Press a dot" (5) | Margaret, Sam, Okafor | unknown word |
| 110 | "measures" (6) | Margaret, Sam, Okafor, Min | unknown word |
| 111 | "Weak spots found" (6) | Margaret, Sam, Okafor, Min | unknown word |
| 112 | "Attacks that broke it" (6) | Margaret, Sam, Min | unknown word |
| 113 | "Same failure again" (6) | Margaret, Sam, Okafor, Min | unknown word |
| 114 | "Rounds needed" (6) | Margaret, Sam, Min | unknown word |
| 115 | "Lessons carried over" (6) | Margaret, Sam, Okafor, Min | unknown word |
| 116 | "Memory off" / "Memory on" (6) | Sam, Okafor, Min | unknown word |
| 117 | "Real AI" / "Planned in advance" (6, 7) | Margaret, Sam, Okafor, Min | unknown word |
| 118 | "tries" ("5 tries") (6) | Margaret, Sam, Okafor, Min | unknown word |
| 119 | "lane" / "Both lanes" (6) | Sam, Okafor, Min | unknown word |
| 120 | "round of tests" ("First / Second / Third round of tests", "Finished") (6) | Margaret, Sam, Okafor, Min | unknown word |
| 121 | "Data" button (6) | Margaret, Sam, Okafor, Min | unknown word |
| 122 | "could not be compared" (6) | Sam | unknown word |
| 123 | "matched a lesson" (6) | Margaret | unknown word |
| 124 | "Situations picked again" (6) | Margaret | unknown word |
| 125 | "At a glance" (6) | Min | unknown word |
| 126 | "your system" / "system" / "case" (7) | Sam, Min | unknown word |
| 127 | "characters" ("0 of 4,000 characters") (7) | Min | unknown word |
| 128 | "keywords" / "keyword list" (7) | Sam, Okafor, Min | unknown word |
| 129 | "Memory keeps only lessons the Referee proved, never your text" (7) | Sam, Min | unknown word |
| 130 | "We read it once" (7) | Min | unknown word |
| 131 | "claim the same item" (7) | Sam, Min | unknown word |
| 132 | "Downtime" (7) | Sam, Min | unknown word |
| 133 | "A handful" (7) | Min | unknown word |
| 134 | "shown in the report" (7) | Min | unknown word |
| 135 | "Nothing is looked up on the web" (7) | Min | unknown word |
| 136 | "collide" (7) | Min | unknown word |
| 137 | "providers" (7) | Margaret, Min | unknown word |
| 138 | "dependencies" (7) | Margaret, Min | unknown word |
| 139 | "configuration" (7) | Margaret, Min | unknown word |
| 140 | "hardware" (7) | Min | unknown word |
| 141 | "stress" (7) | Min | unknown word |
| 142 | "simulator" (7) | Margaret | unknown word |
| 143 | "traffic, data volumes and limits" (7) | Margaret | unknown word |
| 144 | "How many act at once" (7) | Margaret, Sam, Okafor, Min | unknown word |
| 145 | "Allowed: 2 to 100, whole numbers only" (7) | Sam | unknown word |
| 146 | "Comparing runs your case twice" (7) | Sam, Min | unknown word |
| 147 | "Starts blank" (7) | Margaret, Sam | unknown word |
| 148 | "Why this match?" (7) | Okafor | unknown word |
| 149 | "Change my text" / "Pick a ready-made situation instead" (7) | Okafor, Min | unknown word |

**Totals for Task 3:** 149 distinct confusions (rows 1-149): 101 distinct unknown words or phrases (rows 49-149) and 48 other confusions (rows 1-48). Of the 149, 3 are capture artefacts (rows 16, 17, 18).

## Reading

Of the 32 fact checks, 26 were right, 5 partly, 1 missing and 0 wrong (31 of 32 right or partly), and F1 (what was being decided) had no "right" among the four reviews. In Task 2, all four reviews described the loop correctly, named "Watch an example" as their next step on screen 1 and named a sensible step after the result, and 3 of 4 read the middle of the example correctly. The merged list holds 149 distinct confusions, 101 of them unknown words or phrases and 3 of them capture artefacts.

