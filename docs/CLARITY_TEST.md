# Testing the interface with real people

Tailgate was rebuilt in Phase 9 so that a stranger, who has never written code, can say what it is, what is
happening and what to do next, without being told. The reviews in `results/demo/phase9-check/clarity/` were
written by model-played personas reading the screens, so they are **simulated**: they find the places where
a newcomer is likely to stumble, and they are not evidence that real newcomers did not. This page is the
protocol for the test that is evidence. It takes about an hour and five people.

## What the simulated reviews have already done

Three rounds were run before this test (`results/demo/phase9-check/clarity/README.md` has the briefs, the
raw reviews, the graders' notes, what changed because of them and what was left alone, with reasons). They
shaped the page that real people will now see, which is why this test should be run on that page and not on
an older one. Their counts are comparisons between rounds of one kind of review, graded by different model
instances; they are never a number of people who understood the page.

## Who to ask

Five adults who do not write code and have not seen Tailgate: a mix, for example a teacher, a shop owner,
a student of anything but computing, a parent and someone who reads English as a second language. Not
colleagues, not friends who have heard the pitch. Ask each person for 15 minutes, one at a time, on their own
phone or laptop, with you watching and saying nothing helpful.

## What to say, and only this

> This is a web page. I will ask you to use it and to think aloud. I am testing the page, not you.
> If something is unclear, that is the page's fault, and it helps me to know. I will not answer questions
> about how it works until the end.

Give them the address (the live site, or the offline replay if the live one is busy) and nothing else. Do
not mention AI, memory, the referee or the words on the page.

## The five tasks

Write down what they do and say, in their words, and the time each step takes.

1. **First look (30 seconds).** Open the page. "In your own words, what is this?" Do not prompt.
2. **The example.** "Show me something it does." Note whether they find *Watch an example* unaided, and
   whether they press it. While it plays: "What is happening right now, and why?" Ask once, near the middle.
3. **The result.** When the card appears: "What did it find? What would you do next?"
4. **Your own.** "Imagine you ran a small shop and wanted to try it on your own problem. What would you do?"
   Note whether they find *Try your own situation* and whether they understand the card it shows.
5. **Trust.** "Would you believe what it tells you? What would make you trust it more or less?"

## What to record

For each person, a row in this table (copy it into a new file under `results/demo/phase9-check/clarity/`,
named `people-YYYY-MM-DD.md`; use a first name or a letter, never a surname, an address or a voice recording):

| Person | What is this (right / partly / wrong) | Found the example unaided | What is happening (right / partly / wrong) | Named what to do next | Words they stumbled on | Quote worth keeping |
| ------ | ------------------------------------- | ------------------------- | ------------------------------------------ | --------------------- | ---------------------- | ------------------- |

"Right" means they said, in any words, that an AI makes a plan, something tries to break it and a check
decides whether it held (for the first question), and that the thing on screen was the step the page said it
was (for the second). Be strict: a guess that sounds good is "partly".

## When it has passed

The page is clear enough when, of five people:

- at least four say what this is correctly, or nearly so, in the first minute;
- at least four find and press *Watch an example* without help;
- at least four say what is happening at the middle of the example, and why, correctly or nearly so;
- at least four can say what to do after the result.

Any word that two people stumble on goes into `docs/PLAIN_LANGUAGE.md` and is changed. Anything one person
stumbled on and four did not is written down and left alone.

## Rules

- Never fix the page while a person is using it, and never explain it to the next person differently.
- Do not record or keep anything that identifies a person. Ask before you write down a quote.
- Report what happened, including a person who understood nothing. A result that only reports the good
  sessions is not a result.
- A number from this test (four of five, say) is written as that count with the date, never as a percentage
  and never next to a claim it does not support.
