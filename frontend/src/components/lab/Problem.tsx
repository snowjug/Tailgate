import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { PROBLEM, type ProblemKind } from "../../copy/lab";
import { useView } from "../../copy/view";
import type { FriendlyError } from "../../lib/errors";
import { Tip } from "./Tip";

// A problem in the Lab. The Technical view shows the server's own words and an icon to try again. The
// Plain view says what happened, whether anything was lost, and puts the one next step in a button
// that names it; the server's own words move into the technical details.
export function Problem({
  error,
  busy,
  kind,
  kept,
  onRetry,
}: {
  error: FriendlyError;
  busy: boolean;
  kind: ProblemKind;
  // Results were loaded before this check failed, and are still on the screen.
  kept: boolean;
  onRetry: () => void;
}) {
  const view = useView();
  const Icon = error.offline ? CloudOff : TriangleAlert;
  if (view === "technical")
    return (
      <div className="lab-problem" role="alert">
        <Icon size={20} aria-hidden="true" />
        <div>
          <strong>{error.title}</strong>
          <span>{error.message}</span>
        </div>
        <Tip text={error.hint}>
          <button
            type="button"
            className="retry"
            aria-label={PROBLEM.retry}
            aria-busy={busy}
            onClick={onRetry}
          >
            <RefreshCw
              size={16}
              className={busy ? "spin" : undefined}
              aria-hidden="true"
            />
          </button>
        </Tip>
      </div>
    );
  const copy = PROBLEM.kinds[kind];
  return (
    <div className="lab-problem" role="alert" data-kind={kind}>
      <Icon size={22} aria-hidden="true" />
      <div className="problem-text">
        <strong>{kept ? copy.keptTitle : copy.title}</strong>
        <span>{kept ? copy.kept : copy.lost}</span>
        <details className="problem-technical" data-technical="true">
          <summary>{PROBLEM.technicalSummary}</summary>
          <p>
            {error.title}. {error.message} {error.hint}
          </p>
        </details>
      </div>
      <button
        type="button"
        className="secondary problem-retry"
        aria-busy={busy}
        onClick={onRetry}
      >
        <RefreshCw
          size={16}
          className={busy ? "spin" : undefined}
          aria-hidden="true"
        />
        {PROBLEM.retry}
      </button>
    </div>
  );
}
