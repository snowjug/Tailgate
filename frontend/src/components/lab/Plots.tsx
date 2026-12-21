import { ArrowDown, ArrowUp, FlaskConical } from "lucide-react";
import { Fragment, useCallback, useId } from "react";
import { LAB, type LabWords } from "../../copy/lab";
import { fill } from "../../copy/template";
import { useView, type ViewMode } from "../../copy/view";
import {
  anyCensored,
  censoringKey,
  hasCensored,
} from "../../lib/lab/censoring";
import {
  REGISTERED,
  directionSentence,
  formatArm,
  formatP,
  formatValue,
  shortLabel,
} from "../../lib/lab/metrics";
import { PLOT, plotModel, type PlotModel } from "../../lib/lab/plot";
import type { Analysis, Arm, Direction, Outcome, SignTest } from "../../types";
import { Count } from "../Count";
import { metricIcon, OUTCOME_ICON } from "./icons";
import { Tip } from "./Tip";

interface RowData {
  key: string;
  label: string;
  // The server's own name, for the Plain view's tooltip.
  technical: string;
  direction: Direction | null;
  off: Arm | null;
  on: Arm | null;
  outcome: Outcome | null;
  sign: SignTest | null;
  exploratory: boolean;
}

function rowsOf(analysis: Analysis | null, view: ViewMode): RowData[] {
  if (!analysis)
    return REGISTERED.map((key) => ({
      key,
      label: shortLabel(key, key, view),
      technical: key,
      direction: null,
      off: null,
      on: null,
      outcome: null,
      sign: null,
      exploratory: false,
    }));
  return [
    ...analysis.metrics.map((row): RowData => ({
      key: row.key,
      label: shortLabel(row.key, row.label, view),
      technical: row.label,
      direction: row.direction,
      off: row.off,
      on: row.on,
      outcome: row.outcome,
      sign: row.sign_test,
      exploratory: false,
    })),
    ...analysis.exploratory.map((row): RowData => ({
      key: row.key,
      label: shortLabel(row.key, row.label, view),
      technical: row.label,
      direction: null,
      off: row.off,
      on: row.on,
      outcome: null,
      sign: null,
      exploratory: true,
    })),
  ];
}

// A line of a row's tooltip. What only an expert needs is marked, and a screen reader's hidden
// description leaves it out in the Plain view.
interface Line {
  text: string;
  technical?: boolean;
}

function explain(row: RowData, axis: string | null, view: ViewMode): Line[] {
  const words = LAB[view].plots;
  const plain = view === "plain";
  if (!row.off || !row.on) return [{ text: words.notMeasured }];
  const lines: Line[] = [];
  if (row.direction)
    lines.push({ text: directionSentence(row.direction, view) });
  if (axis) lines.push({ text: axis });
  if (row.sign) {
    const { pairs, positive, negative, ties, p_value, smallest_possible_p } =
      row.sign;
    // The sign test's own words are the Technical view's; the Plain view keeps them as a technical line.
    const tech = LAB.technical.plots;
    const head = {
      text: fill(tech.signHead, { pairs }),
      technical: plain,
    };
    const counts = {
      text: fill(words.signCounts, { positive, negative, ties }),
    };
    const p = {
      text:
        p_value === null
          ? tech.pUndefined
          : fill(tech.pValue, {
              p: formatP(p_value),
              smallest: formatP(smallest_possible_p),
            }),
      technical: plain,
    };
    lines.push(...(plain ? [counts, head, p] : [head, counts, p]));
  }
  if (hasCensored(row.off.values) || hasCensored(row.on.values))
    lines.push({ text: censoringKey(view) });
  if (row.exploratory) lines.push({ text: words.extraNote });
  lines.push({ text: words.small });
  if (plain)
    lines.push({
      text: fill(words.technicalName, { name: row.technical }),
      technical: true,
    });
  return lines;
}

function Disc({
  x,
  y,
  arm,
  half,
}: {
  x: number;
  y: number;
  arm: "off" | "on";
  half?: boolean;
}) {
  const r = 3.9;
  if (!half)
    return <circle className="pt" data-arm={arm} cx={x} cy={y} r={r} />;
  const sweep = arm === "off" ? 0 : 1;
  return (
    <path
      className="pt"
      data-arm={arm}
      d={`M ${x} ${y - r} A ${r} ${r} 0 0 ${sweep} ${x} ${y + r} Z`}
    />
  );
}

function Dumbbell({ model }: { model: PlotModel }) {
  const { axis, span, gutter, pairs, means } = model;
  const base = PLOT.height - 5;
  return (
    <svg
      viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
      className="dumbbell"
      aria-hidden="true"
      focusable="false"
    >
      <line
        className="axis"
        data-empty={axis === null}
        x1={span[0]}
        x2={span[1]}
        y1={base}
        y2={base}
      />
      {axis !== null && (
        <>
          <line
            className="axis"
            x1={span[0]}
            x2={span[0]}
            y1={base - 3}
            y2={base + 2}
          />
          <line
            className="axis"
            x1={span[1]}
            x2={span[1]}
            y1={base - 3}
            y2={base + 2}
          />
        </>
      )}
      {gutter !== null && (
        <line
          className="axis"
          data-empty="true"
          x1={gutter - PLOT.gutter / 2 + 4}
          x2={gutter + PLOT.gutter / 2 - 4}
          y1={base}
          y2={base}
        />
      )}
      {(["off", "on"] as const).map(
        (arm) =>
          means[arm] !== null && (
            <line
              key={arm}
              className="mean"
              data-arm={arm}
              x1={means[arm]}
              x2={means[arm]}
              y1={4}
              y2={base - 4}
            />
          ),
      )}
      {pairs.map((pair) => {
        const both = pair.off.value !== null && pair.on.value !== null;
        const same = both && pair.off.x === pair.on.x;
        return (
          <g key={pair.repetition} data-sign={pair.sign ?? "none"}>
            {both && (
              <line
                className="pair"
                x1={pair.off.x}
                x2={pair.on.x}
                y1={pair.y}
                y2={pair.y}
              />
            )}
            {(["off", "on"] as const).map((arm) =>
              pair[arm].value === null ? (
                <circle
                  key={arm}
                  className="pt-missing"
                  cx={pair[arm].x}
                  cy={pair.y}
                  r={3.3}
                />
              ) : (
                <Disc
                  key={arm}
                  arm={arm}
                  x={pair[arm].x}
                  y={pair.y}
                  half={same}
                />
              ),
            )}
          </g>
        );
      })}
    </svg>
  );
}

// A mean exists only when every repetition has a value; an arm with one that did not finish says
// how many did, in words, and nothing is averaged over the rest. The Plain view names the side.
function Mean({
  rowKey,
  arm,
  side,
  view,
}: {
  rowKey: string;
  arm: Arm | null;
  side: "off" | "on";
  view: ViewMode;
}) {
  const format = useCallback((n: number) => formatValue(rowKey, n), [rowKey]);
  if (arm === null) return null;
  return (
    <span
      className="mean-value"
      data-arm={side}
      data-censored={arm.mean === null}
    >
      {view === "plain" && (
        <span className="mean-side">{LAB.plain.arms[side]}</span>
      )}
      {arm.mean === null ? (
        formatArm(rowKey, arm, view)
      ) : (
        <Count value={arm.mean} format={format} />
      )}
    </span>
  );
}

function OutcomeChip({ outcome, view }: { outcome: Outcome; view: ViewMode }) {
  const Icon = OUTCOME_ICON[outcome];
  const words = LAB[view].outcome[outcome];
  return (
    <span
      className="lab-outcome"
      data-outcome={outcome}
      role="img"
      aria-label={words.chip}
    >
      <Icon size={16} aria-hidden="true" />
      {view === "plain" && <span className="outcome-word">{words.word}</span>}
    </span>
  );
}

function PlotRow({ row, view }: { row: RowData; view: ViewMode }) {
  const Icon = metricIcon(row.key);
  const detail = useId();
  const words: LabWords["plots"] = LAB[view].plots;
  const plain = view === "plain";
  const model =
    row.off && row.on ? plotModel(row.direction, row.off, row.on) : null;
  const lines = explain(
    row,
    model?.axis
      ? fill(words.axis, {
          lo: formatValue(row.key, model.axis.lo),
          hi: formatValue(row.key, model.axis.hi),
        })
      : null,
    view,
  );
  const Arrow = row.direction === "higher" ? ArrowUp : ArrowDown;
  return (
    <li
      className="plot-row"
      data-outcome={row.outcome ?? "none"}
      data-exploratory={row.exploratory}
    >
      <Tip
        className="row-tip"
        focusable
        group
        label={
          row.exploratory
            ? fill(words.extraRow, { label: row.label })
            : row.label
        }
        describedBy={detail}
        text={lines.map((line) => (
          <span
            key={line.text}
            className="tip-line"
            data-technical={line.technical ? "true" : undefined}
          >
            {line.text}
          </span>
        ))}
      >
        <span className="row-label">
          <Icon size={16} aria-hidden="true" />
          <span className="row-name">{row.label}</span>
          {row.direction && (
            <Arrow size={13} className="row-dir" aria-hidden="true" />
          )}
          {plain && row.direction && (
            <span className="row-dir-note">
              {row.direction === "higher" ? words.arrowMore : words.arrowFewer}
            </span>
          )}
        </span>
        <span className="row-plot">
          {model ? (
            <Dumbbell model={model} />
          ) : (
            <svg
              viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
              className="dumbbell"
              aria-hidden="true"
            >
              <line
                className="axis"
                data-unmeasured="true"
                x1={PLOT.left}
                x2={PLOT.width - PLOT.right}
                y1={PLOT.height / 2}
                y2={PLOT.height / 2}
              />
            </svg>
          )}
        </span>
        <span className="row-means">
          <Mean rowKey={row.key} arm={row.off} side="off" view={view} />
          <Mean rowKey={row.key} arm={row.on} side="on" view={view} />
        </span>
        <span className="row-outcome">
          {row.outcome && <OutcomeChip outcome={row.outcome} view={view} />}
        </span>
        <span id={detail} hidden>
          {lines
            .filter((line) => !line.technical)
            .map((line) => line.text)
            .join(" ")}
        </span>
      </Tip>
    </li>
  );
}

// One row per metric: every repetition as a line from its Memory OFF dot to its Memory ON dot,
// coloured by what the change meant for that metric, with each arm's mean as a longer tick.
// Cyan and violet are the lanes' colours above; the line colours are the outcome chip's.
// With nothing measured the rows keep their names and show no value at all.
export function Plots({ analysis }: { analysis: Analysis | null }) {
  const view = useView();
  const words = LAB[view].plots;
  const rows = rowsOf(analysis, view);
  const exploratory = rows.findIndex((row) => row.exploratory);
  return (
    <section className="lab-plots glass" aria-label={words.region}>
      {view === "plain" && (
        <div className="lab-section-head">
          <h2>{words.heading}</h2>
          <p>
            {words.caption}
            {analysis && anyCensored(analysis) && ` ${words.captionUnfinished}`}
          </p>
        </div>
      )}
      {analysis === null && <p className="plots-empty">{words.empty}</p>}
      <ol className="plot-rows">
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {index === exploratory && (
              <li className="plot-divider">
                <FlaskConical size={14} aria-hidden="true" />
                {words.extra}
              </li>
            )}
            <PlotRow row={row} view={view} />
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
