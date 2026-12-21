import { useEffect, useId, useRef } from "react";
import { QUESTIONS } from "../../copy/cases";
import { useView } from "../../copy/view";
import { answerOf, type Given } from "../../lib/cases";
import type { CaseAnalysis, CasesHealth } from "../../types";
import { AiNotes } from "../case/AiNotes";
import { CaseSource } from "../case/CaseSource";

// The questions of one analysis on one screen. Every answer is optional, the suggested ones are
// chips ("Not sure" among them), and Skip goes on with none. They are asked once. The questions are
// the reader's words, so in Plain they sit under a label that says who wrote them.
export function CaseQuestions({
  analysis,
  limits,
  given,
  onGiven,
  onContinue,
  onSkip,
}: {
  analysis: CaseAnalysis;
  limits: CasesHealth;
  given: Record<string, Given>;
  onGiven: (id: string, value: Given) => void;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const ids = useId();
  const view = useView();
  const plain = view === "plain";
  const words = QUESTIONS[view];
  // The button that brought the visitor here is gone: focus goes to what is new.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const answered = analysis.questions.filter(
    (question) => answerOf(given[question.id]) !== "",
  ).length;
  const asked = analysis.questions.map((question) => {
    const current = given[question.id] ?? { chip: "", typed: "" };
    return (
      <fieldset className="case-question" key={question.id}>
        <legend>{question.question}</legend>
        <div className="case-chips">
          {question.suggestions.map((chip) => (
            <label
              key={chip}
              className="case-chip"
              data-checked={current.chip === chip && !current.typed.trim()}
            >
              <input
                type="radio"
                name={`${ids}-${question.id}`}
                checked={current.chip === chip}
                onChange={() => onGiven(question.id, { chip, typed: "" })}
              />
              {chip}
            </label>
          ))}
        </div>
        <input
          className="case-answer"
          type="text"
          value={current.typed}
          maxLength={limits.answer_max}
          aria-label={`Your own answer to: ${question.question}`}
          placeholder="Or answer in your own words"
          onChange={(event) =>
            onGiven(question.id, {
              chip: event.target.value ? "" : current.chip,
              typed: event.target.value,
            })
          }
        />
      </fieldset>
    );
  });
  return (
    <section
      className="case-questions"
      aria-label="A few questions"
      data-words={view}
    >
      <header className="case-head">
        <h2 ref={heading} tabIndex={-1}>
          A few questions
        </h2>
        <CaseSource source={analysis.source} model={analysis.model} />
      </header>
      <p className="case-note">{words.lead}</p>
      {plain && <p className="case-note">{words.effect}</p>}
      {plain ? (
        <AiNotes
          writer={analysis.source === "model" ? "ai" : "keywords"}
          label={words.asker[analysis.source]}
        >
          {asked}
        </AiNotes>
      ) : (
        asked
      )}
      <div className="case-buttons">
        <button type="button" className="launch" onClick={onContinue}>
          <span>
            {answered
              ? `Continue with ${answered} answer${answered === 1 ? "" : "s"}`
              : "Continue"}
          </span>
        </button>
        <button type="button" className="customize" onClick={onSkip}>
          Skip the questions
        </button>
      </div>
    </section>
  );
}
