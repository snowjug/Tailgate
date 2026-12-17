import {
  BookOpen,
  Compass,
  Loader,
  ShieldCheck,
  ShieldX,
  Swords,
  type LucideIcon,
} from "lucide-react";
import { ICON_STROKE } from "./NodeCard";

interface Chip {
  icon: LucideIcon;
  word: string;
  tone: "cyan" | "rose" | "emerald" | "violet";
  hint: string;
  running?: boolean;
}

const CHIPS: Chip[] = [
  {
    icon: Compass,
    word: "Strategist",
    tone: "cyan",
    hint: "Drafts the plan and revises it after a failure",
  },
  {
    icon: Swords,
    word: "Nemesis",
    tone: "rose",
    hint: "Chooses the test that attacks the plan",
  },
  {
    icon: ShieldCheck,
    word: "Verifier",
    tone: "emerald",
    hint: "Executes each test and rules on it",
  },
  {
    icon: BookOpen,
    word: "Historian",
    tone: "violet",
    hint: "Recalls verified lessons and stores new ones",
  },
  {
    icon: ShieldCheck,
    word: "Pass",
    tone: "emerald",
    hint: "Passed, or fixed by a later plan",
  },
  {
    icon: ShieldX,
    word: "Fail",
    tone: "rose",
    hint: "The invariant was violated",
  },
  {
    icon: Loader,
    word: "Running",
    tone: "cyan",
    hint: "The Verifier is executing it",
    running: true,
  },
];

// The four agents, then the three verdicts: an icon and one word each, the explanation on hover.
export function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      {CHIPS.map(({ icon: Icon, word, tone, hint, running }) => (
        <li
          key={word}
          className={`lg t-${tone}${running ? " dashed" : ""}`}
          title={hint}
        >
          <Icon size={14} strokeWidth={ICON_STROKE} aria-hidden="true" />
          {word}
        </li>
      ))}
    </ul>
  );
}
