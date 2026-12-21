import { X } from "lucide-react";
import { useRef } from "react";
import { useView } from "../../copy/view";
import { runChanges } from "../../lib/changes";
import { useModal } from "../../session/useModal";
import type { RunSession } from "../../session/useRunSession";
import { RoundStories } from "../battle/RoundStories";
import { ChangeLines } from "./ChangeLines";
import { MemoryBlockFor } from "./MemoryBlockFor";
import { PairCompare } from "./PairCompare";

// "What changed", opened from the Arena: the pair's numbers when there are two runs, what memory
// did in the run on stage, and one short account for each round. The same account sits on the
// Battle Room's round tiles; here it is all in one place, after the run. The Plain view tells each
// round as the Results screen does, one small story per round.
export function ChangesSheet({
  run,
  open,
  onClose,
  onLab,
}: {
  run: RunSession;
  open: boolean;
  onClose: () => void;
  onLab: () => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  useModal(sheet, open);
  const plain = useView() === "plain";
  const { view, views, session } = run;
  return (
    <dialog
      ref={sheet}
      className="sheet changes-sheet"
      aria-label="What changed"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === sheet.current) onClose();
      }}
    >
      <div className="sheet-head">
        <h2>What changed</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {open && view && (
        <>
          {session.pair && (
            <PairCompare off={views[0]} on={views[1]} onLab={onLab} />
          )}
          <MemoryBlockFor run={run} />
          {plain ? (
            view.rounds.length > 0 && <RoundStories view={view} />
          ) : (
            <section aria-label="Round by round" className="changes-rounds">
              {runChanges(view).map((change) => (
                <div key={change.round}>
                  <h3>Round {change.round}</h3>
                  <ChangeLines lines={change.lines} />
                </div>
              ))}
              {view.rounds.length === 0 && (
                <p className="memory-none">
                  The first round has not been judged yet.
                </p>
              )}
            </section>
          )}
        </>
      )}
    </dialog>
  );
}
