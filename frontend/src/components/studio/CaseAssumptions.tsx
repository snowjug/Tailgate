import { useId, type RefObject } from "react";
import { ASSUMPTIONS, KNOB_FACTS } from "../../copy/cases";
import { useView } from "../../copy/view";
import {
  assumptionSource,
  knobOf,
  numberWords,
  offersOf,
  readAssumption,
  testTitle,
} from "../../lib/cases";
import type { CaseAnalysis } from "../../types";
import { AiLine } from "../case/AiNotes";

// The numbers the simulators were built with that this case may restate, each with its default, its
// range and where the value in the box came from. Nothing here is a result: what is typed is only
// what the Verifier will be asked to run, and the server checks every value again. In Plain each
// number has a name in everyday words, says what it is counted in, and what an AI suggested is
// kept apart under its own label.
export function CaseAssumptions({
  analysis,
  values,
  onValue,
  sectionRef,
}: {
  analysis: CaseAnalysis;
  values: Record<string, string>;
  onValue: (knob: string, text: string) => void;
  sectionRef?: RefObject<HTMLElement | null>;
}) {
  const base = useId();
  const view = useView();
  const plain = view === "plain";
  const words = ASSUMPTIONS[view];
  const offers = offersOf(analysis);
  if (offers.length === 0) return null;
  return (
    <section
      ref={sectionRef}
      className="case-assumptions"
      data-words={view}
      aria-labelledby={`${base}-title`}
    >
      <h4 id={`${base}-title`}>{words.heading}</h4>
      <p className="case-note">{words.note}</p>
      <ul>
        {offers.map((offer) => {
          const text = values[offer.knob] ?? "";
          const read = readAssumption(offer, text, view);
          const source = assumptionSource(offer, text);
          const id = `${base}-${offer.knob}`;
          const problem = read.kind === "problem" ? read.problem : "";
          const knob = knobOf(offer);
          const titles = offer.applies_to
            .map((test) => testTitle(test, analysis.plan.tests, view))
            .filter(Boolean);
          return (
            <li key={offer.knob} className="assume" data-source={source}>
              <div className="assume-line">
                <label htmlFor={id}>{plain ? knob.label : offer.label}</label>
                <input
                  id={id}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  value={text}
                  placeholder={
                    plain
                      ? knob.placeholder
                      : offer.default === null
                        ? "default"
                        : numberWords(offer.default)
                  }
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={`${id}-help${problem ? ` ${id}-problem` : ""}`}
                  onChange={(event) => onValue(offer.knob, event.target.value)}
                />
                {plain && knob.unit && (
                  <span className="assume-unit">{knob.unit}</span>
                )}
                <span className="assume-source" data-source={source}>
                  {words[source]}
                </span>
              </div>
              <p id={`${id}-help`} className="assume-help">
                {plain ? (
                  <>
                    {knob.meaning} {knob.ownNumber}{" "}
                    {KNOB_FACTS.allowed(
                      numberWords(offer.minimum),
                      numberWords(offer.maximum),
                      offer.integer,
                    )}
                    {titles.length > 0 &&
                      ` ${KNOB_FACTS.usedBy}: ${titles.join(", ")}.`}
                  </>
                ) : (
                  <>
                    {offer.meaning} Default {offer.default_words}; range{" "}
                    {numberWords(offer.minimum)} to {numberWords(offer.maximum)}
                    {offer.integer ? ", whole numbers" : ""}. Changes{" "}
                    {offer.applies_to.join(", ")}.
                  </>
                )}
              </p>
              {offer.suggested !== null &&
                (plain ? (
                  <AiLine writer="ai">
                    The AI suggested {numberWords(offer.suggested)}.{" "}
                    {KNOB_FACTS.aiReason}: {offer.reason}
                  </AiLine>
                ) : (
                  <p className="assume-reason">
                    The analyst proposed {numberWords(offer.suggested)}, in its
                    own words: {offer.reason}
                  </p>
                ))}
              {problem && (
                <p id={`${id}-problem`} className="assume-problem">
                  {problem}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
