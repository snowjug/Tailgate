import { RotateCw, Swords } from "lucide-react";
import type { RunSession } from "../session/useRunSession";
import { RoundCard } from "./battle/RoundCard";
import { Scoreboard } from "./battle/Scoreboard";
import { StateCard } from "./StateCard";

// The battle log: every round as a card of icons, chips and a few numerals. The full evidence
// (violated clauses, before and after, the event trace) opens under Details.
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
      <div className="battle-log">
        {view.rounds.map((round) => (
          <RoundCard key={round.number} round={round} view={view} />
        ))}
        {view.pendingResume !== null && (
          <span
            className="chip"
            title={`The run resumed after round ${view.pendingResume} from its saved record.`}
          >
            <RotateCw size={14} aria-hidden="true" />
            Resumed
          </span>
        )}
      </div>
      <Scoreboard view={view} origin={session.origin ?? "live"} />
    </div>
  );
}
