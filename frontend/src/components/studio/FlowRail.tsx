import {
  BookOpen,
  Repeat2,
  ScanLine,
  ShieldCheck,
  Swords,
  Target,
} from "lucide-react";
import type { CSSProperties } from "react";

const STEPS = [
  { label: "Plan", icon: Target, hint: "The Strategist drafts a plan." },
  {
    label: "Attack",
    icon: Swords,
    hint: "The Nemesis picks tests built to break it.",
  },
  {
    label: "Prove",
    icon: ScanLine,
    hint: "The Verifier executes every attack. Nothing is guessed.",
  },
  {
    label: "Fix",
    icon: ShieldCheck,
    hint: "The plan is revised until the evidence passes.",
  },
  {
    label: "Learn",
    icon: BookOpen,
    hint: "Only proven failures are stored in Hindsight.",
  },
  {
    label: "Reuse",
    icon: Repeat2,
    hint: "A new world starts with those lessons.",
  },
];

// The whole product in six icons. A pulse walks the steps in order; the sentences are tooltips.
export function FlowRail() {
  return (
    <ol className="flow" aria-label="How it works">
      {STEPS.map(({ label, icon: Icon, hint }, index) => (
        <li key={label} title={hint} style={{ "--i": index } as CSSProperties}>
          <span className="flow-icon">
            <Icon size={18} aria-hidden="true" />
          </span>
          <span className="flow-label">{label}</span>
          <span className="sr-only">. {hint}</span>
        </li>
      ))}
    </ol>
  );
}
