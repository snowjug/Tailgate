# Real-model runs through the finished interface (Phase 9)

Label: **real model, three single runs, not a benchmark.** All three were driven in a real browser (Playwright, Chromium
1280 x 720, no cookies and nothing in local storage, so the default Plain view) through the public site,
`https://tailgate-live.centralindia.cloudapp.azure.com`: the first two on commit `345e612800e4` (Deploy 1), the third on
`efd0c5f76c1d` (Deploy 2, which carries the fixes that the first two led to). The driver, `frontend/scripts/live-plain.mjs`, presses
what a newcomer presses and writes down what the page shows. The agents were real (Gemini, `gemini-3.5-flash-lite`; the unit tries
another Flash-Lite model when one answers 503), Memory was on (the visitor's own notebook, with the shared one read-only), and the
Referee is the same deterministic program as always. No key and no access code is in any file here.

## What was run

| | `flash-sale/` | `bakery-case/` | `bakery-case-after-deploy2/` |
| --- | --- | --- | --- |
| What a newcomer did | chose "A flash sale", left Learn from earlier runs on, pressed Start with a real AI | wrote their own situation (`case.txt`, 199 characters), pressed Read my case, skipped the questions, pressed Check my case | the same case, the same steps, after Deploy 2 |
| Run | `efeb6fb144a24a6885ccc1e9282f9171` | `3e42ebc1eb194bfea554e8b15f99a554` | `3701fff073f844d599a23bbefa928659` |
| Result card | "The plan still breaks in 1 of the 3 situations we tried." | "Nothing we tried breaks the plan now." | "Nothing we tried breaks the plan now." |
| Rounds | 3 (the most allowed) | 2 (it stopped early: the one situation held) | 2 (the same) |
| Time on the server | 42.9 s | 43.0 s | 30.2 s |
| Time the page took to tell it, at reading pace | 142 s | 112 s | 105 s |
| Memory | 18 earlier lessons found, 3 new ones saved | 18 found, 1 saved | 18 found, 1 saved |
| Requests to Gemini (`ledger.jsonl`) | 8, of which 2 answered 503 (busy) | 11, of which 4 answered 503; one answer came from a fallback model | 5, all answered 200 |

The three runs together made **24 requests of the 40 this phase allowed**, 18 answered 200 and 6 answered 503 (`ledger.jsonl` is the
unit's own ledger, `/var/lib/tailgate/state/gemini-quota.jsonl`: the time, the model, the HTTP outcome and the seconds of each request,
from the start of the first run to the end of the third). The unit retried each 503 and all three runs finished with no error.

**A slip, and what it cost.** The third run was meant to be a free record of the site after Deploy 2, made with a fixed script. The
driver took `--agents scripted` for a world but ignored it for a case, and the Home offers no choice of who plays once "Your own
situation" is chosen (the choice has to be made while a world is chosen, and stays), so a real model read the case and played the
run: 5 requests that were not planned, inside the allowance. The record was moved here from `results/demo/phase9-check/` and is
labelled what it is, a real run. The driver now sets who plays before it picks the case and stops, before any run, if a script was
asked for and a model read the case; with that, the free drive was redone (`results/demo/phase9-check/live-after-deploy2/case/`:
the reading and the run both `scripted`, 0 requests, the ledger unchanged).

## What they show

- **The finished interface works end to end with a real model.** In all three runs the page showed the first screen, a story told as it
  happened (25, 16 and 16 lines, `seen.json`), the result card, the Results page, the Memory page and, for the case, the card, the report
  and the page's own words for what the Case Analyst read (`analysis.json`: `source: model`, one request). The console held no
  message, no Content-Security-Policy violation was reported and no request failed (`seen.json`).
- **A real model did not finish the job in the flash sale, and the page says so.** The Planner added seven protections over three
  rounds, and "A payment arrives after the item was given away" still broke the plan at the end ("The late payment still shows as
  paid. It should show as refunded."). In round 3 the Attacker picked the two situations that were still breaking, so the run
  tested the same two again. The card, the Results page and the story all say "still breaks"; none of them says "fixed".
- **The case was a partial match, and the card said that before the run.** The Case Analyst named two kinds of problem, and the
  nearest world (a flash sale) has a test for one of them, "The same payment is counted more than once". That is the one that was
  tried; the other is listed under "What we cannot check".

## What the runs showed about the interface

Four things that the scripted examples and the simulated reviews had not shown, found by reading the first two records and fixed in
Deploy 2, each with a test that fails without the fix. The third run is the same case on the fixed site, and tells its story with the
new words (`bakery-case-after-deploy2/seen.json`: "Your own situation is being tried on the nearest practice world, A flash sale.",
"Same situation again, with the new plan. It still breaks the plan.", "The only situation on the list has now been tried, and it does
not break the plan."):

1. **The story panel cut off its last row of controls.** At 1280 x 720 the panel beside the picture is about 500 px tall; a long line
   (the Referee's line for a test with three more things wrong runs to 350 to 400 characters, in every world's example as well) left
   no room for "Who's who" and "Read aloud", which were half hidden (`flash-sale/5-story-2.jpg`). Long lines are now set at 16 px,
   the panel scrolls if one is still too long, and `e2e/plain.spec.ts` steps through every line of all five examples and fails when a
   control is cut off.
2. **For a case of your own, the story began with the world's situation as if it were the visitor's** ("Here is the situation: A shop
   starts a big sale..."). It now says "Your own situation is being tried on the nearest practice world, A flash sale."
3. **"All 1 situations on the list have now been tried"** now says "The only situation on the list has now been tried, and it does
   not break the plan" (and says "Both" for two).
4. **"0 of 2 no longer break the plan"**, a double negative that a real model's first revision often earns, now says "Both still
   break the plan" (or "It still breaks", or "All 3 still break").

## What this does not show

- Three runs of one model, two of them of the same case. They say nothing about how often a real model fixes a plan, and they are not
  a benchmark.
- No comparison with Memory off: "Run it again with Memory off, to compare" was not pressed, to save requests.
- Nothing about whether people understand the pages. The simulated reviews (`results/demo/phase9-check/clarity/`) are an AI playing a
  newcomer and are not that either; `docs/CLARITY_TEST.md` is the protocol that is.
- The time the page takes to tell a run (105 to 142 s here) is the reading pace of the Plain view, not the time the run took
  (30 to 43 s). "Skip to the end" is on the page for a visitor who does not want to wait.

## Files

Each folder holds what the driver wrote: the screens as JPEG files (`1-first-visit` to `10-memory-mine`, and `5-story-*` while the
story ran) with the visible text of the main ones, `seen.json` (the options and sentences on the first screen, every line of the story
with the second it appeared, the result card's text, the status of every `/api` response, the console, the page errors, the
Content-Security-Policy violations and what each step took), `run.json` (the run as the server stored it), `bank-own.json` (the visitor's
own notebook as the API returned it) and, for the case, `case.txt` and `analysis.json` (the reading, as the API returned it).
