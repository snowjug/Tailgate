import { Swords } from "lucide-react";
import type { RunSession } from "../session/useRunSession";
import { Booth } from "./battle/Booth";
import { Scoreboard } from "./battle/Scoreboard";
import { StateCard } from "./StateCard";

// The replay booth: every round as one card in a strip, remembered by one number before and after
// the fix. The full account of a round (plans, attacks, violated clauses, the event trace) opens
// in a sheet from its card.
export function Battle({
  run,
  onStudio,
}: {
  run: RunSession;
  onStudio: () => void;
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
      <Scoreboard view={view} origin={session.origin ?? "live"} />
      <Booth view={view} />
    </div>
  );
}
