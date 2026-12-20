import {
  ArrowRight,
  CircleCheck,
  CircleX,
  Clock,
  FlaskConical,
  Plus,
} from "lucide-react";
import { createElement, useState, type ReactNode } from "react";
import {
  addedCountermeasures,
  evidenceStats,
  swarmState,
  traceSteps,
  violationsOf,
} from "../lib/explain";
import { countermeasureLabel, failureClassLabel } from "../lib/labels";
import type { RoundView, TestRow } from "../lib/runView";
import type { Decision, TestResult } from "../types";

export function Section({
  level,
  title,
  icon,
  children,
}: {
  level: 3 | 4;
  title: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="detail-section">
      {createElement(`h${level}`, { className: "detail-title" }, icon, title)}
      {children}
    </section>
  );
}

export function Verdict({ result }: { result: TestResult | null }) {
  if (!result)
    return (
      <span className="verdict run">
        <Clock size={14} aria-hidden="true" />
        Executing
      </span>
    );
  return result.passed ? (
    <span className="verdict pass">
      <CircleCheck size={14} aria-hidden="true" />
      Pass
    </span>
  ) : (
    <span className="verdict fail">
      <CircleX size={14} aria-hidden="true" />
      Fail
    </span>
  );
}

function Violations({ result, level }: { result: TestResult; level: 3 | 4 }) {
  const clauses = violationsOf(result);
  if (!clauses.length) return null;
  return (
    <Section
      level={level}
      title="Why it failed"
      icon={<CircleX size={16} aria-hidden="true" className="rose-text" />}
    >
      <p className="invariant">
        The invariant that must hold: <b>{result.invariant}</b>
      </p>
      <ul className="violations">
        {clauses.map((clause) => (
          <li key={clause}>
            <CircleX size={15} aria-hidden="true" />
            <span>{clause}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function StatTiles({
  before,
  after,
  level,
}: {
  before: TestResult;
  after: TestResult | null;
  level: 3 | 4;
}) {
  const stats = evidenceStats(before, after);
  if (!stats.length) return null;
  return (
    <Section level={level} title="The numbers that matter">
      <dl className="stats">
        {stats.map((stat) => (
          <div className="stat" key={stat.key}>
            <dt>{stat.label}</dt>
            <dd>
              <span className={before.passed ? "good" : "bad"}>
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
    </Section>
  );
}

function TraceTimeline({
  trace,
  level,
  limit = 5,
}: {
  trace: string[];
  level: 3 | 4;
  limit?: number;
}) {
  const [all, setAll] = useState(false);
  const steps = traceSteps(trace);
  if (!steps.length) return null;
  const shown = all ? steps : steps.slice(0, limit);
  return (
    <Section level={level} title="What happened, step by step">
      <ol className="timeline" aria-label="Simulated event trace">
        {shown.map((step, index) => (
          <li key={index}>
            <span className="timeline-at">{step.at ?? "·"}</span>
            <span>
              {step.text}
              {step.count > 1 && <b className="times"> ×{step.count}</b>}
            </span>
          </li>
        ))}
      </ol>
      <p className="field-help">Times are on the simulation’s own clock.</p>
      {steps.length > limit && (
        <button className="link-button" onClick={() => setAll(!all)}>
          {all ? "Show fewer steps" : `Show all ${steps.length} steps`}
        </button>
      )}
    </Section>
  );
}

function BeforeAfter({
  round,
  row,
  level,
}: {
  round: RoundView;
  row: TestRow;
  level: 3 | 4;
}) {
  const { result: before, rerun: after } = row;
  if (!before || before.passed) return null;
  const added = addedCountermeasures(before, after);
  const left = violationsOf(after ?? before).length;
  return (
    <Section level={level} title="Before and after the fix">
      <div className="beforeafter">
        <div className="ba before">
          <span className="ba-label">Before · plan v{round.planVersion}</span>
          <Verdict result={before} />
          <p>
            {violationsOf(before).length} invariant{" "}
            {violationsOf(before).length === 1 ? "clause" : "clauses"} violated
          </p>
        </div>
        <ArrowRight size={18} aria-hidden="true" className="ba-arrow" />
        <div className="ba after">
          <span className="ba-label">
            After · plan v{round.planVersion + 1}
          </span>
          <Verdict result={after} />
          <p>
            {after
              ? after.passed
                ? "Re-run with the same seed: every clause holds"
                : `${left} ${left === 1 ? "clause" : "clauses"} still violated`
              : "Waiting for the Verifier to re-run it"}
          </p>
        </div>
      </div>
      {added.length > 0 && (
        <div className="added-block">
          <span className="ba-label">
            Countermeasures added by the Strategist
          </span>
          <div className="chips">
            {added.map((id) => (
              <span className="chip added" key={id}>
                <Plus size={13} aria-hidden="true" />
                {countermeasureLabel(id)}
              </span>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

export function Consequences({
  round,
  request,
}: {
  round: RoundView;
  request: Decision;
}) {
  const state = swarmState(request, round);
  if (state === "none" || state === "pending") return null;
  const stakeholders = round.consequences.flatMap((item) => item.stakeholders);
  return (
    <aside
      className={`hypothesis${state === "shown" ? "" : " empty-note"}`}
      aria-label="Hypothetical consequences"
    >
      <span className="eyebrow">
        <FlaskConical size={14} aria-hidden="true" />
        Swarm · hypothetical, not measured
      </span>
      {state === "shown" ? (
        <ul>
          {stakeholders.map((person, index) => (
            <li key={index}>
              <b>{person.stakeholder}:</b> {person.consequence}
            </li>
          ))}
        </ul>
      ) : state === "off" ? (
        <p>
          Swarm narration was off for this run, so no stakeholder consequences
          were written. Skipping it saves model requests.
        </p>
      ) : (
        <p>No hypothetical consequences were produced for this failure.</p>
      )}
    </aside>
  );
}

// Deterministic clean-ups the server applied to a model's output, kept visible, never hidden.
export function Adjustments({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <p className="adjustments">
      <span>Automatic clean-up:</span> {notes.join(" · ")}
    </p>
  );
}

export function TestDetails({
  round,
  row,
  level,
  stats = true,
  assumed = [],
}: {
  round: RoundView;
  row: TestRow;
  level: 3 | 4;
  stats?: boolean;
  // The numbers of the visitor's own case this test was executed under, in words ("12 at once").
  assumed?: string[];
}) {
  const { result } = row;
  if (!result)
    return (
      <p className="executing">
        The Verifier is executing this test against plan v{round.planVersion}.
        The verdict appears here as soon as it is computed.
      </p>
    );
  return (
    <>
      {assumed.length > 0 && (
        <p className="case-assumed">Run at {assumed.join(", ")}.</p>
      )}
      {result.passed ? (
        <p className="held">
          <CircleCheck size={16} aria-hidden="true" className="emerald-text" />
          Every invariant clause held: <b>{result.invariant}</b>
        </p>
      ) : (
        <Violations result={result} level={level} />
      )}
      {stats && <StatTiles before={result} after={row.rerun} level={level} />}
      <BeforeAfter round={round} row={row} level={level} />
      <TraceTimeline trace={result.trace} level={level} />
    </>
  );
}

export function TestHeader({ row }: { row: TestRow }) {
  return (
    <>
      <Verdict result={row.result} />
      <span className="test-id">{row.testId}</span>
      {row.result && (
        <span className="muted-text">
          {failureClassLabel(row.result.failure_class)} · seed {row.result.seed}
        </span>
      )}
    </>
  );
}
