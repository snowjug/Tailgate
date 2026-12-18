import {
  Activity,
  CircleX,
  DatabaseZap,
  History,
  Loader,
  Play,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { formatLatency, shortId } from "../../lib/format";
import { domainGlyph, opGlyph } from "../../lib/glyphs";
import {
  barHeight,
  summarize,
  TALLEST_BAR,
  type OpRow,
  type OpsState,
} from "../../lib/memoryOps";
import type { RunView } from "../../lib/runView";
import { growBars } from "../../motion/vault";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";
import { MemoryState } from "../memory/MemoryState";
import { ProvenanceBadge } from "./ProvenanceBadge";

interface Props {
  rows: OpRow[];
  state: OpsState;
  view: RunView | null;
  // Where the run on stage came from: a replay says its memory state was recorded.
  origin: "recorded" | "live";
  selected: string | null;
  onOpen: (key: string, opener: Element) => void;
  onRecorded: () => void;
}

function RunChip({ view }: { view: RunView }) {
  const { icon: Icon, label } = domainGlyph(view.request.domain);
  return (
    <span className="chip" title={`${label} run`}>
      <Icon size={14} aria-hidden="true" />
      <code>{shortId(view.id)}</code>
    </span>
  );
}

const EMPTY: Record<
  Exclude<OpsState, "ready">,
  { icon: LucideIcon; text: string; spin?: boolean }
> = {
  "no-run": { icon: Play, text: "No run yet" },
  "memory-off": { icon: DatabaseZap, text: "Memory is off" },
  waiting: { icon: Loader, text: "Waiting for Hindsight", spin: true },
  legacy: { icon: History, text: "Older record, no log" },
};

// One glyph per recorded memory call, in the order they happened. The bar is as tall as the
// call was slow; a failure is rose; a scripted fixture is hatched because no call was made.
export function OpsStrip({
  rows,
  state,
  view,
  origin,
  selected,
  onOpen,
  onRecorded,
}: Props) {
  const list = useRef<HTMLOListElement>(null);
  const shown = useRef(new Set<string>());
  const reduced = usePrefersReducedMotion();
  const summary = summarize(rows);

  useLayoutEffect(() => {
    const root = list.current;
    if (!root) return;
    const fresh = rows.filter((row) => !shown.current.has(row.key));
    fresh.forEach((row) => shown.current.add(row.key));
    if (reduced || !fresh.length) return;
    const bars = fresh.flatMap(
      (row) => root.querySelector<HTMLElement>(`[data-key="${row.key}"]`) ?? [],
    );
    return growBars(bars);
  }, [rows, reduced]);

  const empty = state === "ready" ? null : EMPTY[state];
  return (
    <section className="v-ops v-glass" aria-label="Memory activity">
      <header className="v-ops-head">
        <span className="v-ops-title">
          <Activity size={18} aria-hidden="true" />
          Memory activity
        </span>
        {summary.scripted > 0 && <ProvenanceBadge kind="scripted" />}
        {view && <RunChip view={view} />}
        {view && <MemoryState view={view} origin={origin} />}
        {empty && (
          <div className="v-mini" role="status">
            <empty.icon
              size={20}
              aria-hidden="true"
              className={empty.spin ? "spin" : undefined}
            />
            <span>{empty.text}</span>
            {state === "no-run" && (
              <button className="secondary compact" onClick={onRecorded}>
                Watch demo
              </button>
            )}
          </div>
        )}
        {rows.length > 0 && (
          <ul className="v-sums" aria-label="Operations">
            {summary.byOp.map(({ op, count }) => {
              const { icon: Icon, label, tone } = opGlyph(op);
              return (
                <li
                  key={op}
                  className={`v-sum v-op-${tone}`}
                  title={`${count} ${label}`}
                >
                  <Icon size={16} aria-hidden="true" />
                  <b>{count}</b>
                  <span className="sr-only">{label}</span>
                </li>
              );
            })}
            {summary.failed > 0 && (
              <li className="v-sum v-tone-rose" title="Failed">
                <CircleX size={16} aria-hidden="true" />
                <b>{summary.failed}</b>
                <span className="sr-only">Failed</span>
              </li>
            )}
            {summary.hindsight > 0 && (
              <li className="v-sum v-sum-total" title="Time in Hindsight">
                <Timer size={16} aria-hidden="true" />
                <b>{formatLatency(summary.totalLatencyMs)}</b>
                <span className="sr-only">in Hindsight</span>
              </li>
            )}
          </ul>
        )}
      </header>
      {empty ? null : (
        <ol className="v-strip" data-testid="ops-strip" ref={list}>
          {rows.map((row) => {
            const { icon: Icon, label, tone } = opGlyph(row.op);
            const scripted = row.source === "scripted";
            const key = `op:${row.sequence}`;
            const height = scripted
              ? 0
              : barHeight(row.latencyMs, summary.slowestMs, TALLEST_BAR);
            const spoken = scripted
              ? "scripted fixture, no Hindsight call"
              : `${formatLatency(row.latencyMs)}${row.ok ? "" : ", failed"}`;
            return (
              <li key={row.key}>
                <button
                  type="button"
                  data-testid="op-glyph"
                  data-opener={key}
                  data-op={row.op}
                  data-source={row.source}
                  data-ok={row.ok}
                  aria-label={`${label}, ${spoken}`}
                  aria-pressed={selected === key}
                  className={`v-op v-op-${tone}${row.ok ? "" : " is-failed"}${scripted ? " is-scripted" : ""}${selected === key ? " is-selected" : ""}`}
                  onClick={(event) => onOpen(key, event.currentTarget)}
                >
                  <span className="v-op-ms" aria-hidden="true">
                    {scripted ? "" : formatLatency(row.latencyMs)}
                  </span>
                  <span className="v-op-track" aria-hidden="true">
                    <span
                      className="v-op-bar"
                      data-key={row.key}
                      style={{ height: scripted ? undefined : `${height}px` }}
                    />
                  </span>
                  <span className="v-op-disc" aria-hidden="true">
                    <Icon size={18} />
                    {!row.ok && <CircleX size={14} className="v-op-x" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
