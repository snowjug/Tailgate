import {
  ChevronsRight,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { PICTURE } from "../../copy/picture";
import { useView } from "../../copy/view";
import { filled, type Frame } from "../../lib/frames";
import { SPEEDS } from "../../lib/session";

export interface ControlsProps {
  total: number;
  revealed: number;
  paused: boolean;
  finished: boolean;
  speed: number;
  // The rounds of the run, drawn as a film strip under the scrubber.
  frames: Frame[];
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
// The film strip under it has a frame per round, rose where the Verifier found a failure and
// emerald where the re-run after the revision passed, so the loop can be seen before it is played.
export function Controls({
  total,
  revealed,
  paused,
  finished,
  speed,
  frames,
  valueText,
  onSeek,
  onPause,
  onSpeed,
  onSkip,
  onReplay,
}: ControlsProps) {
  const words = PICTURE[useView()].controls;
  const strip: Frame[] = frames.length
    ? frames
    : [
        {
          part: "opening",
          round: null,
          start: 0,
          end: Math.max(total, 1),
          found: "pending",
          after: null,
          split: 1,
        },
      ];
  return (
    <div className="controls" role="group" aria-label={words.group}>
      <div className="transport">
        <button
          className="icon-button"
          onClick={() => onSeek(revealed - 1)}
          disabled={revealed <= 0}
          aria-label={words.back}
          title={words.backTitle}
        >
          <SkipBack size={18} aria-hidden="true" />
        </button>
        {finished ? (
          <button
            className="icon-button primary"
            onClick={onReplay}
            aria-label={words.replay}
            title={words.replay}
          >
            <RotateCcw size={20} aria-hidden="true" />
          </button>
        ) : (
          <button
            className="icon-button primary"
            onClick={() => onPause(!paused)}
            aria-label={paused ? words.play : words.pause}
            title={paused ? words.playTitle : words.pauseTitle}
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
          aria-label={words.next}
          title={words.nextTitle}
        >
          <SkipForward size={18} aria-hidden="true" />
        </button>
        {!finished && (
          <button
            className="icon-button"
            onClick={onSkip}
            aria-label={words.skip}
            title={words.skip}
          >
            <ChevronsRight size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="scrub">
        <div className="frames" aria-hidden="true">
          {strip.map((frame) => (
            <i
              key={`${frame.part}-${frame.start}`}
              className="frame"
              data-part={frame.part}
              data-found={frame.found}
              data-after={frame.after ?? "none"}
              style={
                {
                  flexGrow: Math.max(frame.end - frame.start, 1),
                  "--split": `${frame.split * 100}%`,
                  "--fill": `${filled(frame, revealed) * 100}%`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(total, 1)}
          step={1}
          value={Math.min(revealed, Math.max(total, 1))}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label={words.scrub}
          aria-valuetext={valueText}
        />
      </div>

      <div className="speeds" role="group" aria-label={words.speed}>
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
