import { Columns2 } from "lucide-react";
import { pairWords } from "../../copy/memory";
import { fill } from "../../copy/template";
import { useView } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import { listOf } from "../../lib/changes";
import { readPair } from "../../lib/pair";
import type { RunView } from "../../lib/runView";

// The protections one plan has and the other has not: their ids as code in Technical, their names
// in Plain.
function Ids({ ids, none }: { ids: string[]; none: string }) {
  if (!ids.length) return none;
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

function Names({ ids, none }: { ids: string[]; none: string }) {
  if (!ids.length) return none;
  return (
    <ul className="pair-names">
      {ids.map((id) => (
        <li key={id}>{wordsFor("plain").counter(id).name}</li>
      ))}
    </ul>
  );
}

// The same decision with Memory OFF and Memory ON, side by side. Every number is the Verifier's or
// the run's own, the sentences say when there is no difference and when Memory ON did worse, and
// it is always labelled what it is: one pair of runs, not a benchmark. In Plain the answer comes
// first, as one sentence that begins "In this one comparison", and a link leads to the Lab.
export function PairCompare({
  off,
  on,
  onLab,
}: {
  off: RunView | null;
  on: RunView | null;
  onLab: () => void;
}) {
  const mode = useView();
  const words = pairWords(mode);
  const plain = mode === "plain";
  const reading = readPair(off, on, mode);
  return (
    <section
      className="pair-compare glass"
      aria-labelledby="pair-compare-title"
      data-mode={mode}
      data-testid="pair-compare"
    >
      <header className="pair-head">
        <h2 id="pair-compare-title">
          <Columns2 size={18} aria-hidden="true" />
          {words.title}
        </h2>
        <span className="chip">{words.tag}</span>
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
            <caption className="sr-only">{words.caption}</caption>
            <thead>
              <tr>
                <td />
                <th scope="col">{words.off}</th>
                <th scope="col">{words.on}</th>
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
                <th scope="row">{words.rows.plan}</th>
                <td>
                  {plain ? (
                    <Names ids={reading.delta.plan.onlyOff} none={words.none} />
                  ) : (
                    <Ids ids={reading.delta.plan.onlyOff} none={words.none} />
                  )}
                </td>
                <td>
                  {plain ? (
                    <Names ids={reading.delta.plan.onlyOn} none={words.none} />
                  ) : (
                    <Ids ids={reading.delta.plan.onlyOn} none={words.none} />
                  )}
                </td>
              </tr>
            </tbody>
          </table>
          {words.how && (
            <details className="pair-how">
              <summary>{words.how.summary}</summary>
              {words.how.body.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </details>
          )}
        </>
      ) : (
        <>
          <p className="pair-headline" role="status">
            {reading.why}
          </p>
          <p className="pair-detail">
            {fill(words.where, {
              off: off ? words.phase[off.phase] : words.phase.notStarted,
              on: on ? words.phase[on.phase] : words.phase.notStarted,
            })}
          </p>
        </>
      )}
      <footer className="pair-foot">
        <button type="button" className="link-button" onClick={onLab}>
          {words.lab}
        </button>
      </footer>
    </section>
  );
}
