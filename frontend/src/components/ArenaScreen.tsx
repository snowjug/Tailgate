import { GitBranch, ScanSearch } from "lucide-react";
import type { RunSession } from "../session/useRunSession";
import { Arena } from "./Arena";
import { ArenaHero } from "./hero/ArenaHero";

export type ArenaMode = "scene" | "inspect";

// The Arena has two views of the same run: the scene (the story, seen) and the graph (inspect).
export function ArenaScreen({
  run,
  mode,
  onMode,
  onStudio,
  onBattle,
}: {
  run: RunSession;
  mode: ArenaMode;
  onMode: (mode: ArenaMode) => void;
  onStudio: () => void;
  onBattle: () => void;
}) {
  const blocked = !run.view && Boolean(run.chapter?.notice);
  const switcher = (
    <div className="view-switch" role="group" aria-label="View">
      <button
        aria-pressed={mode === "scene"}
        onClick={() => onMode("scene")}
        title="Scene"
      >
        <GitBranch size={16} aria-hidden="true" />
        <span>Scene</span>
      </button>
      <button
        aria-pressed={mode === "inspect"}
        onClick={() => onMode("inspect")}
        title="Inspect every node"
      >
        <ScanSearch size={16} aria-hidden="true" />
        <span>Inspect</span>
      </button>
    </div>
  );
  return (
    <div className="arena-screen">
      {mode === "scene" && !blocked ? (
        <ArenaHero run={run} extra={switcher} />
      ) : (
        <>
          {!blocked && <div className="inspect-bar">{switcher}</div>}
          <Arena run={run} onStudio={onStudio} onBattle={onBattle} />
        </>
      )}
    </div>
  );
}
