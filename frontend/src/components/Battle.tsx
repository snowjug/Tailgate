import { Swords } from "lucide-react";
import type { RunSession } from "../session/useRunSession";
import { Booth } from "./battle/Booth";
import { Scoreboard } from "./battle/Scoreboard";
import { CaseBanner } from "./case/CaseBanner";
import { MemoryBlockLazy, PairCompareLazy } from "./memory/lazy";
import { PairTabs } from "./memory/PairTabs";
import { StateCard } from "./StateCard";

// The replay booth: every round as one card in a strip, remembered by one number before and after
// the fix, with what changed said in a sentence. The full account of a round (plans, attacks,
// violated clauses, the event trace) opens in a sheet from its card. A pair of runs (Both) gets its
// numbers side by side above the run on show, and below the strip, what memory did in that run.
export function Battle({
  run,
  onStudio,
  onLab,
}: {
  run: RunSession;
  onStudio: () => void;
  onLab: () => void;
}) {
  const { view, chapter, session } = run;
  if (!view || !view.rounds.length)
    return (
      <StateCard
        icon={Swords}
        center
        title={view ? "Round 1 is being prepared" : "No battle yet"}
        hint={
          view
            ? "The log fills in as the Verifier reports."
            : "Every attack and verdict is logged here."
        }
        actions={
          view ? undefined : (
            <>
              <button className="primary" onClick={() => run.startRecorded()}>
                Recorded demo
              </button>
              <button className="secondary" onClick={onStudio}>
                Open the Studio
              </button>
            </>
          )
        }
      >
        {chapter?.notice}
      </StateCard>
    );
  return (
    <div className="battle">
      {session.pair && <PairTabs run={run} />}
      {view.case && <CaseBanner context={view.case} />}
      {session.pair && (
        <PairCompareLazy off={run.views[0]} on={run.views[1]} onLab={onLab} />
      )}
      <Scoreboard view={view} origin={session.origin ?? "live"} />
      <Booth view={view} />
      <MemoryBlockLazy run={run} />
    </div>
  );
}
