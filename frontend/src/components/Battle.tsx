import { Check, ChevronDown, ShieldCheck, Swords } from "lucide-react";
import type { RunRecord, TestResult } from "../types";

function Evidence({ result }: { result: TestResult }) {
  return (
    <details className="evidence">
      <summary>
        <span className={result.passed ? "verdict pass" : "verdict fail"}>
          {result.passed ? "PASS" : "FAIL"}
        </span>
        <b>{result.test_id}</b>
        <span className="seed">seed {result.seed}</span>
        <ChevronDown size={15} />
      </summary>
      <div className="evidence-body">
        <p>{result.invariant}</p>
        <pre>{JSON.stringify(result.evidence, null, 2)}</pre>
        <ol>
          {result.trace.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ol>
      </div>
    </details>
  );
}

export function Battle({ run }: { run: RunRecord | null }) {
  if (!run?.rounds.length)
    return (
      <div className="panel empty">
        <Swords size={36} />
        <h2>The conversation hasn’t started.</h2>
        <p>Open a recorded replay, or launch a simulation from the Studio.</p>
      </div>
    );
  return (
    <div className="battle-layout">
      <div className="transcript">
        {run.rounds.map((round) => (
          <section key={round.number} className="round-section">
            <div className="round-divider">
              <span>ROUND {round.number}</span>
              <i />
            </div>
            <article className="panel message strategist">
              <span className="eyebrow cyan-text">STRATEGIST · PLAN</span>
              <h3>{round.strategy.plan_summary}</h3>
              <p>{round.strategy.rationale}</p>
              <div className="chips">
                {round.strategy.countermeasures.length ? (
                  round.strategy.countermeasures.map((fix) => (
                    <span key={fix}>{fix.replaceAll("_", " ")}</span>
                  ))
                ) : (
                  <span>Existing infrastructure · no protections</span>
                )}
              </div>
            </article>
            <article className="panel message nemesis">
              <span className="eyebrow rose-text">NEMESIS · CHALLENGE</span>
              <h3>{round.attack.hypothesis}</h3>
              <p>{round.attack.rationale}</p>
            </article>
            <div className="verification-block">
              <span className="eyebrow emerald-text">
                <ShieldCheck size={14} /> VERIFIER · EXECUTED EVIDENCE
              </span>
              {round.results.map((result) => (
                <Evidence key={result.test_id} result={result} />
              ))}
            </div>
            {round.consequences.map((consequence, index) => (
              <div className="hypothesis" key={index}>
                <span className="eyebrow">
                  SWARM · HYPOTHETICAL, NOT MEASURED
                </span>
                {consequence.stakeholders.map((person, i) => (
                  <p key={i}>
                    <b>{person.stakeholder}:</b> {person.consequence}
                  </p>
                ))}
              </div>
            ))}
            <article className="panel message strategist">
              <span className="eyebrow cyan-text">
                STRATEGIST · COUNTERMEASURES
              </span>
              <p>{round.revised_strategy.rationale}</p>
              <div className="chips">
                {round.revised_strategy.countermeasures.map((fix) => (
                  <span key={fix}>
                    <Check size={12} />
                    {fix.replaceAll("_", " ")}
                  </span>
                ))}
              </div>
            </article>
            <details className="regression-details">
              <summary>
                Re-executed regression suite{" "}
                <b>
                  {round.regression.filter((result) => result.passed).length} /{" "}
                  {round.regression.length} pass
                </b>
              </summary>
              {round.regression.map((result) => (
                <Evidence key={result.test_id} result={result} />
              ))}
            </details>
          </section>
        ))}
      </div>
      <aside className="panel report-panel">
        <span className="eyebrow">DECISION INTELLIGENCE REPORT</span>
        <h2>
          Stronger.
          <br />
          Not invincible.
        </h2>
        <p>{run.report.scope ?? "The report is still being assembled."}</p>
        <hr />
        <h3>Final regression</h3>
        {run.final_regression.map((result) => (
          <div className="report-check" key={result.test_id}>
            <ShieldCheck
              size={16}
              className={result.passed ? "emerald-text" : "rose-text"}
            />
            <span>{result.test_id}</span>
            <b>{result.passed ? "PASS" : "FAIL"}</b>
          </div>
        ))}
        <h3>Unresolved risks</h3>
        <p>
          {run.report.unresolved?.length
            ? run.report.unresolved.join(", ")
            : run.status === "completed"
              ? "No failing checks among the scenarios executed."
              : "TBD · simulation still running"}
        </p>
        <h3>Outside the evidence</h3>
        <p>
          {run.report.untested?.length
            ? run.report.untested.join(", ")
            : run.status === "completed"
              ? "All supported domain scenarios were selected. Real-world risks remain outside this synthetic model."
              : "TBD"}
        </p>
        <span className="fixture-label">
          {run.source === "scripted"
            ? "SCRIPTED AGENTS · REAL DETERMINISTIC CHECKS"
            : `MODEL: ${run.model}`}
        </span>
      </aside>
    </div>
  );
}
