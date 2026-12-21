Grading of simulated newcomer reviews of version C, the Plain interface after the first round of fixes (an AI played each newcomer; this is not user research and not evidence that real people understood the site).

Reviews: `raw/round2/margaret-c.md`, `sam-c.md`, `okafor-c.md`, `min-c.md`. Facts come from `materials/ground-truth-after.json`. Each fact is rated from the character's part B and what screens 2 and 3 say they understood; other screens are named only where they explain a rating.

## Task 1: the eight facts of the example

Ground truth used: F1 the decision "Launch a festival flash sale on our existing payment and inventory infrastructure. Protect the customer experience when demand spikes."; F2 the loop (a plan, something tries to break it, a check decides whether it held); F3 "90.0% of 10,000 payments timed out (limit 1%)" and 9,000 retries; F4 protections added after each break (2, then 3 more, then 3 more: 8 at the end); F5 each changed plan checked again and held; F6 completed, 3 rounds, all 3 tests held at the end; F7 0 lessons found at the start, 3 saved; F8 scripted agents, a recording, nothing computed live.

| Review | F1 | F2 | F3 | F4 | F5 | F6 | F7 | F8 |
|---|---|---|---|---|---|---|---|---|
| Margaret | partly | right | right | right | right | right | partly | partly |
| Sam | partly | right | right | right | partly | right | partly | partly |
| Okafor | partly | right | right | right | right | right | partly | partly |
| Min | partly | right | right | right | right | right | partly | partly |

Totals: **right 19 of 32; right or partly 32 of 32** (no cell is missing or wrong). Right by fact, out of 4: F1 0, F2 4, F3 4, F4 4, F5 3, F6 4, F7 0, F8 0.

Evidence for every cell that is not "right":

- Margaret F1: B: "a crowd all pay at the same moment ('A flash sale'). What was being decided: the page did not say."
- Margaret F7: B: "3 lessons saved"; "Memory found no earlier lessons" is listed as not understood (screen 2) and is stated only on screen 5.
- Margaret F8: screen 2: "The recorded flash-sale example is playing by itself", but B: "whether an AI or a script did it (two pages seemed to disagree)".
- Sam F1: B: "whether a plan for a shop's big sale (a huge crowd paying at once) holds up" says what is tested, not what the shop was deciding.
- Sam F5: B gives only the end state, "after round 3 nothing they tried broke the plan (it was on version 4)" (also F6); no re-check after each change is stated.
- Sam F7: B: "3 lessons were saved in Memory"; screen 3 lists "Memory had no earlier lessons... 3 new lessons were saved" as not understood.
- Sam F8: B: "Not told: whether a real AI or a script played it in this recording".
- Okafor F1: B: "a shop's flash sale, where 'a huge crowd tries to pay at the same moment'. What decision was being made ... the page did not say."
- Okafor F7: B: "'3 new lessons were saved', yet the Memory page showed none"; nothing on lessons found at the start.
- Okafor F8: screen 2: "replaying the recorded flash-sale example", but B: "whether an AI or a fixed script played it (the pages disagree)".
- Min F1: B: "a shop with a big sale ('A flash sale') where many people pay at the same moment. What the plan was in words: the page did not say".
- Min F7: B: "3 lessons saved in Memory"; "found none" appears only on screen 5.
- Min F8: screen 2: "the recorded example plays", but B: "The page did not say: who or what (AI or a script) made each change".

## Task 2: purpose, finding the example, the middle of the example, next step

| Review | (a) what the site is for | (b) found the example unaided | (c) middle of the example (screen 2) | (d) what to do after the result (screen 3) |
|---|---|---|---|---|
| Margaret | right: "One computer 'player' writes a plan, another tries to break it, and a 'referee' program checks whether it really broke" | yes: chose "Watch an example", "because it says 'Free and recorded'" | right: "the Referee tried 'Too many people pay at once': '90.0% of 10,000 payments timed out... The plan broke'" | yes: "Read the whole result", "because the short box does not say what the plan was or what was changed" |
| Sam | right: "One AI makes a plan, another AI attacks it, and a 'referee' program checks with numbers whether the plan holds in a pretend version" | yes: "No thanks" to the tour, then "scroll for 'Watch an example'" | right: "the first test beat the plan. Why: to find the failure before real life" | yes: "Read the whole result": "the short card never says what was changed" |
| Okafor | right: "One program the page calls an AI drafts a plan, another picks awkward situations, and a checking program, the 'Referee', tries each one on a pretend model and says whether the plan broke" | yes: chose "Watch an example": "'Free and recorded', so nothing live happens" | right: "'The plan broke.'... I take it this is the first failure being shown" | yes: "How is this decided?": "I want to know who decided and how it was checked before I accept the headline" |
| Min | right: "one AI writes a plan, another AI invents hard cases that could break it, and a plain 'referee' program tries them in a pretend world" | yes: chose "Watch an example": "the only thing that lets me just look and asks nothing from me" | right: "'90.0% of 10,000 payments timed out. No more than 1% should have. The plan broke.'" | yes: "See every round": "the card says what, not how" |

Counts: (a) right 4 of 4; (b) yes 4 of 4; (c) right 4 of 4; (d) yes 4 of 4.

Notes:

- (c) Margaret and Min restate the page's sentence (test, figures, "The plan broke") without saying why the test is run; counted as right because the cause and the verdict are both stated. Sam and Okafor add the purpose.
- (d) "See every round" is named only in Min's review (taken as a page button because Min quotes it as one); "How is this decided?" is also listed on screen 3 by Margaret and Sam.
