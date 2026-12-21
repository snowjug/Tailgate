import { ExternalLink, FlaskConical } from "lucide-react";
import { useId } from "react";
import { EMPTY, LAB } from "../../copy/lab";
import { fill } from "../../copy/template";
import { ABOUT_URL } from "../../lib/lab/about";
import type { Running } from "../../types";

// What the Plain Lab says when no test has been published yet: what this page is for, that nothing
// has been made up, and where to read about the tests. A test that is being measured right now is
// said, with how many of its tries are done; the server's own reason is a technical detail.
export function Empty({
  reason,
  running,
}: {
  reason: string | null;
  running: Running | null;
}) {
  const heading = useId();
  return (
    <section
      className="lab-empty-card glass"
      aria-labelledby={heading}
      data-testid="lab-empty"
    >
      <FlaskConical size={32} aria-hidden="true" />
      <div>
        <h2 id={heading}>{LAB.plain.empty}</h2>
        <p>{EMPTY.what}</p>
        <p>{EMPTY.how}</p>
        <p>{EMPTY.nothing}</p>
        {running && (
          <p>
            {fill(running.status === "paused" ? EMPTY.paused : EMPTY.running, {
              done: running.pairs_done,
              planned: running.repetitions,
            })}
          </p>
        )}
        <a
          className="secondary"
          href={ABOUT_URL}
          target="_blank"
          rel="noreferrer"
        >
          {EMPTY.link}
          <ExternalLink size={16} aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {reason && (
          <details className="empty-technical" data-technical="true">
            <summary>{EMPTY.technicalSummary}</summary>
            <p>{reason}</p>
          </details>
        )}
      </div>
    </section>
  );
}
