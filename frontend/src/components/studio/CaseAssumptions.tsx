import { useId, type RefObject } from "react";
import {
  ASSUMPTIONS_NOTE,
  ASSUMPTION_SOURCE_WORDS,
  assumptionSource,
  numberWords,
  offersOf,
  readAssumption,
} from "../../lib/cases";
import type { CaseAnalysis } from "../../types";

// The numbers the simulators were built with that this case may restate, each with its default, its
// range and where the value in the box came from. Nothing here is a result: what is typed is only
// what the Verifier will be asked to run, and the server checks every value again.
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
  const offers = offersOf(analysis);
  if (offers.length === 0) return null;
  return (
    <section
      ref={sectionRef}
      className="case-assumptions"
      aria-labelledby={`${base}-title`}
    >
      <h4 id={`${base}-title`}>Assumptions you can change</h4>
      <p className="case-note">{ASSUMPTIONS_NOTE}</p>
      <ul>
        {offers.map((offer) => {
          const text = values[offer.knob] ?? "";
          const read = readAssumption(offer, text);
          const source = assumptionSource(offer, text);
          const id = `${base}-${offer.knob}`;
          const problem = read.kind === "problem" ? read.problem : "";
          return (
            <li key={offer.knob} className="assume" data-source={source}>
              <div className="assume-line">
                <label htmlFor={id}>{offer.label}</label>
                <input
                  id={id}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  value={text}
                  placeholder={
                    offer.default === null
                      ? "default"
                      : numberWords(offer.default)
                  }
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={`${id}-help${problem ? ` ${id}-problem` : ""}`}
                  onChange={(event) => onValue(offer.knob, event.target.value)}
                />
                <span className="assume-source" data-source={source}>
                  {ASSUMPTION_SOURCE_WORDS[source]}
                </span>
              </div>
              <p id={`${id}-help`} className="assume-help">
                {offer.meaning} Default {offer.default_words}; range{" "}
                {numberWords(offer.minimum)} to {numberWords(offer.maximum)}
                {offer.integer ? ", whole numbers" : ""}. Changes{" "}
                {offer.applies_to.join(", ")}.
              </p>
              {offer.suggested !== null && (
                <p className="assume-reason">
                  The analyst proposed {numberWords(offer.suggested)}, in its
                  own words: {offer.reason}
                </p>
              )}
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
