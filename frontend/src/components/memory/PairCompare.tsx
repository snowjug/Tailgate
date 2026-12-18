import { Columns2 } from "lucide-react";
import { listOf } from "../../lib/changes";
import { readPair } from "../../lib/pair";
import type { RunView } from "../../lib/runView";

function Ids({ ids }: { ids: string[] }) {
  if (!ids.length) return "none";
  return listOf(ids).map((part, index) =>
    typeof part === "string" ? (
      part
    ) : (
      <code key={index} className="mono">
        {part.id}
      </code>
    ),
  );
}

const WORD: Record<RunView["phase"], string> = {
  queued: "waiting to start",
  running: "running",
  completed: "finished",
  failed: "failed",
  interrupted: "interrupted",
};

// The same decision with Memory OFF and Memory ON, side by side. Every number is the Verifier's or
// the run's own, the sentences say when there is no difference and when Memory ON did worse, and
// it is always labelled what it is: one pair of runs, not a benchmark.
export function PairCompare({
  off,
  on,
  onLab,
}: {
  off: RunView | null;
  on: RunView | null;
  onLab: () => void;
}) {
  const reading = readPair(off, on);
  return (
    <section
      className="pair-compare glass"
      aria-labelledby="pair-compare-title"
      data-testid="pair-compare"
    >
      <header className="pair-head">
        <h2 id="pair-compare-title">
          <Columns2 size={18} aria-hidden="true" />
          Memory OFF against Memory ON
        </h2>
        <span className="chip">One pair of runs, not a benchmark</span>
      </header>
      {reading.ready ? (
        <>
          <p className="pair-headline" role="status">
            {reading.delta.headline}
          </p>
          {reading.delta.details.map((line) => (
            <p key={line} className="pair-detail">
              {line}
            </p>
          ))}
          {reading.delta.notAlike && (
            <p className="pair-detail">{reading.delta.notAlike}</p>
          )}
          <table className="pair-table">
            <caption className="sr-only">
              The two runs of one decision, side by side
            </caption>
            <thead>
              <tr>
                <td />
                <th scope="col">Memory OFF</th>
                <th scope="col">Memory ON</th>
              </tr>
            </thead>
            <tbody>
              {reading.delta.rows.map((row) => (
                <tr key={row.key} data-same={row.same}>
                  <th scope="row">{row.label}</th>
                  <td>{row.off}</td>
                  <td>{row.on}</td>
                </tr>
              ))}
              <tr
                data-same={
                  reading.delta.plan.onlyOff.length === 0 &&
                  reading.delta.plan.onlyOn.length === 0
                }
              >
                <th scope="row">Countermeasures only in this plan</th>
                <td>
                  <Ids ids={reading.delta.plan.onlyOff} />
                </td>
                <td>
                  <Ids ids={reading.delta.plan.onlyOn} />
                </td>
              </tr>
            </tbody>
          </table>
        </>
      ) : (
        <>
          <p className="pair-headline" role="status">
            {reading.why}
          </p>
          <p className="pair-detail">
            Memory OFF: {off ? WORD[off.phase] : "not started"}. Memory ON:{" "}
            {on ? WORD[on.phase] : "not started"}.
          </p>
        </>
      )}
      <footer className="pair-foot">
        <button type="button" className="link-button" onClick={onLab}>
          The benchmarks are in the Lab
        </button>
      </footer>
    </section>
  );
}
