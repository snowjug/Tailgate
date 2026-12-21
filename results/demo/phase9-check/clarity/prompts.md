# The briefs the simulated newcomer reviews were run with

These are **simulated reviews**: an AI playing a newcomer reads the screens a visitor sees and answers
questions in character. They find places where a newcomer is likely to stumble. They are not user
research and not evidence that real people understood the site. Each reviewer was a fresh agent with no
other context, shown only the screenshots and the visible text of the pages (nothing from the repository,
the docs or the ground truth), and wrote its answers with the `create` tool into `raw/`.

The folders were given to the reviewers under neutral names: `a` was the interface as it stood before
Phase 9 (commit `0bbb8db`, served from an archive of that commit), `b` was the Plain view of this
checkout. The captures come from `frontend/scripts/clarity-capture.mjs` (`STATE=before` / `STATE=after`).
The facts of each example, which only the grader saw, are `ground-truth-before.json` and
`ground-truth-after.json` in `materials/`, both read from the committed records the examples play
(`results/story/ticketing.json` and `results/story/ecommerce.json`).

## The brief every reviewer got (the parts in braces change)

> You are playing a character who reads a web page, for a usability experiment. This is a simulated
> review: you are an AI playing a newcomer and what you write will be labelled as such. Be a realistic,
> honest newcomer: neither generous nor harsh, and do not know what the character would not know. If you
> catch yourself explaining a term the character could not know, write "I would not know this" instead.
>
> THE CHARACTER: {persona}
>
> THE SITUATION: a friend sent you a link and wrote only: "Have a look at this and tell me what you
> think it is." You have never heard of it. You have read no documentation or code and must not: use only
> the `view` tool on the files listed below, and the `create` tool to write your answer. Do not run any
> command, do not search or list the file system, do not open any other file.
>
> WHAT YOU CAN SEE: the folder {folder} holds what the page shows on {viewing}. Each screen has a
> screenshot (.png) and the text of the whole page (.txt). The screenshot shows only what fits in the
> window; the text file holds everything on the page in reading order, including what you would reach by
> scrolling. After the line "--- names and tooltips on this screen ---" the file lists hover hints and
> labels a screen reader reads out; treat them as small hints that appear only if the visitor hovers.
> The screens, in the order a visitor meets them: {screens}
>
> FOR EACH SCREEN answer, as the character: what is this; what is happening and why; what would you do
> next (one thing, and why); which words or phrases you did not understand (every one the character would
> have to guess, "none" only if truly none); what you would be afraid to click, and why; anything that
> looks wrong, cut off, hidden or confusing.
>
> THEN: A. what is the whole site for, in your own words (3 to 5 sentences). B. Tell what happened in the
> example as the character would tell a friend (what was being decided, what was tried, what broke, what
> was done about it, how it ended), writing only what the pages told you: if they did not say, write "the
> page did not say" and do not guess. C. Would you trust what it tells you, and what makes you trust it
> more or less. D. A confusion list: one bullet per thing that confused or worried you, with the screen,
> the exact words or element and why, most blocking first; "none" only if you are strict with yourself
> and truly had none.
>
> Write the answer with `create` to {output}. First line: "Simulated review: an AI playing a newcomer (not
> user research, and not evidence that real people understood the site)." Then the character, the
> viewing size and the list of files you read. About 150 lines at most; quote only the words that matter.
> Reply with one line: the path you wrote.

## The four characters

- **Margaret, 60, shop owner.** Runs a small hardware shop and does her own books. Uses email, Facebook,
  online banking and a card reader every day on a laptop. Has never written code and has never used an AI
  chat tool on purpose; "the cloud" and "servers" are vague to her. Reads every word, slowly. Knows what
  stock, a refund, a till queue and a double charge are. Afraid of pressing something that costs money,
  sends something to someone, deletes something or cannot be undone. Does not know software words such as
  simulation, agent, test, race condition, model, API or latency, and would not guess them.
- **Sam, 16, on a phone.** Uses apps, games, social media and AI chat tools every day, so "AI" and "bot"
  are familiar, but has never built software and does not know backend words (database, server load,
  queue, race condition, timeout, retry, rollout). Skims, leaves a page when the first screen does not
  make sense within a few seconds, wants to know what to tap and what it gets them. Will press anything
  that looks like a demo; wary of anything that asks for an account, money or personal information.
- **Ms Okafor, 48, bank branch manager.** Was an operations officer. Understands payments, refunds,
  reconciliation, ledgers, audit trails, risk, controls, service levels and regulators, and expects
  evidence for any claim. Has never programmed and does not know software words (race condition,
  idempotent, orchestrator, agent, API, deployment pipeline, regression). Reads on a laptop, for
  accountability: who decided, how it was checked, whether it could be audited, what could go wrong if
  she relied on it. Afraid of anything that might touch real customer data or real money, or that makes
  claims it cannot back.
- **Min, 29, nurse, English is a second language.** Reads English at an upper-intermediate level and puts
  anything not understood at once through a browser translator or a translation app. Translators render
  idioms, jokes, phrasal verbs, abbreviations, brand-like words and very long sentences badly or
  literally. Knows everyday words, not slang. Has never written code. Think about what a translator would
  do to each phrase: list the phrases that would come out strange or wrong, and the words with two
  meanings (for example hold, run, pass, fail, plan, case, check) where the wrong meaning changes the
  sense.

## The screens, as listed for the reviewers

1. `01-home` the page you land on when you open the link (b also has `01-home-first-visit`, what appears
   the very first time, before you touch anything).
2. `02-example-in-progress` you started the recorded example the page offers; this is about 22 seconds in.
3. `03-result` the example has finished (b also has `03-result-whole`, the whole result after pressing
   the button that reads the whole result).
4. `04-battle-room` another place from the navigation bar.
5. `05-vault` another place from the navigation bar.
6. `06-lab` another place from the navigation bar.
7. `07-case-box` you chose the option for describing your own problem (what appears right after);
   `07-case-questions` you typed "A hospital bed reservation system where two nurses can assign the last
   free bed at the same moment, and a transfer can be cancelled while an admission is being confirmed."
   and pressed the button that reads it, and the page asked some questions; `07-case-card` you skipped the
   questions and the page shows its reading of the case.
