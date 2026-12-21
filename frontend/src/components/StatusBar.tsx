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
import { PICTURE } from "../copy/picture";
import { useView } from "../copy/view";

const ICONS: Record<Actor, LucideIcon> = {
  system: Radio,
  historian: BookOpen,
  strategist: Compass,
  nemesis: Swords,
  verifier: ShieldCheck,
  done: CircleCheck,
  problem: TriangleAlert,
};

interface Props {
  status: NowStatus;
  chapter: { index: number; total: number; label: string } | null;
  modelWait: boolean;
  paused: boolean;
  pacing: boolean;
  finished: boolean;
  onPause: (paused: boolean) => void;
  onSkip: () => void;
  onReplay: (() => void) | null;
}

// One slim line: who is acting, what they are doing, and the controls. The story itself is seen
// in the Arena scene, so this bar carries no ribbon and no explanatory sentence.
export function StatusBar({
  status,
  chapter,
  modelWait,
  paused,
  pacing,
  finished,
  onPause,
  onSkip,
  onReplay,
}: Props) {
  const view = useView();
  const words = PICTURE[view].status;
  const label = words.actors[status.actor];
  const Icon = ICONS[status.actor];
  const part = view === "plain" ? "Part" : "Chapter";

  return (
    <section
      className="status"
      aria-label={words.region}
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
              {words.waiting}
            </span>
          )}
          <span className="sr-only">
            {chapter && `${part} ${chapter.index + 1} of ${chapter.total}. `}
            {status.detail} {status.place} {status.outcome?.text}
          </span>
        </div>
        <div className="status-controls">
          {pacing && (
            <>
              <button
                className="secondary compact"
                onClick={() => onPause(!paused)}
                title={paused ? words.resume : words.pause}
              >
                {paused ? (
                  <Play size={15} aria-hidden="true" />
                ) : (
                  <Pause size={15} aria-hidden="true" />
                )}
                <span className="btn-text">
                  {paused ? words.resume : words.pause}
                </span>
              </button>
              <button
                className="secondary compact"
                onClick={onSkip}
                title={words.skip}
              >
                <SkipForward size={15} aria-hidden="true" />
                <span className="btn-text">{words.skip}</span>
              </button>
            </>
          )}
          {finished && onReplay && (
            <button
              className="secondary compact"
              onClick={onReplay}
              title={words.replay}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span className="btn-text">{words.replay}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
