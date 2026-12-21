import {
  Activity,
  BookOpen,
  CircleX,
  DatabaseZap,
  History,
  Loader,
  Play,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { DRAWER, memoryDidLine, vaultWords } from "../../copy/vault";
import { useView } from "../../copy/view";
import { formatLatency, shortId } from "../../lib/format";
import { domainGlyph, opGlyph } from "../../lib/glyphs";
import {
  barHeight,
  summarize,
  TALLEST_BAR,
  type OpRow,
  type OpsState,
} from "../../lib/memoryOps";
import { memoryStateOf } from "../../lib/memoryState";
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
  { icon: LucideIcon; spin?: boolean }
> = {
  "no-run": { icon: Play },
  "memory-off": { icon: DatabaseZap },
  waiting: { icon: Loader, spin: true },
  legacy: { icon: History },
};

// One glyph per recorded memory call, in the order they happened. The bar is as tall as the
// call was slow; a failure is rose; a scripted fixture is hatched because no call was made.
// The Plain view says in one sentence what Memory did in the run, and keeps the calls themselves in
// "Technical details".
export function OpsStrip({
  rows,
  state,
  view,
  origin,
  selected,
  onOpen,
  onRecorded,
}: Props) {
  const lang = useView();
  const plain = lang === "plain";
  const words = vaultWords(lang);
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
  const emptyText: Record<Exclude<OpsState, "ready">, string> = {
    "no-run": words.ops.noRun,
    "memory-off": words.ops.memoryOff,
    waiting: words.ops.waiting,
    legacy: words.ops.legacy,
  };

  const calls = (
    <>
      <header className="v-ops-head">
        <span className="v-ops-title">
          <Activity size={18} aria-hidden="true" />
          Memory activity
        </span>
        {summary.scripted > 0 && <ProvenanceBadge kind="scripted" />}
        {view && <RunChip view={view} />}
        {view && <MemoryState view={view} origin={origin} />}
        {empty && state !== "ready" && !plain && (
          <div className="v-mini" role="status">
            <empty.icon
              size={20}
              aria-hidden="true"
              className={empty.spin ? "spin" : undefined}
            />
            <span>{emptyText[state]}</span>
            {state === "no-run" && (
              <button className="secondary compact" onClick={onRecorded}>
                {words.ops.noRunAction}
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
    </>
  );

  if (!plain)
    return (
      <section className="v-ops v-glass" aria-label="Memory activity">
        {calls}
      </section>
    );

  const Icon = empty ? empty.icon : BookOpen;
  const line =
    state === "ready" && view
      ? (() => {
          const memory = memoryStateOf(view);
          return memoryDidLine({
            recalled: memory.recalled,
            stored: memory.stored,
            finished: memory.finished,
            readOnly: memory.readOnly,
            recorded: origin === "recorded",
          });
        })()
      : state === "ready"
        ? ""
        : emptyText[state];
  return (
    <section
      className="v-ops v-ops-plain v-glass"
      aria-label={words.ops.region}
    >
      <div className="v-ops-line" role="status">
        <Icon
          size={20}
          aria-hidden="true"
          className={empty?.spin ? "spin" : undefined}
        />
        <span>{line}</span>
        {summary.scripted > 0 && <ProvenanceBadge kind="scripted" />}
        {state === "no-run" && (
          <button className="secondary compact" onClick={onRecorded}>
            {words.ops.noRunAction}
          </button>
        )}
      </div>
      {rows.length > 0 && (
        <details className="v-more v-tech" data-technical="true">
          <summary>{DRAWER.technical}</summary>
          <div className="v-tech-body v-ops-calls">{calls}</div>
        </details>
      )}
    </section>
  );
}
