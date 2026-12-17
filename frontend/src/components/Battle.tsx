import {
  BookOpen,
  CircleCheck,
  CircleX,
  Compass,
  Plus,
  RotateCw,
  ShieldCheck,
  Swords,
} from "lucide-react";
import { countermeasureLabel, domainLabel } from "../lib/labels";
import { crossDomainLessons, lessonReuse } from "../lib/lessons";
import type { RoundView, RunView } from "../lib/runView";
import type { RunSession } from "../session/useRunSession";
import {
  Adjustments,
  Consequences,
  TestDetails,
  TestHeader,
  Verdict,
} from "./Evidence";
import { StateCard } from "./StateCard";

function PlanCard({ round, notes }: { round: RoundView; notes: string[] }) {
  const protections = round.plan.countermeasures;
  const baseline = round.planSource === "baseline";
  const degraded = round.planSource === "degraded";
  return (
    <article className="message strategist">
      <span className="eyebrow cyan-text">
        <Compass size={14} aria-hidden="true" />
        {baseline || degraded ? "Baseline plan" : "Strategist"} · plan v
        {round.planVersion}
      </span>
      <h3>
        {baseline
          ? "The decision as submitted: no model call"
          : round.plan.plan_summary}
      </h3>
      <p>{round.plan.rationale}</p>
      <div className="chips">
        {protections.length ? (
          protections.map((id) => (
            <span className="chip" key={id}>
              {countermeasureLabel(id)}
            </span>
          ))
        ) : (
          <span className="chip">No protections yet</span>
        )}
      </div>
      <Adjustments notes={notes} />
    </article>
  );
}

function ResumeMarker({ after }: { after: number }) {
  return (
    <p className="resume-marker">
      <RotateCw size={14} aria-hidden="true" />
      <b>Run resumed after round {after}.</b> It continued from its saved
      record.
    </p>
  );
}

function RoundSection({ round, view }: { round: RoundView; view: RunView }) {
  const carried = new Set(round.plan.countermeasures);
  const { converged } = view;
  const stoppedEarly =
    converged?.round === round.number && round.number < view.request.max_rounds;
  return (
    <section className="round" aria-labelledby={`round-${round.number}`}>
      <h2 id={`round-${round.number}`} className="round-divider">
        <span>Round {round.number}</span>
        <small>attacking plan v{round.planVersion}</small>
        <i aria-hidden="true" />
      </h2>
      {round.resumedAfter !== null && (
        <ResumeMarker after={round.resumedAfter} />
      )}
      <PlanCard
        round={round}
        notes={round.planVersion === 1 ? view.openingNotes : []}
      />
      <article className="message nemesis">
        <span className="eyebrow rose-text">
          <Swords size={14} aria-hidden="true" />
          Nemesis · challenge
        </span>
        <h3>{round.hypothesis}</h3>
        <p>{round.rationale}</p>
        <div className="chips">
          {round.tests.map((row) => (
            <span className="chip rose" key={row.testId}>
              {row.testId}
            </span>
          ))}
        </div>
        <Adjustments notes={round.attackNotes} />
      </article>
      <div className="verification">
        <span className="eyebrow emerald-text">
          <ShieldCheck size={14} aria-hidden="true" />
          Verifier · executed evidence
        </span>
        {round.tests.map((row) => (
          <article
            key={row.testId}
            className={`test-card ${row.result ? (row.result.passed ? "pass" : "fail") : "run"}`}
          >
            <header className="test-card-head">
              <h3>
                <TestHeader row={row} />
              </h3>
            </header>
            <TestDetails round={round} row={row} level={4} />
          </article>
        ))}
      </div>
      <Consequences round={round} request={view.request} />
      {round.revision && (
        <article className="message strategist">
          <span className="eyebrow cyan-text">
            <Compass size={14} aria-hidden="true" />
            Strategist · countermeasures for plan v{round.planVersion + 1}
          </span>
          <p>{round.revision.rationale}</p>
          <div className="chips">
            {round.revision.countermeasures.map((id) => (
              <span
                className={carried.has(id) ? "chip" : "chip added"}
                key={id}
              >
                {!carried.has(id) && <Plus size={13} aria-hidden="true" />}
                {countermeasureLabel(id)}
              </span>
            ))}
          </div>
          <p className="field-help">
            Highlighted: added in this revision. The others were already in plan
            v{round.planVersion}.
          </p>
          <Adjustments notes={round.revisionNotes} />
        </article>
      )}
      {round.regression && (
        <div className="rerun">
          <span className="eyebrow emerald-text">
            <ShieldCheck size={14} aria-hidden="true" />
            Re-executed against plan v
            {round.revision ? round.planVersion + 1 : round.planVersion}
          </span>
          <ul className="rows">
            {round.regression.map((result) => (
              <li key={result.test_id}>
                <Verdict result={result} />
                <span className="test-id">{result.test_id}</span>
                <span className="muted-text">seed {result.seed}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {converged?.round === round.number && (
        <div className="converged" role="status">
          <CircleCheck size={18} aria-hidden="true" />
          <div>
            <b>
              Converged in round {converged.round}: all {converged.tests}{" "}
              catalog tests ran and pass
            </b>
            <p>
              {stoppedEarly
                ? `The run stopped early: rounds ${converged.round + 1} to ${view.request.max_rounds} were not needed.`
                : "Every catalog test of this domain has now been executed and passes."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function Report({ view }: { view: RunView }) {
  const done = view.phase === "completed";
  const reuse = lessonReuse(view);
  const origins = [
    ...new Set(
      crossDomainLessons(view).map((lesson) => domainLabel(lesson.domain)),
    ),
  ];
  return (
    <aside
      className="panel report-panel"
      aria-label="Decision intelligence report"
      tabIndex={0}
    >
      <span className="eyebrow">Decision intelligence report</span>
      <h2>
        Stronger.
        <br />
        Not invincible.
      </h2>
      <p>
        {view.report?.scope ??
          "The report is assembled when the run completes."}
      </p>
      <section>
        <h3>Final regression</h3>
        {view.finalRegression.length ? (
          <ul className="rows">
            {view.finalRegression.map((result) => (
              <li key={result.test_id}>
                {result.passed ? (
                  <CircleCheck
                    size={16}
                    aria-hidden="true"
                    className="emerald-text"
                  />
                ) : (
                  <CircleX size={16} aria-hidden="true" className="rose-text" />
                )}
                <span className="test-id">{result.test_id}</span>
                <b>{result.passed ? "Pass" : "Fail"}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p>Nothing re-executed yet.</p>
        )}
        {view.converged && (
          <p className="field-help">
            Converged in round {view.converged.round}: all{" "}
            {view.converged.tests} catalog tests ran and pass.
          </p>
        )}
      </section>
      <section>
        <h3>Unresolved risks</h3>
        <p>
          {view.report?.unresolved?.length
            ? view.report.unresolved.join(", ")
            : done
              ? "No failing checks among the scenarios executed."
              : "Not known yet: the run is still executing."}
        </p>
      </section>
      <section>
        <h3>Outside the evidence</h3>
        <p>
          {view.report?.untested?.length
            ? `Never executed: ${view.report.untested.join(", ")}.`
            : done
              ? "Every catalog scenario for this domain was selected. Real-world risks remain outside this synthetic model."
              : "Not known yet: the run is still executing."}
        </p>
      </section>
      {view.request.memory && (
        <section>
          <h3>Lessons</h3>
          <p>
            <BookOpen size={14} aria-hidden="true" className="violet-text" />{" "}
            {view.retained.length
              ? `${view.retained.length} verified ${view.retained.length === 1 ? "lesson" : "lessons"} stored in Hindsight.`
              : done
                ? "No lesson was stored by this run."
                : "Lessons are stored after the final regression."}
          </p>
          {origins.length > 0 && (
            <p>
              Recalled from {origins.join(", ")}:{" "}
              {reuse.filter((entry) => entry.matches.length).length} of{" "}
              {reuse.length} failure{" "}
              {reuse.length === 1 ? "class was" : "classes were"} executed again
              here.
              {reuse
                .flatMap((entry) => entry.matches)
                .map((match) => (
                  <span key={match.testId} className="chip violet reuse-chip">
                    {match.testId}
                  </span>
                ))}
            </p>
          )}
        </section>
      )}
      <span className="badge scripted">
        {view.source === "scripted"
          ? "Scripted agents · real deterministic checks"
          : `Model: ${view.model}`}
      </span>
    </aside>
  );
}

export function Battle({
  run,
  onStudio,
}: {
  run: RunSession;
  onStudio: () => void;
}) {
  const { view, chapter } = run;
  if (!view || !view.rounds.length)
    return (
      <StateCard
        icon={Swords}
        center
        title={
          view ? "Round 1 is being prepared" : "The conversation hasn’t started"
        }
        hint={
          view
            ? "The transcript fills in as the Verifier reports each result."
            : "Every attack, execution and countermeasure is recorded here, in order."
        }
        actions={
          view ? undefined : (
            <>
              <button className="primary" onClick={() => run.startRecorded()}>
                Watch the recorded demo
              </button>
              <button className="secondary" onClick={onStudio}>
                Write your own decision
              </button>
            </>
          )
        }
      >
        {chapter?.notice ??
          (view
            ? "Nemesis is choosing the first attack."
            : "Open the recorded demo, or launch a simulation from the Studio.")}
      </StateCard>
    );
  return (
    <div className="battle">
      <div className="transcript">
        {view.rounds.map((round) => (
          <RoundSection key={round.number} round={round} view={view} />
        ))}
        {view.pendingResume !== null && (
          <ResumeMarker after={view.pendingResume} />
        )}
      </div>
      <Report view={view} />
    </div>
  );
}
