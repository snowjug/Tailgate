import { Bot, BrainCircuit, ListChecks } from "lucide-react";
import { sourceLine } from "../../lib/cases";
import type { AnalysisSource } from "../../types";

// Who wrote the analysis, as a badge in the vocabulary of the others: a model (its words are
// its own), the scripted agents' keyword table, or that same table answering because no model
// answer could be used. The sentence is the tooltip and the accessible name.
export function CaseSource({
  source,
  model,
}: {
  source: AnalysisSource;
  model: string;
}) {
  const [Icon, label] =
    source === "model"
      ? [BrainCircuit, "Model-written"]
      : source === "scripted"
        ? [Bot, "Scripted"]
        : [ListChecks, "Keyword fallback"];
  return (
    <span
      className="provenance"
      data-kind={source === "model" ? "real" : "scripted"}
      title={sourceLine(source, model)}
    >
      <Icon size={14} aria-hidden="true" />
      <span className="provenance-label">{label}</span>
      <span className="sr-only">. {sourceLine(source, model)}</span>
    </span>
  );
}
