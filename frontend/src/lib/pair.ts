import { fill } from "../copy/template";
import { pairWords } from "../copy/memory";
import { getView, type ViewMode } from "../copy/view";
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
export function requestsOf(
  view: RunView,
  mode: ViewMode = getView(),
): {
  count: number | null;
  text: string;
} {
  const words = pairWords(mode).requests;
  if (view.resumes.length) return { count: null, text: words.resumed };
  if (view.source === "scripted") return { count: null, text: words.script };
  const done = view.events.find((event) => event.kind === "completed");
  const spent = done?.data.requests;
  return typeof spent === "number"
    ? { count: spent, text: String(spent) }
    : { count: null, text: words.notCounted };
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

export function readPair(
  off: RunView | null,
  on: RunView | null,
  mode: ViewMode = getView(),
): PairReading {
  const words = pairWords(mode);
  if (!off || !on) return { ready: false, why: words.waiting };
  const bad = (view: RunView, side: "off" | "on"): string | null =>
    view.phase === "failed"
      ? fill(words.failed, { name: words.sides[side] })
      : view.phase === "interrupted"
        ? fill(words.interrupted, { name: words.sides[side] })
        : null;
  const problem = bad(off, "off") ?? bad(on, "on");
  if (problem) return { ready: false, why: problem };
  if (off.phase !== "completed" || on.phase !== "completed")
    return { ready: false, why: words.waiting };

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
  const offRequests = requestsOf(off, mode);
  const onRequests = requestsOf(on, mode);
  const recalled = uniqueLessons(on.recalled?.lessons ?? []).length;

  const row = (
    key: PairRow["key"],
    offText: string,
    onText: string,
  ): PairRow => ({
    key,
    label: words.rows[key],
    off: offText,
    on: onText,
    same: offText === onText,
  });
  const rows = [
    row("failures", String(offFailed.length), String(onFailed.length)),
    row(
      "checks",
      `${offChecks.passing} of ${offChecks.total}`,
      `${onChecks.passing} of ${onChecks.total}`,
    ),
    row("rounds", String(off.rounds.length), String(on.rounds.length)),
    row("requests", offRequests.text, onRequests.text),
    row("recalled", "0", String(recalled)),
    row("stored", "0", String(on.retained.length)),
  ];

  const offFailing = offChecks.total - offChecks.passing;
  const onFailing = onChecks.total - onChecks.passing;
  const notAlike = alike ? null : words.notAlike;
  let headline: string;
  if (!alike)
    headline = fill(words.headline.notAlike, {
      onHeld: onChecks.passing,
      onTotal: onChecks.total,
      offHeld: offChecks.passing,
      offTotal: offChecks.total,
    });
  else if (onFailing < offFailing)
    headline = fill(words.headline.fewer, { on: onFailing, off: offFailing });
  else if (onFailing > offFailing)
    headline = fill(words.headline.worse, { on: onFailing, off: offFailing });
  else if (onFailing === 0) headline = words.headline.bothPass;
  else headline = fill(words.headline.bothFailing, { n: onFailing });

  const details: string[] = [];
  if (off.rounds.length !== on.rounds.length)
    details.push(
      fill(
        on.rounds.length < off.rounds.length
          ? words.detail.fewerRounds
          : words.detail.moreRounds,
        { on: on.rounds.length, off: off.rounds.length },
      ),
    );
  if (
    offRequests.count !== null &&
    onRequests.count !== null &&
    offRequests.count !== onRequests.count
  )
    details.push(
      fill(
        onRequests.count < offRequests.count
          ? words.detail.fewerRequests
          : words.detail.moreRequests,
        { on: onRequests.count, off: offRequests.count },
      ),
    );

  const identical =
    alike &&
    sameSet(offFailed, onFailed) &&
    offChecks.passing === onChecks.passing &&
    offChecks.total === onChecks.total &&
    off.rounds.length === on.rounds.length &&
    sameSet(offPlan, onPlan);
  if (identical) headline = words.headline.identical;
  return {
    ready: true,
    delta: { rows, plan, notAlike, headline, details, identical },
  };
}
