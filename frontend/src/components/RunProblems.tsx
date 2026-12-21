import {
  Hourglass,
  Play,
  RefreshCw,
  TriangleAlert,
  WifiOff,
} from "lucide-react";
import { useState } from "react";
import { RUN_PROBLEMS } from "../copy/errors";
import { useView } from "../copy/view";
import { describeRunError } from "../lib/errors";
import { pauseDetail } from "../lib/narrative";
import { limitCopy } from "../lib/providers";
import type { RunView } from "../lib/runView";

interface Props {
  view: RunView | null;
  // The live stream dropped; the run itself is saved on the server.
  lost: boolean;
  // Only a live run has a backend to resume it on; a recording or the static page does not.
  canResume: boolean;
  onReconnect: () => void;
  // Resolves to why the backend refused, or null once the run is going again.
  onResume: () => Promise<string | null>;
  onRecorded: () => void;
}

interface StoppedProps {
  view: RunView;
  canResume: boolean;
  onResume: () => Promise<string | null>;
  onRecorded: () => void;
}

function Stopped({ view, canResume, onResume, onRecorded }: StoppedProps) {
  const plain = useView() === "plain";
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const failed = view.phase === "failed";
  const paused = view.phase === "interrupted" ? view.paused : null;

  const resume = async () => {
    setBusy(true);
    setRefusal(await onResume());
    setBusy(false);
  };

  return (
    <div
      className={paused ? "alert info" : "alert"}
      role={paused ? undefined : "alert"}
    >
      {paused ? (
        <Hourglass size={18} aria-hidden="true" />
      ) : (
        <TriangleAlert size={18} aria-hidden="true" />
      )}
      <div>
        <strong>
          {failed
            ? RUN_PROBLEMS.failed
            : paused
              ? limitCopy(view.source).pausedTitle
              : RUN_PROBLEMS.interrupted}
        </strong>
        <p>
          {paused
            ? pauseDetail(paused, view.source)
            : plain
              ? RUN_PROBLEMS.evidence
              : "Evidence executed before the stop is still shown and still valid. Nothing from an unfinished run is stored as a lesson."}
        </p>
        {refusal && <p role="status">{refusal}</p>}
        <div className="alert-actions">
          {!failed && canResume && (
            <button className="compact" disabled={busy} onClick={resume}>
              <Play size={14} aria-hidden="true" />
              {plain ? RUN_PROBLEMS.resume : "Resume"}
            </button>
          )}
          <button className="secondary compact" onClick={onRecorded}>
            {plain ? RUN_PROBLEMS.example : "Watch the recorded demo"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function RunProblems({
  view,
  lost,
  canResume,
  onReconnect,
  onResume,
  onRecorded,
}: Props) {
  const plain = useView() === "plain";
  const stopped = view && ["failed", "interrupted"].includes(view.phase);
  return (
    <>
      {view && lost && (
        <div className="alert" role="alert">
          <WifiOff size={18} aria-hidden="true" />
          <div>
            <strong>
              {plain
                ? RUN_PROBLEMS.lostTitle
                : "The connection to the backend was lost"}
            </strong>
            <p>
              {plain
                ? RUN_PROBLEMS.lostText
                : "The run is saved on the server. Reconnect to keep following it."}
            </p>
            <div className="alert-actions">
              <button className="secondary compact" onClick={onReconnect}>
                <RefreshCw size={14} aria-hidden="true" />
                {RUN_PROBLEMS.reconnect}
              </button>
            </div>
          </div>
        </div>
      )}
      {view?.errors.map((message) => {
        const friendly = describeRunError(message, view.source);
        return (
          <div className="alert" role="alert" key={message}>
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <strong>{friendly.title}</strong>
              <p>
                {friendly.message} {friendly.hint}
              </p>
            </div>
          </div>
        );
      })}
      {stopped && (
        <Stopped
          key={view.id}
          view={view}
          canResume={canResume}
          onResume={onResume}
          onRecorded={onRecorded}
        />
      )}
    </>
  );
}
