import { Command, GitBranch } from "lucide-react";
import type { ReactNode } from "react";

// The only chrome at the top: the name, what kind of run this is, the lamps. No bar, no title:
// every place names itself in its own words.
export function Rail({
  onHome,
  onPalette,
  children,
}: {
  onHome: () => void;
  onPalette: () => void;
  children: ReactNode;
}) {
  return (
    <header className="rail">
      <button
        className="wordmark"
        onClick={onHome}
        aria-label="Tailgate. Go to the Decision Studio"
      >
        <span className="wordmark-mark" aria-hidden="true">
          <GitBranch size={18} strokeWidth={2.6} />
        </span>
        <span className="wordmark-name" aria-hidden="true">
          tailgate<i>.</i>
        </span>
      </button>
      <div className="rail-right">
        {children}
        <button
          className="rail-key"
          onClick={onPalette}
          aria-label="Open the command palette"
          aria-keyshortcuts="Control+K Meta+K"
        >
          <Command size={16} aria-hidden="true" />
          <kbd aria-hidden="true">K</kbd>
        </button>
      </div>
    </header>
  );
}
