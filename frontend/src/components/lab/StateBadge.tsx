import { Hourglass, TriangleAlert } from "lucide-react";
import type { EntryState } from "../../types";
import { Ring } from "./Ring";

// Honesty as a glanceable badge: a benchmark still being measured, or one that failed validation.
export function StateBadge({
  state,
  pairs,
  target,
  live = false,
}: {
  state: EntryState;
  pairs: number | null;
  target: number | null;
  live?: boolean;
}) {
  if (state === "invalid")
    return (
      <span className="lab-badge" data-kind="invalid">
        <TriangleAlert size={13} aria-hidden="true" />
        Invalid
      </span>
    );
  if (state === "complete") return null;
  const progress =
    pairs !== null && target ? (
      <>
        <Ring share={pairs / target} size={16} />
        <b>
          {pairs}/{target}
        </b>
      </>
    ) : (
      <Hourglass size={13} aria-hidden="true" />
    );
  return (
    <span className="lab-badge" data-kind="incomplete" data-live={live}>
      {progress}
      Incomplete
    </span>
  );
}
