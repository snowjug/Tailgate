import {
  ChevronsRight,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { SPEEDS } from "../../lib/session";

export interface ControlsProps {
  total: number;
  revealed: number;
  paused: boolean;
  finished: boolean;
  speed: number;
  // Event positions where a round starts, drawn as ticks on the scrubber.
  marks: number[];
  valueText: string;
  onSeek: (position: number) => void;
  onPause: (paused: boolean) => void;
  onSpeed: (speed: number) => void;
  onSkip: () => void;
  onReplay: () => void;
}

const speedLabel = (speed: number) => (speed === 0.5 ? "½×" : `${speed}×`);

// Play, pause, step, scrub and speed. Space plays or pauses, the arrow keys step one event,
// Home and End jump to the ends; the scrubber is a real range input, so it is keyboard native.
export function Controls({
  total,
  revealed,
  paused,
  finished,
  speed,
  marks,
  valueText,
  onSeek,
  onPause,
  onSpeed,
  onSkip,
  onReplay,
}: ControlsProps) {
  return (
    <div className="controls glass" role="group" aria-label="Playback">
      <button
        className="icon-button"
        onClick={() => onSeek(revealed - 1)}
        disabled={revealed <= 0}
        aria-label="Step back"
        title="Step back (←)"
      >
        <SkipBack size={18} aria-hidden="true" />
      </button>
      {finished ? (
        <button
          className="icon-button primary"
          onClick={onReplay}
          aria-label="Replay"
          title="Replay"
        >
          <RotateCcw size={20} aria-hidden="true" />
        </button>
      ) : (
        <button
          className="icon-button primary"
          onClick={() => onPause(!paused)}
          aria-label={paused ? "Play" : "Pause"}
          title={paused ? "Play (Space)" : "Pause (Space)"}
          aria-pressed={!paused}
        >
          {paused ? (
            <Play size={20} aria-hidden="true" />
          ) : (
            <Pause size={20} aria-hidden="true" />
          )}
        </button>
      )}
      <button
        className="icon-button"
        onClick={() => onSeek(revealed + 1)}
        disabled={revealed >= total}
        aria-label="Step forward"
        title="Step forward (→)"
      >
        <SkipForward size={18} aria-hidden="true" />
      </button>
      {!finished && (
        <button
          className="icon-button"
          onClick={onSkip}
          aria-label="Skip to result"
          title="Skip to result"
        >
          <ChevronsRight size={18} aria-hidden="true" />
        </button>
      )}

      <div className="scrub">
        <input
          type="range"
          min={0}
          max={Math.max(total, 1)}
          step={1}
          value={Math.min(revealed, Math.max(total, 1))}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label="Scrub through the run"
          aria-valuetext={valueText}
          style={
            {
              "--progress": `${total ? (revealed / total) * 100 : 0}%`,
            } as React.CSSProperties
          }
        />
        <span className="marks" aria-hidden="true">
          {marks.map((position) => (
            <i
              key={position}
              style={{ left: `${total ? (position / total) * 100 : 0}%` }}
            />
          ))}
        </span>
      </div>

      <div className="speeds" role="group" aria-label="Speed">
        {SPEEDS.map((value) => (
          <button
            key={value}
            className="speed"
            aria-pressed={speed === value}
            onClick={() => onSpeed(value)}
            title={`${speedLabel(value)} speed`}
          >
            {speedLabel(value)}
          </button>
        ))}
      </div>
    </div>
  );
}
