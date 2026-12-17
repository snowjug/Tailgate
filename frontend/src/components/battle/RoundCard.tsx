import {
  CircleCheck,
  CircleX,
  Compass,
  FlaskConical,
  Info,
  Layers,
  RotateCw,
  ScanLine,
  Swords,
} from "lucide-react";
import { swarmState } from "../../lib/explain";
import type { RoundView, RunView } from "../../lib/runView";
import { Adjustments, Consequences } from "../Evidence";
import { AgentRow } from "./AgentRow";
import { AttackChip, ProtectionChip } from "./Chips";
import { ResultCard } from "./ResultCard";

function Note({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <details className="note">
      <summary title={label} aria-label={label}>
        <Info size={15} aria-hidden="true" />
      </summary>
      <div className="note-body">{children}</div>
    </details>
  );
}

// One round of the battle: the plan under attack, the attacks, the executed evidence, the revision.
export function RoundCard({
  round,
  view,
}: {
  round: RoundView;
  view: RunView;
}) {
  const carried = new Set(round.plan.countermeasures);
  const baseline =
    round.planSource === "baseline" || round.planSource === "degraded";
  const converged = view.converged?.round === round.number;
  const stoppedEarly =
    converged &&
    view.converged !== null &&
    round.number < view.request.max_rounds;
  const swarm = swarmState(view.request, round);
  return (
    <section
      className="round-card glass"
      aria-labelledby={`round-${round.number}`}
    >
      <header className="round-head">
        <h2 id={`round-${round.number}`}>Round {round.number}</h2>
        <span
          className="chip plan-chip"
          title={`Attacking plan v${round.planVersion}`}
        >
          <Layers size={14} aria-hidden="true" />v{round.planVersion}
        </span>
        {round.resumedAfter !== null && (
          <span
            className="chip"
            title={`The run resumed after round ${round.resumedAfter} from its saved record.`}
          >
            <RotateCw size={14} aria-hidden="true" />
            Resumed
          </span>
        )}
        {converged && view.converged && (
          <span
            className="chip good-chip"
            role="status"
            title={`All ${view.converged.tests} catalog tests ran and pass.${
              stoppedEarly
                ? ` The run stopped early: rounds ${round.number + 1} to ${view.request.max_rounds} were not needed.`
                : ""
            }`}
          >
            <CircleCheck size={14} aria-hidden="true" />
            Converged
          </span>
        )}
      </header>

      <AgentRow tone="cyan" icon={Compass} name="Strategist">
        <div className="chips">
          {baseline && (
            <span
              className="chip"
              title="The decision as submitted: no model call."
            >
              Baseline
            </span>
          )}
          {round.plan.countermeasures.map((id) => (
            <ProtectionChip id={id} key={id} />
          ))}
          {!baseline && round.plan.countermeasures.length === 0 && (
            <span className="chip" title="No protections yet">
              None yet
            </span>
          )}
        </div>
        <Note label="Plan notes">
          <p>
            <b>{round.plan.plan_summary}</b>
          </p>
          <p>{round.plan.rationale}</p>
          <Adjustments
            notes={round.planVersion === 1 ? view.openingNotes : []}
          />
        </Note>
      </AgentRow>

      <AgentRow tone="rose" icon={Swords} name="Nemesis">
        <div className="chips">
          {round.tests.map((row) => (
            <AttackChip testId={row.testId} key={row.testId} />
          ))}
        </div>
        <Note label="Attack notes">
          <p>
            <b>{round.hypothesis}</b>
          </p>
          <p>{round.rationale}</p>
          <Adjustments notes={round.attackNotes} />
        </Note>
      </AgentRow>

      <AgentRow tone="emerald" icon={ScanLine} name="Verifier">
        <div className="results">
          {round.tests.map((row) => (
            <ResultCard round={round} row={row} key={row.testId} />
          ))}
        </div>
        {swarm === "shown" && (
          <details className="swarm">
            <summary>
              <FlaskConical size={15} aria-hidden="true" />
              Swarm
              <span className="sr-only"> · hypothetical, not measured</span>
            </summary>
            <Consequences round={round} request={view.request} />
          </details>
        )}
        {swarm === "off" && (
          <span
            className="chip"
            title="Swarm narration was off for this run, so no stakeholder consequences were written. Skipping it saves model requests."
          >
            <FlaskConical size={14} aria-hidden="true" />
            Swarm off
          </span>
        )}
      </AgentRow>

      {round.revision && (
        <AgentRow tone="cyan" icon={Compass} name="Strategist, revising">
          <div className="chips">
            {round.revision.countermeasures.map((id) => (
              <ProtectionChip id={id} key={id} added={!carried.has(id)} />
            ))}
          </div>
          <Note label="Revision notes">
            <p>{round.revision.rationale}</p>
            <Adjustments notes={round.revisionNotes} />
          </Note>
        </AgentRow>
      )}

      {round.regression && (
        <AgentRow tone="emerald" icon={RotateCw} name="Verifier, re-running">
          <div className="chips">
            {round.regression.map((result) => (
              <span
                className="chip rerun-chip"
                data-ok={result.passed}
                key={result.test_id}
                title={`${result.passed ? "Pass" : "Fail"}, seed ${result.seed}`}
              >
                {result.passed ? (
                  <CircleCheck size={14} aria-hidden="true" />
                ) : (
                  <CircleX size={14} aria-hidden="true" />
                )}
                <span className="mono">{result.test_id}</span>
                <span className="sr-only">
                  {result.passed ? "passes" : "fails"}
                </span>
              </span>
            ))}
          </div>
        </AgentRow>
      )}
    </section>
  );
}
