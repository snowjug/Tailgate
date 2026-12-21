import { FlaskConical, RefreshCw, Scale, TriangleAlert } from "lucide-react";
import { useId } from "react";
import { ANSWER } from "../../copy/lab";
import { fill } from "../../copy/template";
import { useView } from "../../copy/view";
import { isIncomplete } from "../../lib/evidence";
import { answerOf } from "../../lib/lab/answer";
import type { BenchmarkEntry } from "../../types";
import { OUTCOME_ICON } from "./icons";
import { StateBadge } from "./StateBadge";

// A record that failed its check cannot answer anything: say what happened, that nothing was lost,
// and offer the one next step as a button.
function Invalid({
  entry,
  onOther,
  onRetry,
  busy,
}: {
  entry: BenchmarkEntry;
  onOther: (() => void) | null;
  onRetry: () => void;
  busy: boolean;
}) {
  return (
    <div className="answer-invalid">
      <TriangleAlert size={22} aria-hidden="true" />
      <div>
        <p className="answer-lead">
          <strong>{ANSWER.invalid.title}</strong> {ANSWER.invalid.what}
        </p>
        <p>{ANSWER.invalid.lost}</p>
        <div className="answer-actions">
          <button
            type="button"
            className="secondary"
            aria-busy={onOther ? undefined : busy}
            onClick={onOther ?? onRetry}
          >
            {!onOther && (
              <RefreshCw
                size={16}
                className={busy ? "spin" : undefined}
                aria-hidden="true"
              />
            )}
            {onOther ? ANSWER.invalid.other : ANSWER.invalid.retry}
          </button>
        </div>
        {entry.reason && (
          <details className="answer-technical" data-technical="true">
            <summary>{ANSWER.invalid.technicalSummary}</summary>
            <p>{entry.reason}</p>
          </details>
        )}
      </div>
    </div>
  );
}

// The short answer, first on the page of the Plain Lab: does Memory help? It says how many times the
// test was run, the honest answer in the server's own counts, and that this is a small test. Nothing
// here is more than the outcomes the server computed; the server's own headline is kept, word for
// word, under "How is this worked out?" as a technical detail. The Technical view keeps today's
// screen and has no such card.
export function Answer({
  entry,
  name,
  live,
  onOther,
  onRetry,
  busy,
}: {
  entry: BenchmarkEntry;
  // This benchmark's plain name, in lower case: "the third round of tests".
  name: string | null;
  // Whether the server is measuring this benchmark right now, or has paused it.
  live: "running" | "paused" | null;
  // The newest benchmark that passed its check, when this one did not.
  onOther: (() => void) | null;
  onRetry: () => void;
  busy: boolean;
}) {
  const view = useView();
  const heading = useId();
  if (view !== "plain") return null;
  const answer = answerOf(entry);
  const { analysis, manifest } = entry;
  const unfinished = isIncomplete(entry.state);
  return (
    <section
      className="lab-answer glass"
      aria-labelledby={heading}
      data-testid="lab-answer"
      data-state={answer?.state ?? "invalid"}
    >
      <header className="answer-head">
        <Scale size={28} aria-hidden="true" />
        <h2 id={heading}>{ANSWER.heading}</h2>
        {unfinished && manifest && (
          <StateBadge
            state={entry.state}
            pairs={analysis?.pairs ?? 0}
            target={analysis?.target ?? manifest.request.repetitions}
            live={live !== null}
            liveStatus={live}
            word
          />
        )}
      </header>
      {answer === null ? (
        <Invalid
          entry={entry}
          onOther={onOther}
          onRetry={onRetry}
          busy={busy}
        />
      ) : (
        <>
          <div className="answer-main">
            <div className="answer-text">
              {answer.state === "waiting" ? (
                <p className="answer-lead">{answer.tested}</p>
              ) : (
                <>
                  <p className="answer-lead">
                    {answer.tested} <strong>{answer.honest}</strong>
                  </p>
                  {answer.breakdown && (
                    <p className="answer-breakdown">{answer.breakdown}</p>
                  )}
                </>
              )}
              <p className="answer-limit">
                <FlaskConical size={18} aria-hidden="true" />
                <span>{answer.limit}</span>
              </p>
              {name && (
                <p className="answer-from">{fill(ANSWER.showing, { name })}</p>
              )}
            </div>
            {answer.counts.length > 0 && (
              <ul className="answer-counts" aria-hidden="true">
                {answer.counts.map(({ outcome, count, label }) => {
                  const Mark = OUTCOME_ICON[outcome];
                  return (
                    <li key={outcome} data-outcome={outcome}>
                      <Mark size={16} aria-hidden="true" />
                      <b>{count}</b> {label}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <details className="answer-how">
            <summary>{ANSWER.how.summary}</summary>
            <div className="answer-how-body">
              <p>
                {ANSWER.how.same} {ANSWER.how.compare} {ANSWER.how.outcomes}
              </p>
              {analysis && (
                <details className="answer-technical" data-technical="true">
                  <summary>{ANSWER.how.technicalSummary}</summary>
                  <p>
                    <strong>{analysis.verdict.headline}</strong>.{" "}
                    {analysis.verdict.detail}.
                  </p>
                </details>
              )}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
