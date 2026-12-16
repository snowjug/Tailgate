import { Hourglass, Pause, Radio } from "lucide-react";
import { describeRunning } from "../lib/evidence";
import type { Running } from "../types";

// A real benchmark can run for hours on the free tier. A rate-limit wait is normal progress.
export function RunningCard({
  running,
  now,
}: {
  running: Running;
  now: number;
}) {
  const view = describeRunning(running, now);
  return (
    <section
      className={`panel running-card${view.paused ? " paused" : ""}`}
      aria-labelledby="running-title"
    >
      <div className="running-head">
        <span className="state-icon" aria-hidden="true">
          {view.paused ? <Pause size={20} /> : <Radio size={20} />}
        </span>
        <div>
          <h2 id="running-title">{view.title}</h2>
          <p role="status" aria-live="polite">
            <b>{view.progress}</b> · {view.requests}
          </p>
        </div>
        {view.saved && <span className="running-saved">{view.saved}</span>}
      </div>
      <div
        className="steps"
        role="progressbar"
        aria-label="Paired repetitions measured"
        aria-valuemin={0}
        aria-valuemax={view.total}
        aria-valuenow={view.done}
        aria-valuetext={view.progress}
      >
        {Array.from({ length: view.total }, (_, index) => (
          <span
            key={index}
            className={
              index < view.done
                ? "step done"
                : index === view.done && !view.paused
                  ? "step active"
                  : "step"
            }
          />
        ))}
      </div>
      {view.waiting && (
        <p className="running-wait">
          <Hourglass size={16} aria-hidden="true" />
          <span>
            <b>Waiting, which is normal on the free tier:</b> {view.waiting}
          </span>
        </p>
      )}
      {view.paused ? (
        <p className="field-help">
          The benchmark was interrupted. Its saved progress is kept; running the
          same benchmark command again (make bench) continues where it stopped.
        </p>
      ) : (
        <p className="field-help">
          The numbers appear below when every repetition is done and the server
          has validated the records. Raw records are written to{" "}
          <code>{view.folder}</code> as they finish.
        </p>
      )}
    </section>
  );
}
