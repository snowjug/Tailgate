import { Bot, BrainCircuit, CloudOff, Loader, ScanSearch } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { textProblem } from "../../lib/cases";
import type { FriendlyError } from "../../lib/errors";
import type { CasesHealth } from "../../types";
import { StateCard } from "../StateCard";

export type Agents = "real" | "scripted";

// The first screen of a case: the text, who reads it, and one action. Nothing is sent until
// Analyze; the line beside it says where the text goes.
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
  problem: FriendlyError | null;
  // The visitor came back to the text from a later screen, whose button is gone: focus the text.
  returned: boolean;
  onAnalyze: () => void;
}) {
  const ids = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (returned) field.current?.focus();
  }, [returned]);
  const trouble = text.trim().length === 0 ? "" : textProblem(text, limits);
  const blocked = reading || textProblem(text, limits) !== "";
  return (
    <form
      className="case-composer"
      aria-label="Your own case"
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) onAnalyze();
      }}
    >
      <label className="case-label" htmlFor={`${ids}-text`}>
        Describe your system and what worries you
      </label>
      <textarea
        ref={field}
        id={`${ids}-text`}
        className="case-text"
        value={text}
        rows={6}
        maxLength={limits.text_max + 200}
        readOnly={reading}
        aria-describedby={`${ids}-count`}
        placeholder="A hospital bed reservation system where two nurses can assign the last free bed at the same moment…"
        onChange={(event) => onText(event.target.value)}
      />
      <p
        className="case-count"
        id={`${ids}-count`}
        data-problem={trouble !== ""}
      >
        <span className="mono">
          {text.trim().length} / {limits.text_max}
        </span>
        {trouble && <span> · {trouble}</span>}
      </p>
      <div className="case-actions">
        <div className="segmented" role="radiogroup" aria-label="Agents">
          <label data-checked={agents === "scripted"}>
            <input
              type="radio"
              name={`${ids}-agents`}
              checked={agents === "scripted"}
              disabled={reading}
              onChange={() => onAgents("scripted")}
            />
            <Bot size={18} aria-hidden="true" />
            Scripted
          </label>
          <label
            data-checked={agents === "real"}
            data-disabled={realDisabled}
            title={realTitle}
          >
            <input
              type="radio"
              name={`${ids}-agents`}
              checked={agents === "real"}
              disabled={realDisabled || reading}
              onChange={() => onAgents("real")}
            />
            <BrainCircuit size={18} aria-hidden="true" />
            Real model
            {realName && <small className="mono">{realName}</small>}
          </label>
        </div>
        <button className="launch" type="submit" disabled={blocked}>
          {reading ? (
            <Loader size={26} className="spin" aria-hidden="true" />
          ) : (
            <ScanSearch size={26} aria-hidden="true" />
          )}
          <span>{reading ? "Reading" : "Analyze my case"}</span>
        </button>
      </div>
      <p className="launch-note" role="status">
        {reading
          ? slow
            ? "Still reading: a model can take up to a minute."
            : "Reading your case…"
          : privacy}
      </p>
      {problem && (
        <StateCard
          icon={CloudOff}
          tone="error"
          title={problem.title}
          hint={problem.hint}
        >
          {problem.message}
        </StateCard>
      )}
    </form>
  );
}
