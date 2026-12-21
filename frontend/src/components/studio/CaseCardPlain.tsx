import { useId } from "react";
import { CARD, MATCH } from "../../copy/cases";
import { pairCost } from "../../copy/system";
import { wordsFor } from "../../copy/words";
import {
  confidenceWords,
  costLine,
  fitOf,
  keywordLine,
  kindName,
  kindsOf,
  fallbackLine,
  situationsOf,
  sourceLine,
} from "../../lib/cases";
import {
  domainLabel,
  failureClassLabel,
  operationName,
} from "../../lib/labels";
import { memoryCaption } from "../../lib/memoryModes";
import { AiLine, AiNotes } from "../case/AiNotes";
import { CaseSource } from "../case/CaseSource";
import { FitMeter } from "../case/FitMeter";
import { LevelTag } from "../case/LevelTag";
import { CaseAssumptions } from "./CaseAssumptions";
import type { CardParts } from "./CaseCard";
import { MemoryControl } from "./MemoryControl";

// The card before any run, in everyday words. What we will check, how close a match the nearest
// practice world is (in words and as three bars), what we cannot check, the numbers we assumed, and
// the one big button to start. What an AI wrote about the case sits under a label that says so.
// Nothing here is a result: nothing has run.
export function CaseCardPlain({
  analysis,
  answered,
  health,
  values,
  onValue,
  memory,
  memoryReasons,
  onMemory,
  busy,
  onEdit,
  onPickWorld,
  ids,
  heading,
  assumptions,
  start,
}: CardParts) {
  const base = useId();
  const { plan } = analysis;
  const words = wordsFor("plain");
  const world = words.world(plan.world);
  const fit = fitOf(analysis, "plain");
  const situations = situationsOf(plan.tests, "plain");
  const kinds = kindsOf(analysis, "plain");
  const writer = analysis.source === "model" ? "ai" : "keywords";
  const weak = plan.fit === "weak";
  const button = weak ? CARD.startWeak : CARD.start;
  const unknowns = analysis.unknowns.map((line) => keywordLine(line, "plain"));
  const cannotTest = analysis.cannot_test.map((line) =>
    keywordLine(line, "plain"),
  );
  return (
    <section className="case-card" data-words="plain" aria-label={CARD.label}>
      <header className="case-head">
        <h2 ref={heading} tabIndex={-1}>
          {CARD.heading}
        </h2>
        <CaseSource source={analysis.source} model={analysis.model} />
      </header>

      <div className="case-intro">
        <p className="case-lead">{CARD.lead(button)}</p>
        <p className="case-note">{CARD.restatement[analysis.source]}</p>
        {writer === "ai" ? (
          <AiNotes writer="ai">
            <blockquote className="case-restatement">
              {analysis.restatement}
            </blockquote>
            <p className="case-note">{CARD.notRight}</p>
          </AiNotes>
        ) : (
          <blockquote className="case-restatement">
            {analysis.restatement}
          </blockquote>
        )}
        {analysis.source === "fallback" && (
          <p className="case-note">{fallbackLine(analysis.note)}</p>
        )}
      </div>

      <div className="case-main">
        <section className="case-block" aria-labelledby={`${base}-check`}>
          <h3 id={`${base}-check`}>
            {CARD.checkHeading} <LevelTag level="proved" ahead />
          </h3>
          <p>
            {situations.length
              ? CARD.checkIntro(situations.length)
              : CARD.noSituations}
          </p>
          <ul className="case-situations">
            {situations.map((situation) => (
              <li key={situation.id}>
                <strong>{situation.title}</strong>
                {situation.rule && (
                  <span>
                    {CARD.rule}: {situation.rule}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {kinds.length > 0 && (
            <details className="case-why">
              <summary>{CARD.kindsHeading}</summary>
              <ul className="case-kinds">
                {kinds.map((kind) => (
                  <li key={kind.failureClass}>
                    <strong>{kind.name}</strong>
                    {kind.meaning && (
                      <span className="case-kind-meaning">{kind.meaning}</span>
                    )}
                    <span className="case-tests">
                      {kind.tests.length > 0
                        ? `${CARD.testedBy}: ${kind.tests.map((test) => test.title).join(", ")}.`
                        : CARD.noTest}
                    </span>
                    <AiLine writer={writer}>
                      {kind.reason} ({confidenceWords(kind.confidence, "plain")}
                      .)
                    </AiLine>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="case-block" aria-labelledby={`${base}-match`}>
          <h3 id={`${base}-match`}>
            {MATCH.heading} <LevelTag level="mapped" ahead />
          </h3>
          <p>
            {MATCH.world} <strong>{world.title}</strong>. {world.situation}
          </p>
          <p className="case-fit" data-fit={fit.fit}>
            <FitMeter fit={fit.fit} />
            <span>
              <strong>{fit.word}.</strong> {fit.meaning}
            </span>
          </p>
          {fit.named > 0 && (
            <p className="case-note">{MATCH.counts(fit.covered, fit.named)}</p>
          )}
          {weak && <p className="case-weak">{MATCH.weak}</p>}
          {fit.fit !== "strong" && (
            <p className="case-note">{MATCH.worldsWords}</p>
          )}
          {plan.closest_only && (
            <p className="case-note">
              {fit.named === 0 ? MATCH.noKinds : MATCH.closestOnly}
            </p>
          )}
          <details className="case-why">
            <summary>{MATCH.whyOpen}</summary>
            {fit.loweredFrom && (
              <p>{MATCH.lowered(fit.loweredFrom, fit.covered, fit.named)}</p>
            )}
            <AiLine writer={writer}>
              {MATCH.aiWorld}: {plan.world_reason}
            </AiLine>
          </details>
        </section>

        <section className="case-block" aria-labelledby={`${base}-cannot`}>
          <h3 id={`${base}-cannot`}>{CARD.cannotHeading}</h3>
          <ul className="case-lines unexecuted">
            {plan.untestable.map((failureClass) => (
              <li key={failureClass}>
                {CARD.noTestHere(kindName(failureClass, "plain"))}
              </li>
            ))}
            <li>{CARD.never}</li>
          </ul>
          {unknowns.length + cannotTest.length > 0 && (
            <AiNotes writer={writer}>
              {unknowns.length > 0 && (
                <>
                  <p className="case-sub">{CARD.unknowns}:</p>
                  <ul className="case-lines">
                    {unknowns.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
              {cannotTest.length > 0 && (
                <>
                  <p className="case-sub">{CARD.cannotTest}:</p>
                  <ul className="case-lines">
                    {cannotTest.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
            </AiNotes>
          )}
        </section>

        <CaseAssumptions
          analysis={analysis}
          values={values}
          onValue={onValue}
          sectionRef={assumptions}
        />
      </div>

      <div className="case-side">
        <p className="case-cost">
          {CARD.answers(answered)}{" "}
          {costLine(health, analysis.provider, analysis.requests, "plain")}
        </p>
        <div className="case-memory">
          <h3>{CARD.memoryHeading}</h3>
          <p className="case-note">{CARD.memoryNote}</p>
          <MemoryControl
            name={`${ids}-memory`}
            value={memory}
            reasons={memoryReasons}
            locked={false}
            caption={memoryCaption(memory, health, "plain")}
            bothCost={
              analysis.provider === "gemini" ? pairCost("plain") : undefined
            }
            onChange={onMemory}
          />
        </div>
        <div className="case-buttons">
          <button
            type="button"
            className="launch"
            disabled={busy}
            onClick={start}
          >
            <span>{button}</span>
          </button>
          <p className="case-note">{CARD.startNote}</p>
          <button type="button" className="customize" onClick={onEdit}>
            {CARD.edit}
          </button>
          <button type="button" className="customize" onClick={onPickWorld}>
            {CARD.pick}
          </button>
        </div>
      </div>

      <details className="case-technical" data-technical="true">
        <summary>Technical details</summary>
        <dl>
          <div>
            <dt>Read by</dt>
            <dd>{sourceLine(analysis.source, analysis.model, "technical")}</dd>
          </div>
          <div>
            <dt>Reading</dt>
            <dd className="mono">{analysis.id}</dd>
          </div>
          <div>
            <dt>Closest simulator</dt>
            <dd>
              {domainLabel(plan.world)} · {operationName(plan.world)}
            </dd>
          </div>
          <div>
            <dt>Fit</dt>
            <dd>
              {plan.fit}
              {plan.analyst_fit !== plan.fit &&
                ` (the analyst said ${plan.analyst_fit})`}
              {plan.fit_note && `: ${plan.fit_note}`}
            </dd>
          </div>
          <div>
            <dt>Tests</dt>
            <dd className="mono">
              {plan.tests.map((test) => test.id).join(", ") || "none"}
            </dd>
          </div>
          <div>
            <dt>Failure classes</dt>
            <dd>
              {analysis.classes
                .map((hint) => failureClassLabel(hint.failure_class))
                .join(", ") || "none"}
            </dd>
          </div>
          {analysis.note && (
            <div>
              <dt>Note</dt>
              <dd>{analysis.note}</dd>
            </div>
          )}
          <div>
            <dt>Requests</dt>
            <dd>{analysis.requests}</dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
