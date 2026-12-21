import { RESULT_ACTIONS } from "../../copy/narrator";
import type { Words } from "../../copy/words";
import { resultMarkdown, type ResultCard } from "../../lib/result";
import type { RunView } from "../../lib/runView";
import type { ResultAction } from "../result/ResultCardView";

export interface ResultHandlers {
  onStory: (() => void) | null;
  onChanges: (() => void) | null;
  onRounds: (() => void) | null;
  onOwnCase: (() => void) | null;
  onOther: (() => void) | null;
  // Runs the same decision again with Memory on and off, side by side; null when that cannot start.
  onCompare: (() => void) | null;
  // After a recorded example: the same situation as a live run; null when nothing can run live.
  onLive?: (() => void) | null;
  // The report of a run of the visitor's own case; null for every other run.
  onReport?: (() => void) | null;
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

// The result as a Markdown file the visitor keeps.
export function saveResult(card: ResultCard, view: RunView, words: Words) {
  download(
    `tailgate-result-${view.id.slice(0, 8)}.md`,
    resultMarkdown(card, view, words),
  );
}

// What the visitor can do with a finished run, as the buttons of its result card.
export function resultActions(
  handlers: ResultHandlers,
  memoryWasOn: boolean,
  onDownload: () => void,
): ResultAction[] {
  const actions: (ResultAction | null | undefined)[] = [
    handlers.onRounds && {
      id: "rounds",
      label: RESULT_ACTIONS.details,
      onClick: handlers.onRounds,
      primary: true,
    },
    handlers.onStory && {
      id: "story",
      label: RESULT_ACTIONS.story,
      onClick: handlers.onStory,
    },
    handlers.onLive && {
      id: "live",
      label: RESULT_ACTIONS.live,
      onClick: handlers.onLive,
    },
    handlers.onReport && {
      id: "report",
      label: RESULT_ACTIONS.report,
      onClick: handlers.onReport,
    },
    handlers.onChanges && {
      id: "changes",
      label: RESULT_ACTIONS.changes,
      onClick: handlers.onChanges,
    },
    handlers.onCompare && {
      id: "compare",
      label: memoryWasOn ? RESULT_ACTIONS.compareOff : RESULT_ACTIONS.compareOn,
      onClick: handlers.onCompare,
    },
    handlers.onOwnCase && {
      id: "own",
      label: RESULT_ACTIONS.own,
      onClick: handlers.onOwnCase,
    },
    handlers.onOther && {
      id: "other",
      label: RESULT_ACTIONS.other,
      onClick: handlers.onOther,
    },
    { id: "download", label: RESULT_ACTIONS.download, onClick: onDownload },
  ];
  const shown = actions.filter((action): action is ResultAction =>
    Boolean(action),
  );
  // One button leads: the first, when the screen did not name one.
  return shown.some((action) => action.primary)
    ? shown
    : shown.map((action, index) =>
        index === 0 ? { ...action, primary: true } : action,
      );
}
