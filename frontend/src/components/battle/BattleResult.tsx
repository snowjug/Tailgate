import { Loader } from "lucide-react";
import { useMemo } from "react";
import { BATTLE } from "../../copy/battle";
import { useView } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import { resultOfRun } from "../../lib/result";
import type { RunSession } from "../../session/useRunSession";
import { ResultCardView } from "../result/ResultCardView";
import {
  resultActions,
  saveResult,
  type ResultHandlers,
} from "../narrator/resultActions";

// The top of the Results screen in plain words: the same result card as the Arena's ending, open in
// full. While the run is still going there is no verdict yet, so it says so and shows the latest step.
export function BattleResult({
  run,
  handlers,
}: {
  run: RunSession;
  handlers: ResultHandlers;
}) {
  const words = wordsFor(useView());
  const { view } = run;
  const card = useMemo(
    () =>
      view ? resultOfRun(view, words, run.session.origin === "recorded") : null,
    [view, words, run.session.origin],
  );
  if (!view || !card) return null;
  if (view.phase === "running" || view.phase === "queued")
    return (
      <section
        className="battle-result glass"
        aria-label={BATTLE.running_now.title}
      >
        <p className="battle-live" role="status">
          <Loader size={18} className="spin" aria-hidden="true" />
          <strong>{BATTLE.running_now.title}.</strong>{" "}
          <span>
            {BATTLE.running_now.text} {run.status.headline}
          </span>
        </p>
      </section>
    );
  const actions = resultActions(
    { ...handlers, onRounds: null, onChanges: null },
    view.request.memory,
    () => saveResult(card, view, words),
  );
  return (
    <div className="battle-result glass" data-testid="battle-result">
      <ResultCardView
        card={card}
        view={view}
        words={words}
        compact={false}
        actions={actions}
        showTried={false}
      />
    </div>
  );
}
