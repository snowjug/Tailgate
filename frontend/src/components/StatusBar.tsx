import {
  BookOpen,
  CircleCheck,
  Clock,
  Compass,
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
import type { Actor, NowStatus } from "../lib/narrative";

const ACTORS: Record<Actor, { label: string; icon: LucideIcon }> = {
  system: { label: "Tailgate", icon: Radio },
  historian: { label: "Historian", icon: BookOpen },
  strategist: { label: "Strategist", icon: Compass },
  nemesis: { label: "Nemesis", icon: Swords },
  verifier: { label: "Verifier", icon: ShieldCheck },
  done: { label: "Complete", icon: CircleCheck },
  problem: { label: "Problem", icon: TriangleAlert },
};

interface Props {
  status: NowStatus;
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

// One slim line: who is acting, what they are doing, and the controls. The story itself is seen
// in the Arena scene, so this bar carries no ribbon and no explanatory sentence.
export function StatusBar({
  status,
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
          {modelWait && !paused && (
            <span className="status-wait">
              <Clock size={13} aria-hidden="true" />
              Waiting for the model
            </span>
          )}
          <span className="sr-only">
            {chapter && `Chapter ${chapter.index + 1} of ${chapter.total}. `}
            {status.detail} {status.place} {status.outcome?.text}
          </span>
        </div>
        <div className="status-controls">
          {idle && (
            <button className="primary compact" onClick={onStart}>
              <Play size={15} aria-hidden="true" />
              Recorded demo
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
              <span className="btn-text">Replay</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
