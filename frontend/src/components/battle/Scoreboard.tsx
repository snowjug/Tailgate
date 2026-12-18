import {
  BookOpen,
  CircleCheck,
  CircleX,
  ShieldAlert,
  Swords,
} from "lucide-react";
import { crossDomainLessons, lessonReuse } from "../../lib/lessons";
import { domainLabel } from "../../lib/labels";
import { provenancesOf, realDetail } from "../../lib/provenance";
import type { RunView } from "../../lib/runView";
import { Badge } from "../Badge";
import { Count } from "../Count";
import { MemoryState } from "../memory/MemoryState";

// The run at a glance: three numerals, the final regression as a row of verdict marks, and the
// honest limits as one badge whose tooltip carries the sentence.
export function Scoreboard({
  view,
  origin,
}: {
  view: RunView;
  origin: "recorded" | "live";
}) {
  const done = view.phase === "completed";
  const regression = view.finalRegression;
  const passing = regression.filter((result) => result.passed).length;
  const proved = view.rounds
    .flatMap((round) => round.tests)
    .filter((row) => row.result && !row.result.passed).length;
  const unresolved = view.report?.unresolved ?? [];
  const reuse = lessonReuse(view);
  const reused = reuse.filter((entry) => entry.matches.length).length;
  const origins = [
    ...new Set(
      crossDomainLessons(view).map((lesson) => domainLabel(lesson.domain)),
    ),
  ];
  const scope =
    view.report?.scope ??
    "A synthetic deterministic system, not a production safety guarantee.";
  const untested = view.report?.untested ?? [];
  return (
    <aside className="scoreboard glass" aria-label="Scoreboard" tabIndex={0}>
      <div className="score-numerals">
        <span
          className="score"
          data-tone="emerald"
          title="Tests passing at the end"
        >
          <CircleCheck size={20} aria-hidden="true" />
          <Count value={passing} className="numeral-sm" />
          <i>/{regression.length || "·"}</i>
          <span className="sr-only">passing in the final regression</span>
        </span>
        <span
          className="score"
          data-tone="rose"
          title="Failures the Verifier proved"
        >
          <Swords size={20} aria-hidden="true" />
          <Count value={proved} className="numeral-sm" />
          <span className="sr-only">failures proved</span>
        </span>
        {view.request.memory && (
          <span
            className="score"
            data-tone="violet"
            title="Lessons stored in Hindsight"
          >
            <BookOpen size={20} aria-hidden="true" />
            <Count value={view.retained.length} className="numeral-sm" />
            <span className="sr-only">lessons stored</span>
          </span>
        )}
      </div>

      <ul className="final" aria-label="Final regression" tabIndex={0}>
        {regression.length === 0 && (
          <li className="final-empty" title="Nothing re-executed yet">
            ·
          </li>
        )}
        {regression.map((result) => (
          <li
            key={result.test_id}
            data-ok={result.passed}
            title={`${result.test_id}: ${result.passed ? "pass" : "fail"}`}
          >
            {result.passed ? (
              <CircleCheck size={16} aria-hidden="true" />
            ) : (
              <CircleX size={16} aria-hidden="true" />
            )}
            <span className="mono">{result.test_id}</span>
            <span className="sr-only">{result.passed ? "pass" : "fail"}</span>
          </li>
        ))}
      </ul>

      <div className="score-badges">
        <MemoryState view={view} origin={origin} />
        {origins.length > 0 && (
          <span
            className="chip violet"
            title={`Recalled from ${origins.join(", ")}; ${reused} of ${reuse.length} failure classes were executed again here.`}
          >
            <BookOpen size={14} aria-hidden="true" />
            {origins.join(", ")} · {reused}/{reuse.length}
          </span>
        )}
        {unresolved.length > 0 && (
          <span className="chip rose" title={unresolved.join(", ")}>
            <ShieldAlert size={14} aria-hidden="true" />
            {unresolved.length} unresolved
          </span>
        )}
        <span
          className="chip"
          title={
            untested.length
              ? `${scope} Never executed: ${untested.join(", ")}.`
              : scope
          }
        >
          <ShieldAlert size={14} aria-hidden="true" />
          Not a guarantee
          <span className="sr-only">
            . {scope}
            {done ? "" : " The report is final once the run completes."}
          </span>
        </span>
        {provenancesOf(origin, view.source).map((kind) => (
          <Badge
            key={kind}
            kind={kind}
            detail={kind === "real" ? realDetail(view) : undefined}
          />
        ))}
      </div>
    </aside>
  );
}
