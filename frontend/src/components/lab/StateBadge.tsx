import { Hourglass, TriangleAlert } from "lucide-react";
import type { EntryState } from "../../types";
import { Ring } from "./Ring";

// Honesty as a glanceable badge: a benchmark still being measured, or one that failed validation.
// Next to a verdict it says the word; on a chip it is the ring and n/target, named for readers.
export function StateBadge({
  state,
  pairs,
  target,
  live = false,
  word = false,
}: {
  state: EntryState;
  pairs: number | null;
  target: number | null;
  live?: boolean;
  word?: boolean;
}) {
  if (state === "invalid")
    return (
      <span className="lab-badge" data-kind="invalid">
        <TriangleAlert size={13} aria-hidden="true" />
        Invalid
      </span>
    );
  if (state === "complete") return null;
  const known = pairs !== null && Boolean(target);
  return (
    <span
      className="lab-badge"
      data-kind="incomplete"
      data-live={live}
      role="img"
      aria-label={
        known ? `Incomplete, ${pairs} of ${target} pairs` : "Incomplete"
      }
    >
      {known ? (
        <>
          <Ring share={pairs / (target ?? 1)} size={16} />
          <b>
            {pairs}/{target}
          </b>
        </>
      ) : (
        <Hourglass size={13} aria-hidden="true" />
      )}
      {word && "Incomplete"}
    </span>
  );
}
