import {
  BookOpen,
  CircleCheck,
  CircleX,
  Clock,
  Compass,
  Info,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Swords,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { Actor, NowStatus, StoryStep } from "../lib/narrative";
import { StoryRibbon } from "./StoryRibbon";

const ACTORS: Record<Actor, { label: string; icon: LucideIcon }> = {
  system: { label: "Tailgate", icon: Radio },
  historian: { label: "Historian", icon: BookOpen },
  strategist: { label: "Strategist", icon: Compass },
  nemesis: { label: "Nemesis", icon: Swords },
  verifier: { label: "Verifier", icon: ShieldCheck },
  done: { label: "Complete", icon: CircleCheck },
  problem: { label: "Problem", icon: TriangleAlert },
};

const OUTCOME_ICON = { good: CircleCheck, bad: CircleX, neutral: Info };

interface Props {
  status: NowStatus;
  steps: StoryStep[];
  chapter: { index: number; total: number; label: string } | null;
  idle: boolean;
  modelWait: boolean;
  paused: boolean;
  pacing: boolean;
  finished: boolean;
  onPause: (paused: boolean) => void;
  onSkip: () => void;
  onReplay: (() => void) | null;
  onStart: () => void;
}

export function StatusBar({
  status,
  steps,
  chapter,
  idle,
  modelWait,
  paused,
  pacing,
  finished,
  onPause,
  onSkip,
  onReplay,
  onStart,
}: Props) {
  const { label, icon: Icon } = ACTORS[status.actor];
  const OutcomeIcon = status.outcome ? OUTCOME_ICON[status.outcome.tone] : null;
  const place = status.place;

  return (
    <section
      className={`status${idle ? " idle" : ""}`}
      aria-label="Simulation status"
      data-actor={status.actor}
    >
      <div className="status-top">
        <span className={`actor-chip ${status.actor}`}>
          <Icon size={16} aria-hidden="true" />
          <span>{label}</span>
          {status.working && !paused && (
            <i className="pulse" aria-hidden="true" />
          )}
        </span>
        <div
          className="status-text"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <strong>
            {paused ? `Paused: ${status.headline}` : status.headline}
          </strong>
          {status.detail && (
            <span className="status-detail">{status.detail}</span>
          )}
          {modelWait && !paused && (
            <span className="status-wait">
              <Clock size={13} aria-hidden="true" />
              Waiting for the model (the free tier may be rate limiting)
            </span>
          )}
          <span className="sr-only">
            {chapter && `Chapter ${chapter.index + 1} of ${chapter.total}. `}
            {status.outcome?.text}
          </span>
        </div>
        <div className="status-controls">
          {idle && (
            <button className="primary compact" onClick={onStart}>
              <Play size={15} aria-hidden="true" />
              Watch the recorded demo
            </button>
          )}
          {pacing && (
            <>
              <button
                className="secondary compact"
                onClick={() => onPause(!paused)}
              >
                {paused ? (
                  <Play size={15} aria-hidden="true" />
                ) : (
                  <Pause size={15} aria-hidden="true" />
                )}
                <span className="btn-text">{paused ? "Resume" : "Pause"}</span>
              </button>
              <button className="secondary compact" onClick={onSkip}>
                <SkipForward size={15} aria-hidden="true" />
                <span className="btn-text">Skip to result</span>
              </button>
            </>
          )}
          {finished && onReplay && (
            <button className="secondary compact" onClick={onReplay}>
              <RotateCcw size={15} aria-hidden="true" />
              <span className="btn-text">Replay the story</span>
            </button>
          )}
        </div>
      </div>
      {!idle && (
        <div className="status-bottom">
          <StoryRibbon steps={steps} variant="compact" />
          {place && <span className="round-chip">{place}</span>}
          {status.outcome && OutcomeIcon && (
            <span
              className={`outcome ${status.outcome.tone}`}
              aria-hidden="true"
              title={status.outcome.text}
            >
              <OutcomeIcon size={15} />
              <span>{status.outcome.text}</span>
            </span>
          )}
        </div>
      )}
    </section>
  );
}
