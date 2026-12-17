import { GitBranch, Loader, ScanSearch } from "lucide-react";
import { lazy, Suspense } from "react";
import type { RunSession } from "../session/useRunSession";
import { ArenaHead } from "./hero/ArenaHead";
import { ArenaHero } from "./hero/ArenaHero";

// The graph and its layout code load only when someone inspects a run.
const Arena = lazy(() =>
  import("./Arena").then((module) => ({ default: module.Arena })),
);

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
  const head = <ArenaHead run={run} extra={switcher} />;
  return (
    <div className="arena-screen">
      {mode === "scene" && !blocked ? (
        <ArenaHero run={run} head={head} />
      ) : (
        <div className="arena-hero">
          {!blocked && head}
          <Suspense
            fallback={
              <div className="panel inspect-loading" aria-busy="true">
                <Loader size={20} className="spin" aria-hidden="true" />
              </div>
            }
          >
            <Arena
              run={run}
              onStudio={onStudio}
              onBattle={onBattle}
              embedded={!blocked}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
