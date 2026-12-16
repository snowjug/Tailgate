import type { MetricRange } from "./types";

export function formatMetric(range: MetricRange | null | undefined): string {
  return range
    ? `${Number(range.mean.toPrecision(3))} [${Number(range.min.toPrecision(3))}, ${Number(range.max.toPrecision(3))}]`
    : "TBD";
}
