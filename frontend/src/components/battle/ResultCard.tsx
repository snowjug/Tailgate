import {
  ArrowRight,
  ChevronDown,
  CircleCheck,
  CircleX,
  Loader,
} from "lucide-react";
import { evidenceStats } from "../../lib/explain";
import { failureClassLabel } from "../../lib/labels";
import type { RoundView, TestRow } from "../../lib/runView";
import { classOfTest, glyphIconOf } from "../../lib/scene";
import { TestDetails } from "../Evidence";
import { GLYPH_ICON } from "../hero/glyphs";

type CardState = "running" | "held" | "failed" | "fixed" | "unresolved";

const WORD: Record<CardState, string> = {
  running: "Running",
  held: "Held",
  failed: "Failed",
  fixed: "Failed, then fixed",
  unresolved: "Failed, still failing",
};

function stateOf(row: TestRow): CardState {
  const { result, rerun } = row;
  if (!result) return "running";
  if (result.passed) return "held";
  if (!rerun) return "failed";
  return rerun.passed ? "fixed" : "unresolved";
}

function Mark({ ok }: { ok: boolean }) {
  return ok ? (
    <CircleCheck size={18} aria-hidden="true" className="ok" />
  ) : (
    <CircleX size={18} aria-hidden="true" className="bad" />
  );
}

// One executed test: its verdict as icons (before, then after the fix), the few numbers that tell
// why, and everything else behind Details.
export function ResultCard({ round, row }: { round: RoundView; row: TestRow }) {
  const { result, rerun } = row;
  const state = stateOf(row);
  const failureClass = result?.failure_class ?? classOfTest(row.testId);
  const Glyph = GLYPH_ICON[glyphIconOf(failureClass)];
  const stats = result ? evidenceStats(result, rerun, 3) : [];
  return (
    <article className="result-card" data-state={state}>
      <header>
        <h3>
          <span className="verdict-marks">
            {state === "running" ? (
              <Loader size={18} aria-hidden="true" className="spin" />
            ) : (
              <>
                <Mark ok={result?.passed ?? false} />
                {rerun && (
                  <>
                    <ArrowRight size={14} aria-hidden="true" />
                    <Mark ok={rerun.passed} />
                  </>
                )}
              </>
            )}
          </span>
          <span className="mono test-id-text">{row.testId}</span>
          <span className="sr-only">. {WORD[state]}</span>
        </h3>
        <span
          className="class-glyph"
          title={failureClass ? failureClassLabel(failureClass) : undefined}
        >
          <Glyph size={16} aria-hidden="true" />
        </span>
      </header>
      {stats.length > 0 && (
        <dl className="tiles">
          {stats.map((stat) => (
            <div className="tile" key={stat.key} title={stat.label}>
              <dt>{stat.label}</dt>
              <dd>
                <span className={result?.passed ? "good" : "bad"}>
                  <span className="sr-only">Measured: </span>
                  {stat.before}
                </span>
                {stat.after !== null && stat.changed && (
                  <>
                    <ArrowRight size={14} aria-hidden="true" />
                    <span className="good">
                      <span className="sr-only">After the fix: </span>
                      {stat.after}
                    </span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <details className="fold">
        <summary>
          <span>Details</span>
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <div className="fold-body">
          <TestDetails round={round} row={row} level={4} stats={false} />
        </div>
      </details>
    </article>
  );
}
