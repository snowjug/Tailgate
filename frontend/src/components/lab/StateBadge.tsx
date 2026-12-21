import { Hourglass, TriangleAlert } from "lucide-react";
import { labWords } from "../../copy/lab";
import { fill } from "../../copy/template";
import { useView } from "../../copy/view";
import type { EntryState } from "../../types";
import { Ring } from "./Ring";

// Honesty as a glanceable badge: a benchmark still being measured, or one that failed validation.
// Next to a verdict it says the word; on a chip it is the ring and n/target, named for readers. The
// Plain view tells a test being measured or paused from one that stopped early or is simply not
// finished; the Technical view says "Incomplete" for all of them, as it always has.
export function StateBadge({
  state,
  pairs,
  target,
  live = false,
  liveStatus = null,
  word = false,
}: {
  state: EntryState;
  pairs: number | null;
  target: number | null;
  live?: boolean;
  liveStatus?: "running" | "paused" | null;
  word?: boolean;
}) {
  const view = useView();
  const words = labWords(view).badge;
  if (state === "invalid")
    return (
      <span className="lab-badge" data-kind="invalid">
        <TriangleAlert size={13} aria-hidden="true" />
        {words.invalid}
      </span>
    );
  if (state === "complete") return null;
  const known = pairs !== null && Boolean(target);
  const said =
    view === "technical"
      ? words.incomplete
      : state === "incomplete"
        ? words.stopped
        : liveStatus === "running"
          ? words.running
          : liveStatus === "paused"
            ? words.paused
            : words.incomplete;
  return (
    <span
      className="lab-badge"
      data-kind="incomplete"
      data-live={live}
      role="img"
      aria-label={
        known ? fill(words.incompleteOf, { word: said, pairs, target }) : said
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
      {word && said}
    </span>
  );
}
