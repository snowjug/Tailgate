import { useMemo, useState } from "react";
import { NARRATOR } from "../../copy/narrator";
import { useView } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import { resultOfRun } from "../../lib/result";
import type { RunSession } from "../../session/useRunSession";
import { ResultCardView } from "../result/ResultCardView";
import {
  resultActions,
  saveResult,
  type ResultHandlers,
} from "./resultActions";
import { StoryList } from "./StoryList";

// The Arena's ending: the result card over the scene. It opens short (the verdict, what broke
// first, what Memory did, what to do next) and opens in full on request.
export function ResultPanel({
  run,
  handlers,
}: {
  run: RunSession;
  handlers: ResultHandlers;
}) {
  const viewMode = useView();
  const words = wordsFor(viewMode);
  const { view } = run;
  const [compact, setCompact] = useState(true);
  const [openWhy, setOpenWhy] = useState<ReadonlySet<string>>(new Set());
  const card = useMemo(
    () =>
      view ? resultOfRun(view, words, run.session.origin === "recorded") : null,
    [view, words, run.session.origin],
  );
  if (!view || !card) return null;
  const actions = resultActions(handlers, view.request.memory, () =>
    saveResult(card, view, words),
  );
  return (
    <div
      className="result-panel glass"
      data-open={!compact}
      data-testid="result-panel"
    >
      {viewMode === "plain" && (
        <p className="sr-only" role="status">
          {card.headline} {card.summary}
        </p>
      )}
      <ResultCardView
        card={card}
        view={view}
        words={words}
        compact={compact}
        onToggle={() => setCompact((value) => !value)}
        actions={actions}
      />
      {!compact && (
        <details className="result-story">
          <summary>{NARRATOR.story}</summary>
          <StoryList
            lines={run.narration.lines}
            currentId={null}
            openWhy={openWhy}
            onWhy={(id) =>
              setOpenWhy((open) => {
                const next = new Set(open);
                if (!next.delete(id)) next.add(id);
                return next;
              })
            }
            onJump={null}
          />
        </details>
      )}
    </div>
  );
}
