import { memo } from "react";
import type { Analysis, Arm, ExploratoryRow, MetricRow } from "../../types";
import {
  NO_VALUE,
  formatArm,
  formatSigned,
  formatValue,
  noValueWord,
  shortLabel,
} from "../../lib/lab/metrics";
import { metricIcon } from "./icons";

interface Block {
  key: string;
  label: string;
  note: string;
  off: Arm;
  on: Arm;
  differences: (number | null)[];
  mean: number | null;
}

const higherLower = (row: MetricRow) =>
  `${row.direction === "higher" ? "higher" : "lower"} is better`;

// Subtracted here because the server only publishes differences for the registered metrics.
const gaps = (row: ExploratoryRow) =>
  row.off.values.map((value, index) => {
    const other = row.on.values[index];
    return value === null || other === null ? null : other - value;
  });

function blocksOf(analysis: Analysis): Block[] {
  return [
    ...analysis.metrics.map((row) => ({
      key: row.key,
      label: shortLabel(row.key, row.label),
      note: higherLower(row),
      off: row.off,
      on: row.on,
      differences: row.differences,
      mean: row.mean_difference,
    })),
    ...analysis.exploratory.map((row) => {
      const differences = gaps(row);
      const known = differences.filter((d): d is number => d !== null);
      return {
        key: row.key,
        label: shortLabel(row.key, row.label),
        note: "exploratory",
        off: row.off,
        on: row.on,
        differences,
        mean:
          known.length && known.length === differences.length
            ? known.reduce((a, b) => a + b, 0) / known.length
            : null,
      };
    }),
  ];
}

// A dash for a repetition that has no number, with the words a screen reader says instead.
function Cell({ metric, text }: { metric: string; text: string }) {
  if (text !== NO_VALUE) return <>{text}</>;
  return (
    <>
      <span aria-hidden="true">{NO_VALUE}</span>
      <span className="sr-only">{noValueWord(metric)}</span>
    </>
  );
}

// Every repetition, side by side: what Memory OFF got, what Memory ON got, and the difference.
function Table({ analysis }: { analysis: Analysis }) {
  const reps = analysis.sequences.length || analysis.pairs;
  const columns = Array.from({ length: reps }, (_, index) => index);
  return (
    <div
      className="data-table-wrap"
      role="region"
      aria-label="Per-repetition values"
      tabIndex={0}
    >
      <table className="data-table">
        <caption className="sr-only">
          Memory OFF, Memory ON and the difference, for every repetition
        </caption>
        <thead>
          <tr>
            <th scope="col">Arm</th>
            {columns.map((index) => (
              <th scope="col" key={index}>
                {index + 1}
              </th>
            ))}
            <th scope="col">Mean</th>
          </tr>
        </thead>
        {blocksOf(analysis).map((block) => {
          const Icon = metricIcon(block.key);
          const rows: [
            string,
            "off" | "on" | "diff",
            (number | null)[],
            string,
          ][] = [
            ["OFF", "off", block.off.values, formatArm(block.key, block.off)],
            ["ON", "on", block.on.values, formatArm(block.key, block.on)],
            [
              "Δ",
              "diff",
              block.differences,
              formatSigned(block.key, block.mean),
            ],
          ];
          return (
            <tbody key={block.key}>
              <tr className="block-head">
                <th scope="colgroup" colSpan={reps + 2}>
                  <Icon size={14} aria-hidden="true" />
                  {block.label}
                  <small>{block.note}</small>
                </th>
              </tr>
              {rows.map(([name, arm, values, mean]) => {
                const show = (value: number | null) =>
                  arm === "diff"
                    ? formatSigned(block.key, value)
                    : formatValue(block.key, value);
                return (
                  <tr key={arm} data-arm={arm}>
                    <th scope="row">{name}</th>
                    {columns.map((index) => (
                      <td key={index}>
                        <Cell
                          metric={block.key}
                          text={show(values[index] ?? null)}
                        />
                      </td>
                    ))}
                    <td className="mean-cell">
                      <Cell metric={block.key} text={mean} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

export const DataTable = memo(Table);
