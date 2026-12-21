import { BookOpen, BookX } from "lucide-react";
import { pairWords } from "../../copy/memory";
import { useView } from "../../copy/view";
import type { RunSession } from "../../session/useRunSession";

// The two runs of a pair, one tap apart: the Battle Room shows the one that is chosen here. A
// chapter is stored with the builders' label; Plain names the two runs from their place.
export function PairTabs({ run }: { run: RunSession }) {
  const mode = useView();
  const words = pairWords(mode);
  const { session } = run;
  return (
    <div
      className="chapter-row pair-tabs"
      role="group"
      aria-label={words.group}
    >
      {session.chapters.map((entry, index) => {
        const Icon = index === 0 ? BookX : BookOpen;
        const label =
          mode === "plain" ? (index === 0 ? words.off : words.on) : entry.label;
        return (
          <button
            key={entry.key}
            type="button"
            className="chapter-chip"
            aria-pressed={session.active === index}
            disabled={!entry.record}
            onClick={() => run.select(index)}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
