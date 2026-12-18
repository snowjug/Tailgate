import { provedTests } from "./changes";
import { uniqueLessons } from "./lessons";
import type { RunView } from "./runView";

// Memory OFF against Memory ON for one decision, computed from numbers only: what the Verifier
// proved and passed, the rounds, the requests the runs spent, and the plans they ended with. It says
// when there is no difference and when Memory ON did worse, and never says why a difference exists.

export interface PairRow {
  key: "failures" | "checks" | "rounds" | "requests" | "recalled" | "stored";
  label: string;
  off: string;
  on: string;
  same: boolean;
}

export interface PairPlan {
  onlyOff: string[];
  onlyOn: string[];
  both: string[];
}

export interface PairDelta {
  rows: PairRow[];
  plan: PairPlan;
  // The runs attacked different tests, so their end states are not like for like; null when alike.
  notAlike: string | null;
  headline: string;
  // More sentences from the numbers (rounds, requests), only where they differ.
  details: string[];
  identical: boolean;
}

export type PairReading =
  { ready: false; why: string } | { ready: true; delta: PairDelta };

// Model requests a run spent: only a live model run that was not resumed has a count.
export function requestsOf(view: RunView): {
  count: number | null;
  text: string;
} {
  if (view.resumes.length)
    return { count: null, text: "not counted (the run was resumed)" };
  if (view.source === "scripted")
    return { count: null, text: "none (scripted)" };
  const done = view.events.find((event) => event.kind === "completed");
  const spent = done?.data.requests;
  return typeof spent === "number"
    ? { count: spent, text: String(spent) }
    : { count: null, text: "not counted" };
}

const checksOf = (view: RunView) => ({
  passing: view.finalRegression.filter((result) => result.passed).length,
  total: view.finalRegression.length,
});

const attacked = (view: RunView): string[] => [
  ...new Set(
    view.rounds.flatMap((round) => round.tests.map((row) => row.testId)),
  ),
];

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export function readPair(off: RunView | null, on: RunView | null): PairReading {
  if (!off || !on)
    return { ready: false, why: "Both runs have to finish to be compared." };
  const bad = (view: RunView, name: string): string | null =>
    view.phase === "failed"
      ? `${name} failed, so there is nothing to compare.`
      : view.phase === "interrupted"
        ? `${name} was interrupted; resume it to compare the two.`
        : null;
  const problem = bad(off, "Memory OFF") ?? bad(on, "Memory ON");
  if (problem) return { ready: false, why: problem };
  if (off.phase !== "completed" || on.phase !== "completed")
    return { ready: false, why: "Both runs have to finish to be compared." };

  const offTests = attacked(off);
  const onTests = attacked(on);
  const alike = sameSet(offTests, onTests);
  const offFailed = provedTests(off);
  const onFailed = provedTests(on);
  const offChecks = checksOf(off);
  const onChecks = checksOf(on);
  const offPlan = off.finalPlan?.countermeasures ?? [];
  const onPlan = on.finalPlan?.countermeasures ?? [];
  const plan: PairPlan = {
    onlyOff: offPlan.filter((id) => !onPlan.includes(id)),
    onlyOn: onPlan.filter((id) => !offPlan.includes(id)),
    both: offPlan.filter((id) => onPlan.includes(id)),
  };
  const offRequests = requestsOf(off);
  const onRequests = requestsOf(on);
  const recalled = uniqueLessons(on.recalled?.lessons ?? []).length;

  const row = (
    key: PairRow["key"],
    label: string,
    offText: string,
    onText: string,
  ): PairRow => ({
    key,
    label,
    off: offText,
    on: onText,
    same: offText === onText,
  });
  const rows = [
    row(
      "failures",
      "Failures proven",
      String(offFailed.length),
      String(onFailed.length),
    ),
    row(
      "checks",
      "Final checks passed",
      `${offChecks.passing} of ${offChecks.total}`,
      `${onChecks.passing} of ${onChecks.total}`,
    ),
    row(
      "rounds",
      "Rounds played",
      String(off.rounds.length),
      String(on.rounds.length),
    ),
    row("requests", "Model requests", offRequests.text, onRequests.text),
    row("recalled", "Lessons recalled", "0", String(recalled)),
    row("stored", "Lessons stored", "0", String(on.retained.length)),
  ];

  const offFailing = offChecks.total - offChecks.passing;
  const onFailing = onChecks.total - onChecks.passing;
  const passing = (checks: { passing: number; total: number }) =>
    `${checks.passing} of ${checks.total} checks passing`;
  const notAlike = alike
    ? null
    : "The two runs did not attack the same tests, so their end states are not like for like.";
  let headline: string;
  if (!alike)
    headline = `Memory ON ended with ${passing(onChecks)} and Memory OFF with ${passing(offChecks)}.`;
  else if (onFailing < offFailing)
    headline = `Memory ON ended with fewer failing checks: ${onFailing} against ${offFailing} without memory.`;
  else if (onFailing > offFailing)
    headline = `Memory ON did worse here: ${plural(onFailing, "check")} still failing against ${offFailing} without memory.`;
  else if (onFailing === 0)
    headline = "Both runs ended with every check passing.";
  else headline = `Both runs ended with ${plural(onFailing, "failing check")}.`;

  const details: string[] = [];
  if (off.rounds.length !== on.rounds.length)
    details.push(
      `Memory ON needed ${on.rounds.length < off.rounds.length ? "fewer" : "more"} rounds (${on.rounds.length} against ${off.rounds.length}).`,
    );
  if (
    offRequests.count !== null &&
    onRequests.count !== null &&
    offRequests.count !== onRequests.count
  )
    details.push(
      `Memory ON spent ${onRequests.count < offRequests.count ? "fewer" : "more"} model requests (${onRequests.count} against ${offRequests.count}).`,
    );

  const identical =
    alike &&
    sameSet(offFailed, onFailed) &&
    offChecks.passing === onChecks.passing &&
    offChecks.total === onChecks.total &&
    off.rounds.length === on.rounds.length &&
    sameSet(offPlan, onPlan);
  if (identical)
    headline =
      "No difference: the two runs proved the same failures, ended with the same checks, took the same rounds and ended with the same plan.";
  return {
    ready: true,
    delta: { rows, plan, notAlike, headline, details, identical },
  };
}
