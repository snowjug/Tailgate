import { GitBranch, Presentation, ScanSearch } from "lucide-react";
import { lazy, Suspense } from "react";
import type { RunSession } from "../session/useRunSession";
import { ArenaHead } from "./hero/ArenaHead";
import { ArenaHero } from "./hero/ArenaHero";
import { ScreenLoading } from "./ScreenLoading";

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
  onPresent,
}: {
  run: RunSession;
  mode: ArenaMode;
  onMode: (mode: ArenaMode) => void;
  onStudio: () => void;
  onBattle: () => void;
  onPresent: () => void;
}) {
  const blocked = !run.view && Boolean(run.chapter?.notice);
  const actions = (
    <div className="head-actions">
      <div className="view-switch" role="group" aria-label="View">
        <button
          aria-pressed={mode === "scene"}
          aria-label="Scene"
          onClick={() => onMode("scene")}
          title="Scene"
        >
          <GitBranch size={16} aria-hidden="true" />
          <span>Scene</span>
        </button>
        <button
          aria-pressed={mode === "inspect"}
          aria-label="Inspect"
          onClick={() => onMode("inspect")}
          title="Inspect every node"
        >
          <ScanSearch size={16} aria-hidden="true" />
          <span>Inspect</span>
        </button>
      </div>
      <button
        className="icon-button present-button"
        onClick={onPresent}
        aria-label="Present"
        title="Present (P)"
      >
        <Presentation size={18} aria-hidden="true" />
      </button>
    </div>
  );
  const head = <ArenaHead run={run} extra={actions} />;
  return (
    <div className="arena-screen">
      {mode === "scene" && !blocked ? (
        <ArenaHero run={run} actions={actions} />
      ) : (
        <div className="arena-hero" data-view="inspect">
          {!blocked && head}
          <Suspense fallback={<ScreenLoading />}>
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
