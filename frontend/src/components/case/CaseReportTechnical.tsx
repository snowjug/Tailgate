import { useId } from "react";
import {
  roundLabel,
  type CaseReport,
  type ProvedTest,
} from "../../lib/caseReport";
import { ASSUMPTION_SOURCE_WORDS } from "../../lib/cases";
import { countermeasureLabel } from "../../lib/labels";
import { LevelTag } from "./LevelTag";

const OUTCOME: Record<ProvedTest["outcome"], string> = {
  fixed: "Failed first, and passed in the final check.",
  unresolved: "Failed, and still fails in the final check.",
  held: "Held the first time it ran.",
  "not-run": "Planned, and has not run.",
};

const planWords = (plan: string[]) =>
  plan.length
    ? `with ${plan.map(countermeasureLabel).join(", ")}`
    : "with no countermeasure";

// The report in the builders' words: test ids, the Verifier, the Nemesis, countermeasures. It is
// the Technical view's report, and the Plain view's "Technical details" under its own. Every number
// in it is a Verifier number; every sentence of a model is labelled as the model's; the unexecuted
// level carries no figure at all.
export function CaseReportTechnical({
  report,
  embedded = false,
}: {
  report: CaseReport;
  // Shown inside the Plain report's Technical details, which has its own report and test ids.
  embedded?: boolean;
}) {
  // The ids the report has always had, so that a link or a test can still find a section; inside the
  // Plain report's Technical details, which has ids of its own, they are made unique.
  const generated = useId();
  const base = embedded ? generated : "cr";
  return (
    <div
      className="case-report"
      data-testid={embedded ? "case-report-technical" : "case-report"}
    >
      {report.provisional && (
        <p className="case-note" role="status">
          The run has not finished: the sections hold what the Verifier has
          reported so far.
        </p>
      )}

      <section aria-labelledby={`${base}-case`}>
        <h3 id={`${base}-case`}>Your case</h3>
        <blockquote className="case-restatement">
          {report.yourCase.restatement}
        </blockquote>
        <p className="case-note">{report.yourCase.source}</p>
        {report.yourCase.answers.length > 0 && (
          <ul className="case-lines" aria-label="Your answers">
            {report.yourCase.answers.map((item) => (
              <li key={item.question}>
                {item.question} <strong>{item.answer}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${base}-tested`}>
        <h3 id={`${base}-tested`}>What we tested and why</h3>
        <p>
          <strong>{report.tested.world}</strong>, the closest of the five
          worlds. Fit:{" "}
          <strong data-fit={report.tested.fit}>{report.tested.fit}</strong>.{" "}
          {report.tested.fitWords} {report.tested.fitNote}
        </p>
        <p className="case-note">{report.tested.worldReason}</p>
        {report.tested.closestOnly && (
          <p className="case-note">
            None of your failure classes has a test in this world, so every test
            of the world ran as the closest simulator.
          </p>
        )}
        <ul className="case-lines">
          {report.tested.classes.map((item) => (
            <li key={item.failureClass}>
              <strong>{item.label}</strong> ({item.confidence}): {item.reason}{" "}
              {item.tests.length
                ? `Tested by ${item.tests.join(", ")}.`
                : "No test in this world."}
            </li>
          ))}
          {report.tested.assumptions.length > 0 && (
            <li data-testid={embedded ? undefined : "case-assumptions"}>
              <strong>Assumptions:</strong>{" "}
              {report.tested.assumptions.map((item, index) => (
                <span key={item.phrase}>
                  {index > 0 && ", "}
                  {item.phrase} (
                  {ASSUMPTION_SOURCE_WORDS[item.source].toLowerCase()})
                </span>
              ))}
              . Every other value is the simulator’s own default.
            </li>
          )}
        </ul>
      </section>

      <section aria-labelledby={`${base}-proved`}>
        <h3 id={`${base}-proved`}>
          <LevelTag level="proved" view="technical" /> What the Verifier
          executed
        </h3>
        <ul className="case-proved">
          {report.proved.map((item) => (
            <li key={item.testId} data-outcome={item.outcome}>
              <p>
                <code>{item.testId}</code> {item.description}
              </p>
              {item.assumed.length > 0 && (
                <p className="case-assumed">
                  Run at {item.assumed.join(", ")}.
                </p>
              )}
              <p className="case-outcome">{OUTCOME[item.outcome]}</p>
              {item.before && (
                <p className="case-note">
                  Before: {item.before.passed ? "passed" : "failed"}{" "}
                  {planWords(item.before.plan)}.
                  {item.after &&
                    ` After: ${item.after.passed ? "passed" : "failed"} ${planWords(item.after.plan)}.`}
                </p>
              )}
              {item.stats.length > 0 && (
                <dl className="case-stats">
                  {item.stats.map((stat) => (
                    <div key={stat.key}>
                      <dt>{stat.label}</dt>
                      <dd>
                        {stat.before}
                        {stat.after !== null && item.after && (
                          <>
                            {" "}
                            <span aria-hidden="true">→</span>
                            <span className="sr-only"> then </span> {stat.after}
                          </>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          ))}
          {report.proved.length === 0 && (
            <li>
              <p className="case-note">Nothing was planned to run.</p>
            </li>
          )}
        </ul>
      </section>

      <section aria-labelledby={`${base}-mapped`}>
        <h3 id={`${base}-mapped`}>
          <LevelTag level="mapped" view="technical" /> What it means for your
          case
        </h3>
        <p className="case-mapped">{report.mapped}</p>
      </section>

      <section aria-labelledby={`${base}-hyp`}>
        <h3 id={`${base}-hyp`}>
          <LevelTag level="hypothetical" view="technical" /> What the agents
          supposed
        </h3>
        <p className="case-note">
          Model sentences, not executed. Any figure in them is removed: the only
          numbers in this report are the Verifier’s.
        </p>
        <ul className="case-lines unexecuted">
          {report.hypothetical.hypotheses.map((item) => (
            <li key={`h-${item.round}`}>
              <LevelTag level="hypothetical" view="technical" />{" "}
              {roundLabel(item.round)}, the Nemesis supposed: {item.text}
            </li>
          ))}
          {report.hypothetical.consequences.map((item, index) => (
            <li key={`c-${index}`}>
              <LevelTag level="hypothetical" view="technical" />{" "}
              {roundLabel(item.round)}, {item.stakeholder} might face:{" "}
              {item.text}
            </li>
          ))}
          {report.hypothetical.hypotheses.length +
            report.hypothetical.consequences.length ===
            0 && <li>Nothing of this level was produced in this run.</li>}
        </ul>
      </section>

      <section aria-labelledby={`${base}-not`}>
        <h3 id={`${base}-not`}>Not tested</h3>
        <ul className="case-lines unexecuted">
          {report.notTested.classes.map((item) => (
            <li key={item.failureClass}>
              No test of {item.label} in this world.
            </li>
          ))}
          {report.notTested.tests.length > 0 && (
            <li>
              Tests of this world that are not part of your case did not run:{" "}
              {report.notTested.tests.join(", ")}.
            </li>
          )}
          {report.notTested.unknowns.map((line) => (
            <li key={`u-${line}`}>Not known (the analyst’s words): {line}</li>
          ))}
          {report.notTested.cannotTest.map((line) => (
            <li key={`c-${line}`}>
              Cannot be tested here (the analyst’s words): {line}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby={`${base}-next`}>
        <h3 id={`${base}-next`}>What to do next</h3>
        {report.next.executed > 0 && (
          <p>
            With the final plan, {report.next.passed} of {report.next.executed}{" "}
            executed tests passed in the final check.
            {report.next.unresolved.length > 0 &&
              ` Still failing: ${report.next.unresolved.join(", ")}.`}{" "}
            <span className="case-note">
              The Verifier ran each test against the whole plan, never one
              countermeasure alone, so this shows the plan holds, not which part
              of it mattered.
            </span>
          </p>
        )}
        <ul className="case-lines">
          {report.next.rows.map((row) => (
            <li key={row.id}>
              <strong>{row.label}</strong>: {row.words}
              {row.addedIn !== null && (
                <>
                  {" "}
                  Added in round {row.addedIn}
                  {row.afterFailures.length > 0 &&
                    `, after ${row.afterFailures.map((item) => `${item.testId} (${item.invariant})`).join(", ")} failed`}
                  .
                </>
              )}
            </li>
          ))}
          {report.next.rows.length === 0 && (
            <li>The run added no countermeasure.</li>
          )}
        </ul>
      </section>

      <footer className="case-foot">
        <p className="case-note">{report.scope}</p>
        <p className="case-note">
          Run <code>{report.facts.runId}</code> by {report.facts.agents},{" "}
          {report.facts.memory}, {report.facts.rounds} round
          {report.facts.rounds === 1 ? "" : "s"}.
        </p>
      </footer>
    </div>
  );
}
