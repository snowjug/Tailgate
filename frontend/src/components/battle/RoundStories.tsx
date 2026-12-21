import {
  CircleCheck,
  Layers,
  Loader,
  ShieldCheck,
  TriangleAlert,
  CircleX,
  X,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { BATTLE } from "../../copy/battle";
import { NARRATOR } from "../../copy/narrator";
import { wordsFor } from "../../copy/words";
import { roundStory, type RoundStory } from "../../lib/roundStory";
import type { RoundView, RunView } from "../../lib/runView";
import type { TestState } from "../../lib/testState";
import { useModal } from "../../session/useModal";
import { RoundCard } from "./RoundCard";

const MARK: Record<TestState, { Icon: LucideIcon; word: string }> = {
  held: { Icon: CircleCheck, word: BATTLE.held },
  failed: { Icon: CircleX, word: BATTLE.broke },
  fixed: { Icon: ShieldCheck, word: BATTLE.fixed },
  unresolved: { Icon: TriangleAlert, word: BATTLE.stillBreaks },
  running: { Icon: Loader, word: BATTLE.running },
};

function Technical({ round, view }: { round: RoundView; view: RunView }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useModal(sheet, open);
  return (
    <details className="story-technical" data-technical="true">
      <summary>{BATTLE.technical}</summary>
      <dl>
        <div>
          <dt>{BATTLE.planAttacked}</dt>
          <dd className="mono">
            v{round.planVersion} ({round.planSource})
          </dd>
        </div>
        <div>
          <dt>{BATTLE.situationIds}</dt>
          <dd className="mono">
            {round.tests.map((row) => row.testId).join(", ")}
          </dd>
        </div>
      </dl>
      <button
        type="button"
        className="secondary compact"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {BATTLE.openFull}
      </button>
      <dialog
        ref={sheet}
        className="sheet round-sheet"
        aria-label={`Round ${round.number} in full`}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === sheet.current) setOpen(false);
        }}
      >
        <div className="sheet-head">
          <h2>Round {round.number} in full</h2>
          <button
            className="icon-button"
            onClick={() => setOpen(false)}
            aria-label={NARRATOR.close}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {open && <RoundCard round={round} view={view} />}
      </dialog>
    </details>
  );
}

function Card({
  story,
  round,
  view,
}: {
  story: RoundStory;
  round: RoundView;
  view: RunView;
}) {
  return (
    <li className="story-card" data-testid="round-story">
      <header>
        <h3>{BATTLE.round(story.number)}</h3>
        <p className="story-headline">{story.headline}</p>
      </header>
      {story.resumed && <p className="story-note">{BATTLE.resumed}</p>}
      <ul className="story-tests">
        {story.tests.map((test) => {
          const { Icon, word } = MARK[test.state];
          return (
            <li key={test.id} data-state={test.state}>
              <span className="story-mark">
                <Icon
                  size={18}
                  className={test.state === "running" ? "spin" : undefined}
                  aria-hidden="true"
                />
                <span className="sr-only">{word}: </span>
              </span>
              <div>
                <strong>{test.title}</strong>
                <p>{test.happened}</p>
                {test.after && <p className="story-after">{test.after}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {story.changed && (
        <p className="story-changed">
          <Layers size={16} aria-hidden="true" />
          <span>{story.changed}</span>
        </p>
      )}
      {story.crowd.length > 0 && (
        <details className="story-crowd" data-ai-notes="true">
          <summary>{BATTLE.crowdTitle}</summary>
          <p className="story-note">{NARRATOR.aiNotesLead}</p>
          <ul>
            {story.crowd.map((line, index) => (
              <li key={index}>
                <b>{line.who}:</b> {line.says}
              </li>
            ))}
          </ul>
        </details>
      )}
      {story.crowdOff && <p className="story-note">{BATTLE.crowdOff}</p>}
      <Technical round={round} view={view} />
    </li>
  );
}

// The Results screen in plain words: one small story per round, in the order they were played.
export function RoundStories({ view }: { view: RunView }) {
  const stories = useMemo(() => {
    const words = wordsFor("plain");
    return view.rounds.map((round) => ({
      round,
      story: roundStory(round, view, words),
    }));
  }, [view]);
  return (
    <section className="round-stories" aria-labelledby="round-stories-title">
      <h2 id="round-stories-title">{BATTLE.region}</h2>
      <p className="story-lead">{BATTLE.lead}</p>
      <ol className="story-cards">
        {stories.map(({ round, story }) => (
          <Card key={round.number} story={story} round={round} view={view} />
        ))}
      </ol>
    </section>
  );
}
