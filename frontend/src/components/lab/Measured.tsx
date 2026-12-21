import { useId } from "react";
import { LAB, MEASURED, MEASURES } from "../../copy/lab";
import { fill } from "../../copy/template";
import { useView } from "../../copy/view";
import {
  directionSentence,
  formatArm,
  formatP,
  shortLabel,
} from "../../lib/lab/metrics";
import type { BenchmarkEntry, MetricRow } from "../../types";
import { metricIcon, OUTCOME_ICON } from "./icons";
import { Tip } from "./Tip";

function Row({ row }: { row: MetricRow }) {
  const copy = MEASURES[row.key]?.plain;
  const Icon = metricIcon(row.key);
  const Mark = OUTCOME_ICON[row.outcome];
  return (
    <li className="measure" data-outcome={row.outcome}>
      <span className="measure-icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <div className="measure-text">
        <h3>
          <Tip
            text={
              <span className="tip-line" data-technical="true">
                {fill(LAB.plain.verdict.technicalName, { name: row.label })}
              </span>
            }
          >
            <span>{shortLabel(row.key, row.label, "plain")}</span>
          </Tip>
        </h3>
        <p>
          {copy && `${copy.what} `}
          {directionSentence(row.direction, "plain")}
        </p>
        {copy?.note && <p className="measure-note">{copy.note}</p>}
      </div>
      <dl className="measure-numbers">
        <div data-arm="off">
          <dt>{MEASURED.off}</dt>
          <dd data-censored={row.off.mean === null}>
            {formatArm(row.key, row.off, "plain")}
          </dd>
        </div>
        <div data-arm="on">
          <dt>{MEASURED.on}</dt>
          <dd data-censored={row.on.mean === null}>
            {formatArm(row.key, row.on, "plain")}
          </dd>
        </div>
      </dl>
      <p className="measure-outcome" data-outcome={row.outcome}>
        <Mark size={16} aria-hidden="true" />
        <span>{LAB.plain.outcome[row.outcome].word}</span>
      </p>
    </li>
  );
}

// What the sign test said about one measure, and the builders' name for it: technical details.
function Technical({ rows }: { rows: MetricRow[] }) {
  const words = LAB.technical.plots;
  return (
    <details className="measured-technical" data-technical="true">
      <summary>{MEASURED.technicalSummary}</summary>
      <p>{MEASURED.technicalLead}</p>
      <dl>
        {rows.map((row) => {
          const {
            pairs,
            positive,
            negative,
            ties,
            p_value,
            smallest_possible_p,
          } = row.sign_test;
          return (
            <div key={row.key}>
              <dt>{shortLabel(row.key, row.label, "plain")}</dt>
              <dd>
                {row.label} <code>{row.key}</code>.{" "}
                {directionSentence(row.direction, "technical")}{" "}
                {fill(words.signHead, { pairs })}{" "}
                {fill(words.signCounts, { positive, negative, ties })}{" "}
                {p_value === null
                  ? words.pUndefined
                  : fill(words.pValue, {
                      p: formatP(p_value),
                      smallest: formatP(smallest_possible_p),
                    })}
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}

// "What we measured": one row for each registered measure, in plain words. Each row says what it
// counts and which way is better, shows the two numbers the server computed, and says how it went
// in words, an icon and a colour. The builders' names stay in the technical details under it.
export function Measured({ entry }: { entry: BenchmarkEntry }) {
  const view = useView();
  const heading = useId();
  const rows = entry.analysis?.metrics ?? [];
  if (view !== "plain" || rows.length === 0) return null;
  return (
    <section className="lab-measured glass" aria-labelledby={heading}>
      <div className="lab-section-head">
        <h2 id={heading}>{MEASURED.heading}</h2>
        <p>{fill(MEASURED.lead, { total: rows.length })}</p>
      </div>
      <ol className="measured-list">
        {rows.map((row) => (
          <Row key={row.key} row={row} />
        ))}
      </ol>
      <Technical rows={rows} />
    </section>
  );
}
