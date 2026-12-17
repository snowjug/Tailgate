import {
  BrainCircuit,
  FlaskConical,
  Film,
  Radio,
  type LucideIcon,
} from "lucide-react";

export type Provenance = "live" | "recorded" | "scripted" | "real-model";

interface Meta {
  icon: LucideIcon;
  text: string;
  hint: string;
}

// Honesty as a compact badge: the long form is a tooltip and lives in the details drawer.
const META: Record<Provenance, Meta> = {
  live: {
    icon: Radio,
    text: "Live",
    hint: "Read from the real Hindsight bank just now",
  },
  recorded: {
    icon: Film,
    text: "Recorded",
    hint: "Recorded lessons, scripted memory fixture, not a live Hindsight query",
  },
  scripted: {
    icon: FlaskConical,
    text: "Scripted",
    hint: "Scripted fixture: no Hindsight call was made",
  },
  "real-model": {
    icon: BrainCircuit,
    text: "Real model",
    hint: "Answered by the real model",
  },
};

export function ProvenanceBadge({ kind }: { kind: Provenance }) {
  const { icon: Icon, text, hint } = META[kind];
  return (
    <span className={`v-badge v-badge-${kind}`} title={hint}>
      <Icon size={14} aria-hidden="true" />
      {text}
      <span className="sr-only">{`: ${hint}`}</span>
    </span>
  );
}
