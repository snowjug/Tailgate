import { GitCompareArrows, Lightbulb, ShieldCheck } from "lucide-react";
import { levelWords, type Author, type Level } from "../../copy/cases";
import { useView, type ViewMode } from "../../copy/view";

const ICON = {
  proved: ShieldCheck,
  mapped: GitCompareArrows,
  hypothetical: Lightbulb,
} as const;

// The label of one of the three kinds of statement. Technical: PROVED, MAPPED or HYPOTHETICAL. Plain:
// "We tested this", "We compared it with a similar situation" or "An AI's guess, not tested", each
// with an icon. Colour never carries the kind alone: the words are always there, with what the kind
// means as the tooltip. `ahead` is the label on the card, before anything has run. A report that
// shows the Technical view inside the Plain one asks for it with `view`.
export function LevelTag({
  level,
  author = "ai",
  ahead = false,
  view,
}: {
  level: Level;
  author?: Author;
  ahead?: boolean;
  view?: ViewMode;
}) {
  const current = useView();
  const shown = view ?? current;
  const words = levelWords(shown, level, author);
  const Icon = ICON[level];
  return (
    <span
      className="level"
      data-level={level}
      data-words={shown}
      title={ahead ? (words.aheadMeaning ?? words.meaning) : words.meaning}
    >
      {shown === "plain" && <Icon size={16} aria-hidden="true" />}
      {ahead ? words.ahead : words.word}
    </span>
  );
}
