import { Bot, BrainCircuit, Clapperboard } from "lucide-react";
import type { Provenance } from "../lib/provenance";

const META: Record<
  Provenance,
  { label: string; sentence: string; icon: typeof Bot | null }
> = {
  scripted: {
    label: "Scripted",
    sentence:
      "Scripted agents with the real Verifier. Not model output, never evidence of improvement.",
    icon: Bot,
  },
  recorded: {
    label: "Recorded",
    sentence:
      "A replay of committed records. Nothing here is computed now, and nothing was invented.",
    icon: Clapperboard,
  },
  live: {
    label: "Live",
    sentence: "Running now on this backend. Every step is a real event.",
    icon: null,
  },
  real: {
    label: "Real model",
    sentence: "A real language model on the deterministic Verifier.",
    icon: BrainCircuit,
  },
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
  const { label: word, sentence, icon: Icon } = META[kind];
  return (
    <span
      className="provenance"
      data-kind={kind}
      title={`${sentence}${detail ? ` ${detail}` : ""}`}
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
