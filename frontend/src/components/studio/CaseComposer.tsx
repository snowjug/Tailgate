import { Bot, BrainCircuit, Loader, ScanSearch } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { COMPOSER, countLine, limitsLine } from "../../copy/cases";
import { useView } from "../../copy/view";
import {
  textProblem,
  type CaseTrouble,
  type ProblemKind,
} from "../../lib/cases";
import type { CasesHealth } from "../../types";
import { CaseProblem } from "../case/CaseProblem";

export type Agents = "real" | "scripted";

// The first screen of a case: the text, who reads it, and one action. Nothing is sent until the
// visitor presses it; the line beside it says where the text goes. In Plain it also says what to
// write, shows an example and the limits, and a refusal says what happened, whether anything was
// lost and the one thing to do next.
export function CaseComposer({
  text,
  onText,
  limits,
  agents,
  onAgents,
  realName,
  realDisabled,
  realTitle,
  privacy,
  reading,
  slow,
  problem,
  returned,
  onAnalyze,
  onRecover,
}: {
  text: string;
  onText: (value: string) => void;
  limits: CasesHealth;
  agents: Agents;
  onAgents: (value: Agents) => void;
  // "Gemini · gemini-3.5-flash-lite", or null when this server has no model key.
  realName: string | null;
  realDisabled: boolean;
  realTitle: string;
  privacy: string;
  reading: boolean;
  // The reading has taken longer than a few seconds: a model is thinking.
  slow: boolean;
  problem: CaseTrouble | null;
  // The visitor came back to the text from a later screen, whose button is gone: focus the text.
  returned: boolean;
  onAnalyze: () => void;
  // The one thing a refusal offers to do next, when it is not to fix the text.
  onRecover: (kind: ProblemKind) => void;
}) {
  const ids = useId();
  const view = useView();
  const words = COMPOSER[view];
  const plain = view === "plain";
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (returned) field.current?.focus();
  }, [returned]);
  const length = text.trim().length;
  const trouble = length === 0 ? "" : textProblem(text, limits, view);
  const blocked = reading || textProblem(text, limits, view) !== "";
  const aiRead = agents === "real" && !realDisabled;
  const status = reading
    ? slow
      ? words.slow
      : aiRead
        ? words.readingAi
        : words.readingScript
    : "";
  const help = realDisabled
    ? words.noAi
    : agents === "real"
      ? words.aiHelp
      : words.scriptHelp;
  return (
    <form
      className="case-composer"
      aria-label={words.formLabel}
      data-words={view}
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) onAnalyze();
      }}
    >
      <label className="case-label" htmlFor={`${ids}-text`}>
        {words.textLabel}
      </label>
      {plain && (
        <>
          <p className="case-help" id={`${ids}-help`}>
            {words.help} {limitsLine(view, limits.text_min, limits.text_max)}
          </p>
          <p className="case-example">
            <strong>{words.exampleLabel}:</strong> {words.example}
          </p>
        </>
      )}
      <textarea
        ref={field}
        id={`${ids}-text`}
        className="case-text"
        value={text}
        rows={6}
        maxLength={limits.text_max + 200}
        readOnly={reading}
        aria-describedby={`${ids}-count${plain ? ` ${ids}-help` : ""}`}
        placeholder={words.placeholder}
        onChange={(event) => onText(event.target.value)}
      />
      <p
        className="case-count"
        id={`${ids}-count`}
        data-problem={trouble !== ""}
      >
        <span className={plain ? undefined : "mono"}>
          {countLine(view, length, limits.text_max)}
        </span>
        {trouble && <span> · {trouble}</span>}
      </p>
      <div className="case-actions">
        {plain && (
          <p className="case-label" id={`${ids}-who`}>
            {words.whoLabel}
          </p>
        )}
        <div
          className="segmented"
          role="radiogroup"
          {...(plain
            ? { "aria-labelledby": `${ids}-who` }
            : { "aria-label": words.whoLabel })}
        >
          <label data-checked={agents === "scripted"}>
            <input
              type="radio"
              name={`${ids}-agents`}
              checked={agents === "scripted"}
              disabled={reading}
              onChange={() => onAgents("scripted")}
            />
            <Bot size={18} aria-hidden="true" />
            {words.script}
          </label>
          <label
            data-checked={agents === "real"}
            data-disabled={realDisabled}
            title={plain ? undefined : realTitle}
          >
            <input
              type="radio"
              name={`${ids}-agents`}
              checked={agents === "real"}
              disabled={realDisabled || reading}
              onChange={() => onAgents("real")}
            />
            <BrainCircuit size={18} aria-hidden="true" />
            {words.ai}
            {!plain && realName && <small className="mono">{realName}</small>}
          </label>
        </div>
        {plain && <p className="case-note">{help}</p>}
        <button className="launch" type="submit" disabled={blocked}>
          {reading ? (
            <Loader size={26} className="spin" aria-hidden="true" />
          ) : (
            <ScanSearch size={26} aria-hidden="true" />
          )}
          <span>{reading ? words.reading : words.submit}</span>
        </button>
      </div>
      {plain ? (
        <>
          <p className="case-status" role="status">
            {status}
          </p>
          {/* The one sentence about what is kept and for how long: a "forget my data" link goes after it. */}
          <p className="launch-note case-privacy" data-case-privacy="true">
            {privacy}
          </p>
        </>
      ) : (
        <p className="launch-note" role="status">
          {reading ? status : privacy}
        </p>
      )}
      {problem && (
        <CaseProblem
          problem={problem.error}
          kind={problem.kind}
          onAction={() =>
            problem.kind === "text"
              ? field.current?.focus()
              : onRecover(problem.kind)
          }
        />
      )}
    </form>
  );
}
