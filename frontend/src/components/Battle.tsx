import { Swords } from "lucide-react";
import { BATTLE } from "../copy/battle";
import { useView } from "../copy/view";
import type { Decision } from "../types";
import type { RunSession } from "../session/useRunSession";
import { Booth } from "./battle/Booth";
import { BattleResult } from "./battle/BattleResult";
import { RoundStories } from "./battle/RoundStories";
import { Scoreboard } from "./battle/Scoreboard";
import { CaseBanner } from "./case/CaseBanner";
import { MemoryBlockLazy, PairCompareLazy } from "./memory/lazy";
import { PairTabs } from "./memory/PairTabs";
import type { ResultHandlers } from "./narrator/resultActions";
import { StateCard } from "./StateCard";

// The replay booth: every round as one card in a strip, remembered by one number before and after
// the fix, with what changed said in a sentence. The full account of a round (plans, attacks,
// violated clauses, the event trace) opens in a sheet from its card. A pair of runs (Both) gets its
// numbers side by side above the run on show, and below the strip, what memory did in that run.
// The Plain view says the same as a result card and one small story per round.
export function Battle({
  run,
  onStudio,
  onLab,
  onWatch,
  onOwnCase,
  onRerun,
  onLive,
}: {
  run: RunSession;
  onStudio: () => void;
  onLab: () => void;
  // "See the story again": back to the Arena with the run from its start.
  onWatch?: () => void;
  onOwnCase?: (() => void) | null;
  onRerun?: ((decision: Decision) => void) | null;
  onLive?: (() => void) | null;
}) {
  const plain = useView() === "plain";
  const { view, chapter, session } = run;
  if (!view || !view.rounds.length)
    return (
      <StateCard
        icon={Swords}
        center
        title={
          view
            ? plain
              ? BATTLE.preparing.title
              : "Round 1 is being prepared"
            : plain
              ? BATTLE.empty.title
              : "No battle yet"
        }
        hint={
          view
            ? plain
              ? BATTLE.preparing.hint
              : "The log fills in as the Verifier reports."
            : plain
              ? `${BATTLE.empty.text} ${BATTLE.empty.hint}`
              : "Every attack and verdict is logged here."
        }
        actions={
          view ? undefined : (
            <>
              <button
                className="primary"
                onClick={() =>
                  plain ? run.startExample() : run.startRecorded()
                }
              >
                {plain ? BATTLE.empty.example : "Recorded demo"}
              </button>
              <button className="secondary" onClick={onStudio}>
                {plain ? BATTLE.empty.start : "Open the Studio"}
              </button>
            </>
          )
        }
      >
        {chapter?.notice}
      </StateCard>
    );
  const decision = view.request;
  const handlers: ResultHandlers = {
    onStory: onWatch ?? null,
    onChanges: null,
    onRounds: null,
    onOwnCase: onOwnCase ?? null,
    onOther: onStudio,
    onLive: session.origin === "recorded" ? (onLive ?? null) : null,
    onCompare:
      onRerun && !view.case
        ? () => onRerun({ ...decision, memory: true })
        : null,
  };
  return (
    <div className="battle" data-view={plain ? "plain" : "technical"}>
      {session.pair && <PairTabs run={run} />}
      {view.case && <CaseBanner context={view.case} />}
      {session.pair && (
        <PairCompareLazy off={run.views[0]} on={run.views[1]} onLab={onLab} />
      )}
      {plain ? (
        <>
          <BattleResult run={run} handlers={handlers} />
          <RoundStories view={view} />
        </>
      ) : (
        <>
          <Scoreboard view={view} origin={session.origin ?? "live"} />
          <Booth view={view} />
        </>
      )}
      <MemoryBlockLazy run={run} />
    </div>
  );
}
