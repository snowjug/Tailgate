import {
  FileText,
  GitBranch,
  ListChecks,
  Presentation,
  ScanSearch,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { ARENA } from "../copy/narrator";
import { useView } from "../copy/view";
import type { Decision } from "../types";
import type { RunSession } from "../session/useRunSession";
import { CaseReportSheetLazy } from "./case/lazy";
import { ArenaHead } from "./hero/ArenaHead";
import { ArenaHero } from "./hero/ArenaHero";
import { ChangesSheetLazy } from "./memory/lazy";
import { Narrator } from "./narrator/Narrator";
import type { ResultHandlers } from "./narrator/resultActions";
import { ScreenLoading } from "./ScreenLoading";

// The graph and its layout code load only when someone inspects a run.
const Arena = lazy(() =>
  import("./Arena").then((module) => ({ default: module.Arena })),
);

export type ArenaMode = "scene" | "inspect";

// The Arena has two views of the same run: the scene (the story, seen) and the graph (inspect).
export function ArenaScreen({
  run,
  mode: requested,
  onMode,
  onStudio,
  onBattle,
  onLab,
  onPresent,
  onOwnCase,
  onRerun,
  onLive,
}: {
  run: RunSession;
  mode: ArenaMode;
  onMode: (mode: ArenaMode) => void;
  onStudio: () => void;
  onBattle: () => void;
  onLab: () => void;
  onPresent: () => void;
  // The result's "Try your own situation".
  onOwnCase: (() => void) | null;
  // The result's "run it again to compare": the same decision with Memory on and off side by side.
  onRerun: ((decision: Decision) => void) | null;
  // After a recorded example, "Run it now": the same situation, started for real.
  onLive?: (() => void) | null;
}) {
  const view = useView();
  const words = ARENA[view];
  // The graph and its inspector are the expert's tool, so the Plain view shows the picture only.
  const mode: ArenaMode = view === "plain" ? "scene" : requested;
  const blocked = !run.view && Boolean(run.chapter?.notice);
  const [changes, setChanges] = useState(false);
  // The sheet is fetched the first time it is asked for, and then stays.
  const [opened, setOpened] = useState(false);
  // The Case report of a run of the visitor's own case.
  const [report, setReport] = useState(false);
  const [reportOpened, setReportOpened] = useState(false);
  const openChanges = () => {
    setOpened(true);
    setChanges(true);
  };
  const replay = () => {
    if (run.session.origin === "recorded" && run.session.story)
      run.startRecorded();
    else {
      run.seek(0);
      run.pause(false);
    }
  };
  const openReport = () => {
    setReportOpened(true);
    setReport(true);
  };
  const decision = run.view?.request ?? null;
  // The head already has What changed and the Case report in the builders' view; the card repeats
  // them in Plain, where a phone shows the head's buttons as pictures only.
  const handlers: ResultHandlers = {
    onStory: replay,
    onChanges: run.view && view === "plain" ? openChanges : null,
    onRounds: onBattle,
    onOwnCase,
    onOther: onStudio,
    onLive: run.session.origin === "recorded" ? (onLive ?? null) : null,
    onReport: run.view?.case && view === "plain" ? openReport : null,
    onCompare:
      onRerun && decision && !run.view?.case
        ? () => onRerun({ ...decision, memory: true })
        : null,
  };
  const actions = (
    <div className="head-actions">
      {run.view?.case && (
        <button
          type="button"
          className="secondary compact changes-button"
          aria-haspopup="dialog"
          aria-label={words.report}
          title={words.report}
          onClick={openReport}
        >
          <FileText size={16} aria-hidden="true" />
          <span>{words.report}</span>
        </button>
      )}
      {run.view && (
        <button
          type="button"
          className="secondary compact changes-button"
          aria-haspopup="dialog"
          aria-label={words.changes}
          title={words.changes}
          onClick={openChanges}
        >
          <ListChecks size={16} aria-hidden="true" />
          <span>{words.changes}</span>
        </button>
      )}
      {view === "technical" && (
        <div className="view-switch" role="group" aria-label={words.viewGroup}>
          <button
            aria-pressed={mode === "scene"}
            aria-label={words.scene}
            onClick={() => onMode("scene")}
            title={words.sceneTitle}
          >
            <GitBranch size={16} aria-hidden="true" />
            <span>{words.scene}</span>
          </button>
          <button
            aria-pressed={mode === "inspect"}
            aria-label={words.inspect}
            onClick={() => onMode("inspect")}
            title={words.inspectTitle}
          >
            <ScanSearch size={16} aria-hidden="true" />
            <span>{words.inspect}</span>
          </button>
        </div>
      )}
      <button
        className="icon-button present-button"
        onClick={onPresent}
        aria-label={words.present}
        title={words.presentTitle}
      >
        <Presentation size={18} aria-hidden="true" />
      </button>
    </div>
  );
  const head = <ArenaHead run={run} extra={actions} />;
  return (
    <div className="arena-screen">
      {mode === "scene" && !blocked ? (
        <ArenaHero run={run} actions={actions} handlers={handlers} />
      ) : (
        <div className="arena-hero" data-view="inspect">
          {!blocked && head}
          {!blocked && <Narrator run={run} variant="inline" />}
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
      {opened && (
        <ChangesSheetLazy
          run={run}
          open={changes}
          onClose={() => setChanges(false)}
          onLab={onLab}
        />
      )}
      {reportOpened && (
        <CaseReportSheetLazy
          run={run}
          open={report}
          onClose={() => setReport(false)}
        />
      )}
    </div>
  );
}
