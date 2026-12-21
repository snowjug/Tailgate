import {
  CircleCheck,
  CircleX,
  Hourglass,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useId, useMemo } from "react";
import {
  ASSUMPTIONS,
  CARD,
  MATCH,
  MEASURES,
  NEXT,
  REPORT,
  SCOPE,
  levelWords,
  type Level,
} from "../../copy/cases";
import type { CaseReport, Outcome } from "../../lib/caseReport";
import { plainReportOf } from "../../lib/caseReportPlain";
import { AiLine, AiNotes } from "./AiNotes";
import { CaseReportTechnical } from "./CaseReportTechnical";
import { FitMeter } from "./FitMeter";
import { LevelTag } from "./LevelTag";

const OUTCOME_ICON: Record<Outcome, LucideIcon> = {
  held: CircleCheck,
  fixed: Wrench,
  unresolved: CircleX,
  "not-run": Hourglass,
};

const LEVELS: Level[] = ["proved", "mapped", "hypothetical"];

// The Case report in everyday words, from the same data as the technical report. The three kinds of
// statement keep their meaning and wear a label with an icon and words: "We tested this" (the
// Referee ran it, so it has numbers), "We compared it with a similar situation" (it is how a kind
// of problem behaves in a practice world), and "An AI's guess, not tested" (no numbers at all).
// Everything an AI or a fixed script wrote is marked as theirs. The names, ids and raw numbers are
// in "Technical details" at the end.
export function CaseReportPlain({ report }: { report: CaseReport }) {
  const base = useId();
  const plain = useMemo(() => plainReportOf(report), [report]);
  const { author, checked } = plain;
  const analysisWriter = plain.yourCase.kind === "model" ? "ai" : "keywords";
  const guess = levelWords("plain", "hypothetical", author);
  return (
    <div className="case-report" data-testid="case-report" data-words="plain">
      {plain.provisional && (
        <p className="case-note" role="status">
          {REPORT.provisional}
        </p>
      )}

      <section className="case-key" aria-labelledby={`${base}-key`}>
        <h3 id={`${base}-key`}>{REPORT.keyHeading}</h3>
        <ul>
          {LEVELS.map((level) => (
            <li key={level}>
              <LevelTag level={level} author={author} />
              <span>{levelWords("plain", level, author).meaning}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby={`${base}-case`}>
        <h3 id={`${base}-case`}>{REPORT.yourCase}</h3>
        <p className="case-note">{plain.yourCase.label}</p>
        {analysisWriter === "ai" ? (
          <AiNotes writer="ai">
            <blockquote className="case-restatement">
              {plain.yourCase.restatement}
            </blockquote>
          </AiNotes>
        ) : (
          <blockquote className="case-restatement">
            {plain.yourCase.restatement}
          </blockquote>
        )}
        <p className="case-note">{plain.yourCase.readSentence}</p>
        {plain.yourCase.answers.length > 0 && (
          <ul className="case-lines" aria-label={REPORT.yourAnswers}>
            {plain.yourCase.answers.map((item) => (
              <li key={item.question}>
                {item.question} <strong>{item.answer}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${base}-checked`}>
        <h3 id={`${base}-checked`}>{REPORT.checkedHeading}</h3>
        <p>
          {REPORT.worldIs}: <strong>{checked.world}</strong>.{" "}
          {checked.situation}
        </p>
        <p className="case-fit" data-fit={checked.fit}>
          <FitMeter fit={checked.fit} />
          <span>
            <strong>{checked.fitWord}.</strong> {checked.fitMeaning}
          </span>
        </p>
        {checked.lowered && <p className="case-note">{checked.lowered}</p>}
        {checked.fit === "weak" && <p className="case-weak">{MATCH.weak}</p>}
        {checked.closestOnly && (
          <p className="case-note">
            {checked.noKinds ? MATCH.noKinds : MATCH.closestOnly}
          </p>
        )}
        <AiLine writer={analysisWriter}>
          {MATCH.aiWorld}: {checked.worldReason}
        </AiLine>
        {checked.kinds.length > 0 && (
          <>
            <p>{REPORT.kindsLead}:</p>
            <ul className="case-kinds">
              {checked.kinds.map((kind) => (
                <li key={kind.name}>
                  <strong>{kind.name}.</strong>{" "}
                  {kind.tests.length > 0
                    ? `${REPORT.testedWith}: ${kind.tests.join(", ")}.`
                    : REPORT.noTestThere}
                  <AiLine writer={analysisWriter}>
                    {kind.reason} ({kind.confidence}.)
                  </AiLine>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby={`${base}-held`}>
        <h3 id={`${base}-held`}>
          {REPORT.heldHeading} <LevelTag level="proved" />
        </h3>
        <ul className="case-proved">
          {plain.held.map((item) => {
            const Icon = OUTCOME_ICON[item.outcome];
            return (
              <li key={item.id} data-outcome={item.outcome}>
                <h4>{item.title}</h4>
                <p className="case-outcome">
                  <Icon size={18} aria-hidden="true" />
                  <span>{item.outcomeText}</span>
                </p>
                {item.rule && (
                  <p>
                    {CARD.rule}: {item.rule}
                  </p>
                )}
                {item.assumed.length > 0 && (
                  <p className="case-assumed">
                    {MEASURES.triedWith}: {item.assumed.join(", ")}.
                  </p>
                )}
                {item.broke && (
                  <p>
                    {MEASURES.broke}: {item.broke}
                  </p>
                )}
                {item.atFirst && (
                  <p className="case-note">
                    {item.atFirst} {item.atTheEnd}
                  </p>
                )}
                {item.measures.length > 0 && (
                  <dl className="case-stats">
                    {item.measures.map((row) => (
                      <div key={row.label}>
                        <dt>{row.label}</dt>
                        <dd>
                          <span className="case-values">
                            {row.before}
                            {row.same ? (
                              <span className="case-same">
                                {" "}
                                ({MEASURES.same})
                              </span>
                            ) : (
                              row.after !== null && (
                                <>
                                  {" "}
                                  <span aria-hidden="true">→</span>
                                  <span className="sr-only">
                                    {" "}
                                    {MEASURES.then}{" "}
                                  </span>{" "}
                                  {row.after}
                                </>
                              )
                            )}
                          </span>
                          {row.should && (
                            <span className="case-should">
                              {MEASURES.should} {row.should}.
                            </span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
          {plain.held.length === 0 && (
            <li>
              <p className="case-note">{REPORT.nothingPlanned}</p>
            </li>
          )}
        </ul>
      </section>

      <section aria-labelledby={`${base}-means`}>
        <h3 id={`${base}-means`}>
          {REPORT.meansHeading} <LevelTag level="mapped" />
        </h3>
        <p className="case-mapped">{plain.means}</p>
      </section>

      <section
        className="case-guess"
        aria-labelledby={`${base}-guess`}
        data-ai-notes="true"
      >
        <h3 id={`${base}-guess`}>
          {plain.guess.heading}{" "}
          <LevelTag level="hypothetical" author={author} />
        </h3>
        <p className="case-note">{plain.guess.intro}</p>
        <ul className="case-lines unexecuted">
          {plain.guess.lines.map((line, index) => (
            <li key={index}>
              <span className="case-guess-tag">{guess.word}.</span> {line.lead}
              {line.stakeholder !== null && (
                <> about “{line.stakeholder}”</>
              )}: {line.text}
            </li>
          ))}
          {plain.guess.lines.length === 0 && <li>{REPORT.noGuess}</li>}
        </ul>
      </section>

      <section aria-labelledby={`${base}-cannot`}>
        <h3 id={`${base}-cannot`}>{REPORT.cannotHeading}</h3>
        <ul className="case-lines unexecuted">
          {plain.cannot.kinds.map((kind) => (
            <li key={kind}>{CARD.noTestHere(kind)}</li>
          ))}
          {plain.cannot.notRun.length > 0 && (
            <li>
              {REPORT.notRun}: {plain.cannot.notRun.join(", ")}.
            </li>
          )}
          <li>{CARD.never}</li>
        </ul>
        {plain.cannot.unknowns.length > 0 && (
          <AiNotes writer={analysisWriter}>
            <p>{CARD.unknowns}:</p>
            <ul className="case-lines">
              {plain.cannot.unknowns.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </AiNotes>
        )}
        {plain.cannot.cannotTest.length > 0 && (
          <AiNotes writer={analysisWriter}>
            <p>{CARD.cannotTest}:</p>
            <ul className="case-lines">
              {plain.cannot.cannotTest.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </AiNotes>
        )}
      </section>

      <section aria-labelledby={`${base}-numbers`}>
        <h3 id={`${base}-numbers`}>{REPORT.numbersHeading}</h3>
        {plain.numbers.length === 0 ? (
          <p>{REPORT.numbersNone}</p>
        ) : (
          <>
            <p>{REPORT.numbersIntro}</p>
            <ul className="case-lines" data-testid="case-assumptions">
              {plain.numbers.map((item) => (
                <li key={item.phrase}>
                  <strong>{item.phrase}</strong>{" "}
                  <span className="assume-source" data-source={item.source}>
                    {ASSUMPTIONS.plain[item.source]}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby={`${base}-next`}>
        <h3 id={`${base}-next`}>{REPORT.nextHeading}</h3>
        {plain.next.held && (
          <p>
            {plain.next.held} {plain.next.stillBreaks}{" "}
            <span className="case-note">{NEXT.oneAtATime}</span>
          </p>
        )}
        {plain.next.rows.length > 0 && <p>{NEXT.intro}</p>}
        <ul className="case-lines">
          {plain.next.rows.map((row) => (
            <li key={row.id}>
              <strong>{row.name}.</strong> {row.does} {row.added}
            </li>
          ))}
          {plain.next.rows.length === 0 && <li>{NEXT.none}</li>}
        </ul>
      </section>

      <footer className="case-foot">
        <p className="case-note">{SCOPE}</p>
        <p className="case-note">
          {plain.played} {plain.memory}
        </p>
        <details className="case-technical" data-technical="true">
          <summary>{REPORT.technical}</summary>
          <CaseReportTechnical report={report} embedded />
        </details>
      </footer>
    </div>
  );
}
