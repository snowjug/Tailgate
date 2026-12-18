import {
  ArrowRight,
  ChevronRight,
  CircleCheck,
  CircleX,
  Layers,
  Loader,
  RotateCw,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { headlineOf } from "../../lib/headline";
import type { RoundView, RunView } from "../../lib/runView";
import { TEST_STATE_WORD, testStateOf } from "../../lib/testState";
import { useModal } from "../../session/useModal";
import { RoundChanges } from "../memory/ChangeLines";
import { RoundCard } from "./RoundCard";
import { RoundThumb } from "./RoundThumb";

// One round in the booth: its still, the number it is remembered by before and after the fix, the
// tests it ran, and a sheet with the whole account (plans, attacks, evidence, revision) one tap away.
export function RoundTile({
  round,
  view,
}: {
  round: RoundView;
  view: RunView;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useModal(sheet, open);
  const headline = headlineOf(round);
  const converged = view.converged?.round === round.number;
  const stoppedEarly =
    converged &&
    view.converged !== null &&
    round.number < view.request.max_rounds;
  return (
    <section className="tile-card" aria-labelledby={`round-${round.number}`}>
      <header className="tile-head">
        <h2 id={`round-${round.number}`}>Round {round.number}</h2>
        <span
          className="chip plan-chip"
          title={`Attacking plan v${round.planVersion}`}
        >
          <Layers size={14} aria-hidden="true" />v{round.planVersion}
        </span>
        {round.resumedAfter !== null && (
          <span
            className="chip"
            title={`The run resumed after round ${round.resumedAfter} from its saved record.`}
          >
            <RotateCw size={14} aria-hidden="true" />
            Resumed
          </span>
        )}
        {converged && view.converged && (
          <span
            className="chip good-chip"
            role="status"
            title={`All ${view.converged.tests} catalog tests ran and pass.${
              stoppedEarly
                ? ` The run stopped early: rounds ${round.number + 1} to ${view.request.max_rounds} were not needed.`
                : ""
            }`}
          >
            <CircleCheck size={14} aria-hidden="true" />
            Converged
          </span>
        )}
        <button
          type="button"
          className="secondary compact tile-more"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Details
          <span className="sr-only"> of round {round.number}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </header>

      <RoundThumb round={round} />

      {headline ? (
        <div className="headline" data-tone={headline.tone}>
          <p className="headline-numbers">
            <span className="num">
              <span className="sr-only">Measured: </span>
              {headline.before}
            </span>
            {headline.after !== null && (
              <>
                <ArrowRight size={30} aria-hidden="true" />
                <span
                  className="num after"
                  data-held={headline.held === false ? "false" : undefined}
                >
                  <span className="sr-only">
                    {headline.held === false
                      ? "After the fix, still failing: "
                      : "After the fix: "}
                  </span>
                  {headline.after}
                </span>
              </>
            )}
          </p>
          <p className="headline-label">{headline.label}</p>
        </div>
      ) : (
        <p className="headline-wait" role="status">
          <Loader size={18} className="spin" aria-hidden="true" />
          Judging
        </p>
      )}

      <RoundChanges
        round={round}
        settled={view.phase !== "running" && view.phase !== "queued"}
      />

      <ul className="tile-tests" aria-label={`Tests in round ${round.number}`}>
        {round.tests.map((row) => {
          const state = testStateOf(row);
          return (
            <li
              key={row.testId}
              data-state={state}
              title={`${row.testId}: ${TEST_STATE_WORD[state]}`}
            >
              {state === "running" ? (
                <Loader size={14} className="spin" aria-hidden="true" />
              ) : (
                <>
                  {row.result?.passed ? (
                    <CircleCheck size={14} aria-hidden="true" />
                  ) : (
                    <CircleX size={14} aria-hidden="true" />
                  )}
                  {row.rerun && (
                    <>
                      <ArrowRight size={12} aria-hidden="true" />
                      {row.rerun.passed ? (
                        <CircleCheck size={14} aria-hidden="true" />
                      ) : (
                        <CircleX size={14} aria-hidden="true" />
                      )}
                    </>
                  )}
                </>
              )}
              <span className="mono">{row.testId}</span>
              <span className="sr-only">. {TEST_STATE_WORD[state]}</span>
            </li>
          );
        })}
      </ul>

      <dialog
        ref={sheet}
        className="sheet round-sheet"
        aria-label={`Round ${round.number} in full`}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === sheet.current) setOpen(false);
        }}
      >
        <div className="sheet-head">
          <h2>Round {round.number} in full</h2>
          <button
            className="icon-button"
            onClick={() => setOpen(false)}
            aria-label="Close"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <RoundCard round={round} view={view} />
      </dialog>
    </section>
  );
}
