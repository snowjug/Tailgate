import { CircleHelp, Command, GitBranch } from "lucide-react";
import type { ReactNode } from "react";
import { TOUR_COPY, shellWords } from "../../copy/ui";
import { useView } from "../../copy/view";
import { ViewSwitch } from "./ViewSwitch";

// The only chrome at the top: the name, what kind of run this is, the lamps. No bar, no title:
// every place names itself in its own words.
export function Rail({
  onHome,
  onPalette,
  onTour,
  children,
}: {
  onHome: () => void;
  onPalette: () => void;
  onTour: () => void;
  children: ReactNode;
}) {
  const shell = shellWords(useView());
  return (
    <header className="rail">
      <button className="wordmark" onClick={onHome} aria-label={shell.wordmark}>
        <span className="wordmark-mark" aria-hidden="true">
          <GitBranch size={18} strokeWidth={2.6} />
        </span>
        <span className="wordmark-name" aria-hidden="true">
          tailgate<i>.</i>
        </span>
      </button>
      <div className="rail-right">
        {children}
        <ViewSwitch where="rail" />
        <button
          className="rail-key rail-tour"
          onClick={onTour}
          aria-label={TOUR_COPY.open}
          title={TOUR_COPY.open}
        >
          <CircleHelp size={16} aria-hidden="true" />
        </button>
        <button
          className="rail-key rail-palette"
          onClick={onPalette}
          aria-label={shell.paletteOpen}
          aria-keyshortcuts="Control+K Meta+K"
        >
          <Command size={16} aria-hidden="true" />
          <kbd aria-hidden="true">K</kbd>
        </button>
      </div>
    </header>
  );
}
