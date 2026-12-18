import { BookOpen, BookX } from "lucide-react";
import type { RunSession } from "../../session/useRunSession";

// The two runs of a pair, one tap apart: the Battle Room shows the one that is chosen here.
export function PairTabs({ run }: { run: RunSession }) {
  const { session } = run;
  return (
    <div
      className="chapter-row pair-tabs"
      role="group"
      aria-label="The two runs"
    >
      {session.chapters.map((entry, index) => {
        const Icon = index === 0 ? BookX : BookOpen;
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
            <span>{entry.label}</span>
          </button>
        );
      })}
    </div>
  );
}
