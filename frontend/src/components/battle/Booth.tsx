import { RotateCw } from "lucide-react";
import { useEffect, useRef } from "react";
import type { RunView } from "../../lib/runView";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";
import { RoundTile } from "./RoundTile";

// The rounds side by side, in the order they were played. The strip scrolls sideways and each
// round snaps into place; a round that arrives while the strip is watched is brought into view.
export function Booth({ view }: { view: RunView }) {
  const strip = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const count = view.rounds.length;
  const seen = useRef(count);
  useEffect(() => {
    if (count > seen.current)
      strip.current?.scrollTo?.({
        left: strip.current.scrollWidth,
        behavior: reduced ? "auto" : "smooth",
      });
    seen.current = count;
  }, [count, reduced]);
  return (
    <div
      className="booth"
      ref={strip}
      role="group"
      aria-label="Rounds"
      tabIndex={0}
    >
      {view.rounds.map((round) => (
        <RoundTile key={round.number} round={round} view={view} />
      ))}
      {view.pendingResume !== null && (
        <span
          className="chip booth-resume"
          title={`The run resumed after round ${view.pendingResume} from its saved record.`}
        >
          <RotateCw size={14} aria-hidden="true" />
          Resumed
        </span>
      )}
    </div>
  );
}
