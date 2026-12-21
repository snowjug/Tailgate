import { Bot, BrainCircuit, ListChecks } from "lucide-react";
import { SOURCE_COPY } from "../../copy/cases";
import { useView, type ViewMode } from "../../copy/view";
import { sourceLine } from "../../lib/cases";
import type { AnalysisSource } from "../../types";

// Who wrote the analysis, as a badge in the vocabulary of the others: a model (its words are
// its own), the scripted agents' keyword table, or that same table answering because no model
// answer could be used. The sentence is the tooltip and the accessible name. Plain names no model.
export function CaseSource({
  source,
  model,
  view,
}: {
  source: AnalysisSource;
  model: string;
  view?: ViewMode;
}) {
  const current = useView();
  const shown = view ?? current;
  const Icon =
    source === "model"
      ? BrainCircuit
      : source === "scripted"
        ? Bot
        : ListChecks;
  const label = SOURCE_COPY[shown][source].label;
  const sentence = sourceLine(source, model, shown);
  return (
    <span
      className="provenance"
      data-kind={source === "model" ? "real" : "scripted"}
      title={sentence}
    >
      <Icon size={14} aria-hidden="true" />
      <span className="provenance-label">{label}</span>
      <span className="sr-only">. {sentence}</span>
    </span>
  );
}
