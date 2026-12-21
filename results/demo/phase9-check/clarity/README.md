# Simulated newcomer reviews of the interface (Phase 9)

**These are simulated reviews: an AI playing a newcomer read the screens a visitor sees and answered
questions in character. They find places where a newcomer is likely to stumble. They are not user
research, and they are not evidence that real people understood the site.** The protocol that is
evidence is `docs/CLARITY_TEST.md` (five real people, an hour); it has not been run yet.

## What was done

Four characters (a 60-year-old shop owner, a 16-year-old on a phone, a bank manager who knows money
but not software, and a reader of English as a second language who uses a translator) each got only
what a visitor sees: a screenshot and the visible text of each of seven screens (Home, the example
a moment into it, its result, Results, Memory, Does it work?, and describing your own situation).
The briefs they were given, word for word, are in `prompts.md`. Each answered, per screen: what is
this, what is happening and why, what would you do next, which words did you not understand, and what
would you be afraid to click. A separate grader agent then compared each account of the example with
the facts of the run it played (`materials/ground-truth-before.json`, `ground-truth-after.json`,
both read from the committed records `results/story/ticketing.json` and `ecommerce.json`).

| Round | What the reviewers saw | Reviews | Grading |
| ----- | ---------------------- | ------- | ------- |
| 1, version A | the interface before Phase 9 (commit `0bbb8db`), served from an archive of that commit | `raw/round1/*-a.md` | `graded-round1-a.md` |
| 1, version B | the Plain view as first built | `raw/round1/*-b.md` | `graded-round1-b.md` |
| 2, version C | Plain after the first fixes, captured as one visitor's single visit | `raw/round2/*-c.md` | `graded-round2-c.md` |
| 3, version D | Plain after the second fixes, the same way | `raw/round3/*-d.md` | `graded-round3-d.md` |

The screens they were shown are in `materials/` (round 1), `materials-round2/` and `materials-round3/`
(text and screenshots; the screenshots are kept here as reduced JPEG files, the reviewers saw the
original PNG files). `frontend/scripts/clarity-capture.mjs` takes them.

## What the grading found

Counts are of four characters. The grader was a separate agent each time, so "right" is not strictly
comparable from one round to the next: a different grader was a little stricter about two facts
(what Memory held at the start, and who played the example), which is why "right" for the facts
went from 26 to 19 and 22 while "right or partly" stayed at 31 and 32 of 32.

| | A (before) | B (round 1) | C (round 2) | D (round 3) |
| - | ---------- | ----------- | ----------- | ----------- |
| said what the site is for, in the page's own terms (an AI makes a plan, something tries to break it, a check decides) | 4 of 4 | 4 of 4 | 4 of 4 | 4 of 4 |
| found the way to the example without help | 3 of 4 | 4 of 4 | 4 of 4 | 4 of 4 |
| said correctly what is happening in the middle of the example and why | 0 of 4 | 3 of 4 | 4 of 4 | 2 of 4 |
| could name what to do after the result | 4 of 4 | 4 of 4 | 4 of 4 | 4 of 4 |
| facts of the example right, of 32 (8 facts x 4 characters) | 22 | 26 | 19 | 22 |
| facts right or partly right, of 32 | 31 | 31 | 32 | 32 |
| distinct confusions listed (all kinds) | 118 | 149 | not counted | not counted |

Read these with care:

- **The middle of the example in round 3** (2 of 4) is lower because the screenshot of "about 22 seconds
  in" caught an earlier beat, after the story's first line grew by a sentence (who plays); the two
  characters who said "partly" described the first attack and not the failure that the other rounds'
  screenshot showed. The page did not get worse; the picture they were given was a different moment.
- **Distinct confusions** are not a quality score. Version B has far more text on screen than version A,
  so characters had more words to list; its 149 include 101 unknown words and phrases (version A: 73
  of 118). Rounds 2 and 3 were not counted: two grading attempts that asked for the merged lists ran out
  of room, and a short grading of the facts and the four checks was done instead. What can be said,
  from reading the last two rounds' lists, is that the items that stopped a character moved away from
  the first screen, the example and the verdict, and toward the evidence pages and the own-situation
  flow, as the next section lists.
- The first round's Memory screen was captured against the public site's real health and notebook while
  the other screens came from a private server without keys, so characters saw status lines that
  disagreed (three of the 149). Rounds 2 and 3 use the public site's health on every screen and one
  continuous visit, which removed that and the "No run yet" after watching an example.
- A model plays each character. It reads exactly what it is given, never scrolls by itself, never hovers,
  and knows what a model knows. A person will find other things, and some of these will turn out not to
  matter to anyone.

## What was changed because of them

From round 1 (what two or more characters raised): the first-visit tour covered the headline and, on
a phone, the Start button, so it became a line in the page that is only opened when asked for; the
header said "LIVE running on a real server now" beside "nothing real is touched", so in Plain it says
"ONLINE the app is ready"; "Start" and "Watch an example" looked the same, so Start says what it does;
"An AI makes a plan" met "no AI is used" on the same page, so a script now "plays instead of AIs"; the
narration said "your decision, just as you wrote it" for an example nobody wrote, "1 more thing went
wrong too" without saying what, and "the Crowd" without saying who, and now says all three; the story
list under the narrator showed half a sentence in a short window, so it opens on request there; the
Planner's and Attacker's names were cut at the edge of the close-up, so they go with it; a recording said
"Memory found no earlier lessons" next to a notebook with eighteen, so it says "when this was
recorded"; the case card called a match "partial" and said "2 of the 2 kinds of problem have a test",
so the meaning of each word now covers both, the headings no longer say "the AI" when a script read the
case, and the card says that the tests use the world's words, not the case's; the verdict said
"Everything we tried is handled" and "now hold", which a translator breaks, so it says what broke the
plan and what stopped; the protections named "workers", "holds" and "unique ID" now say capacity,
reservations and a unique number; "Curated" is "Shared" and "Patterns an AI noticed" is "Guesses an
AI made"; and the buttons on the card said "Run it live", "Download the summary" and "Try your own
case", now "Run it now", "Save the summary as a file" and "Try your own situation", under a visible
"What to do next".

From round 2: the Memory page after an example showed three zeros beside a Results page that said
lessons were saved, so it shows no totals there; the card says the date the example was recorded (from
the record); the header's "Recorded" no longer stays on the Home; the story's first line says who
plays; on a phone the product's name is in the header, the tour offer is one line, the situation's
analogy waits, and Watch an example is on the first screen.

From round 3, not shown to reviewers again: the Arena's header says "Fixed script" beside "Recorded"
for an example that a script played, because all four characters still asked whether AIs played it.

## What was accepted, and why

Each of these was raised by at least two characters in the last round and left as it is.

- **The bottom navigation covers the lower part of each first window.** It is a fixed bar over a page
  that scrolls, and the reviewers only ever saw the first window. Each place keeps 112 to 124 px of
  room at its end for the bar (`shell.css`, `stage.css`).
- **Hover names that differ from the labels** (Results is "Battle Room", Memory is "Memory Vault"). The
  brief keeps the product's own names as secondary text; they appear only as hints.
- **"Does it work?" answers about Memory only.** The label is the owner's wording. The page's own
  heading says "Does Memory help?" and its first sentence says what was tested.
- **"Win in reality" beside "not a guarantee".** The slogan is the owner's; the limits are said where
  the numbers are.
- **The Home says a real AI plays; the example was played by a script.** True and now said where the
  example begins and beside "Recorded", but the first screen still describes the product, not the
  example.
- **Words a translator breaks** (run, plan, check, case, round, break) are everyday words with no plainer
  equivalent in this context; the unclear ones were replaced.
- **No author or owner is named on the site.** Not changed in this phase: whom to name is the owner's
  call, and it is on the owner's list in `docs/PROGRESS.md`.
- **Questions that "do not change which situations are tried".** They are shown in the report as
  context, which the page says; whether to ask them is the owner's call.
- **A hospital case run in a booking world.** The closest practice world is all there is for a case
  outside the five; the card says so in words, and says that the tests use that world's words.
- **The number on the picture counts up while the caption already says 90.0%.** The count takes under a
  second; a still picture can catch it half way.
