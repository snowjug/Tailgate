import {
  ArrowDown,
  ArrowUp,
  Equal,
  FlaskConical,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Fragment, useCallback, useId } from "react";
import {
  REGISTERED,
  formatP,
  formatValue,
  shortLabel,
} from "../../lib/lab/metrics";
import { PLOT, plotModel, type PlotModel } from "../../lib/lab/plot";
import type { Analysis, Arm, Direction, Outcome, SignTest } from "../../types";
import { Count } from "../Count";
import { metricIcon } from "./icons";
import { Tip } from "./Tip";

interface RowData {
  key: string;
  label: string;
  direction: Direction | null;
  off: Arm | null;
  on: Arm | null;
  outcome: Outcome | null;
  sign: SignTest | null;
  exploratory: boolean;
}

const OUTCOME_ICON = { better: TrendingUp, equal: Equal, worse: TrendingDown };

function rowsOf(analysis: Analysis | null): RowData[] {
  if (!analysis)
    return REGISTERED.map((key) => ({
      key,
      label: shortLabel(key, key),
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
      label: shortLabel(row.key, row.label),
      direction: row.direction,
      off: row.off,
      on: row.on,
      outcome: row.outcome,
      sign: row.sign_test,
      exploratory: false,
    })),
    ...analysis.exploratory.map((row): RowData => ({
      key: row.key,
      label: shortLabel(row.key, row.label),
      direction: null,
      off: row.off,
      on: row.on,
      outcome: null,
      sign: null,
      exploratory: true,
    })),
  ];
}

function explain(row: RowData, axis: string | null): string[] {
  if (!row.off || !row.on) return ["Not measured yet."];
  const lines: string[] = [];
  if (row.direction)
    lines.push(`${row.direction === "higher" ? "Higher" : "Lower"} is better.`);
  if (axis) lines.push(axis);
  if (row.sign) {
    const { pairs, positive, negative, ties } = row.sign;
    lines.push(
      `Sign test, ties dropped: ${pairs} ${pairs === 1 ? "pair" : "pairs"}.`,
      `Memory ON higher in ${positive}, lower in ${negative}, tied in ${ties}.`,
      `p = ${formatP(row.sign.p_value)}, smallest possible p = ${formatP(row.sign.smallest_possible_p)}.`,
    );
  }
  if (row.exploratory)
    lines.push("Exploratory: not one of the registered metrics.");
  lines.push("Descriptive, small sample.");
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

function Mean({
  rowKey,
  value,
  arm,
}: {
  rowKey: string;
  value: number | null | undefined;
  arm: "off" | "on";
}) {
  const format = useCallback((n: number) => formatValue(rowKey, n), [rowKey]);
  return (
    <span className="mean-value" data-arm={arm}>
      {value === null || value === undefined ? (
        <b className="tbd">TBD</b>
      ) : (
        <Count value={value} format={format} />
      )}
    </span>
  );
}

function OutcomeChip({ outcome }: { outcome: Outcome }) {
  const Icon = outcome === "unmeasurable" ? null : OUTCOME_ICON[outcome];
  return (
    <span
      className="lab-outcome"
      data-outcome={outcome}
      role="img"
      aria-label={
        outcome === "unmeasurable"
          ? "Not measurable"
          : `Memory ON was ${outcome}`
      }
    >
      {Icon ? (
        <Icon size={16} aria-hidden="true" />
      ) : (
        <b className="tbd">TBD</b>
      )}
    </span>
  );
}

function PlotRow({ row }: { row: RowData }) {
  const Icon = metricIcon(row.key);
  const detail = useId();
  const model =
    row.off && row.on ? plotModel(row.direction, row.off, row.on) : null;
  const lines = explain(
    row,
    model?.axis
      ? `Axis from ${formatValue(row.key, model.axis.lo)} to ${formatValue(row.key, model.axis.hi)}.`
      : null,
  );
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
        label={row.exploratory ? `${row.label}, exploratory` : row.label}
        describedBy={detail}
        text={lines.map((line) => (
          <span key={line} className="tip-line">
            {line}
          </span>
        ))}
      >
        <span className="row-label">
          <Icon size={16} aria-hidden="true" />
          <span className="row-name">{row.label}</span>
          {row.direction &&
            (row.direction === "higher" ? (
              <ArrowUp size={13} className="row-dir" aria-hidden="true" />
            ) : (
              <ArrowDown size={13} className="row-dir" aria-hidden="true" />
            ))}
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
                data-empty="true"
                x1={PLOT.left}
                x2={PLOT.width - PLOT.right}
                y1={PLOT.height / 2}
                y2={PLOT.height / 2}
              />
            </svg>
          )}
        </span>
        <span className="row-means">
          <Mean rowKey={row.key} value={row.off?.mean} arm="off" />
          <Mean rowKey={row.key} value={row.on?.mean} arm="on" />
        </span>
        <span className="row-outcome">
          {row.outcome && <OutcomeChip outcome={row.outcome} />}
        </span>
        <span id={detail} hidden>
          {lines.join(" ")}
        </span>
      </Tip>
    </li>
  );
}

// One row per metric: every repetition as a line from its Memory OFF dot to its Memory ON dot,
// coloured by what the change meant for that metric, with each arm's mean as a longer tick.
// Cyan and violet are the lanes' colours above; the line colours are the outcome chip's.
export function Plots({ analysis }: { analysis: Analysis | null }) {
  const rows = rowsOf(analysis);
  const exploratory = rows.findIndex((row) => row.exploratory);
  return (
    <section className="lab-plots glass" aria-label="Paired results">
      <ol className="plot-rows">
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {index === exploratory && (
              <li className="plot-divider">
                <FlaskConical size={14} aria-hidden="true" />
                Exploratory
              </li>
            )}
            <PlotRow row={row} />
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
