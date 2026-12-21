import {
  BrainCircuit,
  FlaskConical,
  Film,
  Radio,
  type LucideIcon,
} from "lucide-react";
import { vaultWords, type BadgeKind } from "../../copy/vault";
import { useView } from "../../copy/view";

export type Provenance = BadgeKind;

const ICON: Record<Provenance, LucideIcon> = {
  live: Radio,
  recorded: Film,
  scripted: FlaskConical,
  agents: FlaskConical,
  "real-model": BrainCircuit,
};

// Honesty as a compact badge: the long form is a tooltip and lives in the details drawer.
export function ProvenanceBadge({ kind }: { kind: Provenance }) {
  const { text, hint } = vaultWords(useView()).badges[kind];
  const Icon = ICON[kind];
  return (
    <span className={`v-badge v-badge-${kind}`} title={hint}>
      <Icon size={14} aria-hidden="true" />
      {text}
      <span className="sr-only">{`: ${hint}`}</span>
    </span>
  );
}
