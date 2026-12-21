import { useEffect, useId, useRef, type RefObject } from "react";
import { useView } from "../../copy/view";
import {
  FIT_WORDS,
  WEAK_FIT_NOTE,
  assumptionsProblem,
  costLine,
  type Level,
} from "../../lib/cases";
import { domainLabel, failureClassLabel } from "../../lib/labels";
import {
  PAIR_COST,
  memoryCaption,
  type MemoryChoice,
} from "../../lib/memoryModes";
import type { CaseAnalysis, Health } from "../../types";
import { CaseSource } from "../case/CaseSource";
import { LevelTag } from "../case/LevelTag";
import { CaseAssumptions } from "./CaseAssumptions";
import { CaseCardPlain } from "./CaseCardPlain";
import { MemoryControl } from "./MemoryControl";

const proved: Level = "proved";
const hypothetical: Level = "hypothetical";

export interface CardProps {
  analysis: CaseAnalysis;
  answered: number;
  health: Health | null;
  values: Record<string, string>;
  onValue: (knob: string, text: string) => void;
  memory: MemoryChoice;
  memoryReasons: Partial<Record<MemoryChoice, string>>;
  onMemory: (choice: MemoryChoice) => void;
  busy: boolean;
  onStart: () => void;
  onEdit: () => void;
  onPickWorld: () => void;
}

// What both ways of drawing the card share: the ids, the heading that takes the focus, the
// assumptions the first wrong box of which takes it, and the start that checks them first.
export interface CardParts extends CardProps {
  ids: string;
  heading: RefObject<HTMLHeadingElement | null>;
  assumptions: RefObject<HTMLElement | null>;
  start: () => void;
}

// The card before any run. Technical: what will be PROVED (the world, the failure classes, the
// catalog tests that will run, and the numbers they will be run with), what cannot be tested here,
// what it costs, and the way to start, change the case or pick a world instead. Plain says the
// same in everyday words (./CaseCardPlain). Nothing on it is a result: nothing has run.
export function CaseCard(props: CardProps) {
  const ids = useId();
  const view = useView();
  // The button that brought the visitor here is gone: focus goes to what is new. The heading is
  // drawn by one of two components, so the switch between the views does not move the focus.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const assumptions = useRef<HTMLElement>(null);
  // A number that cannot be run is not sent: the first box that is wrong takes the focus, where its
  // reason is written, instead of a button that is switched off and says nothing.
  const start = () => {
    if (assumptionsProblem(props.analysis, props.values)) {
      assumptions.current
        ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
        ?.focus();
      return;
    }
    props.onStart();
  };
  const parts: CardParts = { ...props, ids, heading, assumptions, start };
  return view === "plain" ? (
    <CaseCardPlain {...parts} />
  ) : (
    <TechnicalCard {...parts} />
  );
}

function TechnicalCard({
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
  const { plan } = analysis;
  const weak = plan.fit === "weak";
  const words =
    analysis.source === "model"
      ? "in the model’s words"
      : "from the keyword table";
  const testsOf = (failureClass: string) =>
    plan.tests.filter((test) => test.failure_class === failureClass);
  return (
    <section className="case-card" aria-label="Your case, before any run">
      <header className="case-head">
        <h2 ref={heading} tabIndex={-1}>
          Your case, as we read it
        </h2>
        <CaseSource source={analysis.source} model={analysis.model} />
      </header>
      <blockquote className="case-restatement">
        {analysis.restatement}
      </blockquote>
      {analysis.note && <p className="case-note">{analysis.note}</p>}

      <div className="case-level" data-level="proved">
        <h3>
          <LevelTag level={proved} /> What will be run
        </h3>
        <p className="case-world">
          <strong>{domainLabel(plan.world)}</strong>, the closest of the five
          worlds. Fit: <strong data-fit={plan.fit}>{plan.fit}</strong>.{" "}
          {FIT_WORDS[plan.fit]} {plan.fit_note}
        </p>
        <p className="case-note">{plan.world_reason}</p>
        {weak && <p className="case-weak">{WEAK_FIT_NOTE}</p>}
        {plan.closest_only && (
          <p className="case-note">
            None of your failure classes has a test in this world, so every test
            of the world runs.
          </p>
        )}
        <ul className="case-classes">
          {analysis.classes.map((hint) => {
            const tests = testsOf(hint.failure_class);
            return (
              <li key={hint.failure_class}>
                <span className="case-class">
                  {failureClassLabel(hint.failure_class)}
                </span>
                <span
                  className="case-confidence"
                  data-confidence={hint.confidence}
                >
                  {hint.confidence}
                </span>
                <span className="case-reason">{hint.reason}</span>
                <span className="case-tests">
                  {tests.length
                    ? tests.map((test) => test.id).join(", ")
                    : "no test in this world"}
                </span>
              </li>
            );
          })}
          {analysis.classes.length === 0 && (
            <li className="case-reason">
              No failure class of the catalog was named for this case.
            </li>
          )}
        </ul>
        <ul className="case-tests-list" aria-label="Tests that will run">
          {plan.tests.map((test) => (
            <li key={test.id}>
              <code>{test.id}</code>
              <span>{test.description}</span>
            </li>
          ))}
        </ul>
        <CaseAssumptions
          analysis={analysis}
          values={values}
          onValue={onValue}
          sectionRef={assumptions}
        />
      </div>

      <div className="case-side">
        <div className="case-level" data-level="hypothetical">
          <h3>
            <LevelTag level={hypothetical} /> Cannot be tested here
          </h3>
          <p className="case-note">Said {words}; none of it was executed.</p>
          <ul className="case-lines unexecuted">
            {plan.untestable.map((failureClass) => (
              <li key={failureClass}>
                No test of {failureClassLabel(failureClass)} in this world.
              </li>
            ))}
            {analysis.unknowns.map((line) => (
              <li key={`u-${line}`}>{line}</li>
            ))}
            {analysis.cannot_test.map((line) => (
              <li key={`c-${line}`}>{line}</li>
            ))}
          </ul>
        </div>

        <p className="case-cost">
          {answered
            ? `${answered} answer${answered === 1 ? "" : "s"} will be added to the case. `
            : "No answers will be added. "}
          {costLine(health, analysis.provider, analysis.requests)}
        </p>
        <MemoryControl
          name={`${ids}-memory`}
          value={memory}
          reasons={memoryReasons}
          locked={false}
          caption={memoryCaption(memory, health)}
          bothCost={analysis.provider === "gemini" ? PAIR_COST : undefined}
          onChange={onMemory}
        />
        <div className="case-buttons">
          <button
            type="button"
            className="launch"
            disabled={busy}
            onClick={start}
          >
            <span>
              {weak ? "Run the closest simulator anyway" : "Start the run"}
            </span>
          </button>
          <button type="button" className="customize" onClick={onEdit}>
            Edit my case
          </button>
          <button type="button" className="customize" onClick={onPickWorld}>
            Pick a world instead
          </button>
        </div>
      </div>
    </section>
  );
}
