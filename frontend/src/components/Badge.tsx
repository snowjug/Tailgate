import { Bot, BrainCircuit, Clapperboard } from "lucide-react";
import { badgeWords } from "../copy/ui";
import { useView } from "../copy/view";
import type { Provenance } from "../lib/provenance";

const ICON: Record<Provenance, typeof Bot | null> = {
  scripted: Bot,
  recorded: Clapperboard,
  live: null,
  real: BrainCircuit,
};

// Honesty as a glanceable badge: one icon and one or two words. The sentence is the tooltip.
export function Badge({
  kind,
  label,
  detail,
}: {
  kind: Provenance;
  label?: string;
  detail?: string;
}) {
  const view = useView();
  const { label: word, sentence } = badgeWords(view, kind);
  const Icon = ICON[kind];
  return (
    <span
      className="provenance"
      data-kind={kind}
      title={`${sentence}${detail && view === "technical" ? ` ${detail}` : ""}`}
    >
      {Icon ? (
        <Icon size={14} aria-hidden="true" />
      ) : (
        <span className="live-dot" aria-hidden="true" />
      )}
      <span className="provenance-label">{label ?? word}</span>
    </span>
  );
}
