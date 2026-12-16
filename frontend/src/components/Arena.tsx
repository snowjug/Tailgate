import {
  Check,
  CircleX,
  CloudOff,
  ListTree,
  Network,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { buildGraph, focusNode, type Graph } from "../lib/graph";
import { domainLabel } from "../lib/labels";
import { isFinished } from "../lib/session";
import type { RunSession } from "../session/useRunSession";
import { useMediaQuery } from "../session/useMediaQuery";
import { usePrefersReducedMotion } from "../session/usePrefersReducedMotion";
import { BranchList, FlowCanvas } from "./GraphView";
import { Inspector } from "./Inspector";
import { LessonFlight } from "./LessonFlight";
import { StateCard } from "./StateCard";

interface Props {
  run: RunSession;
  onStudio: () => void;
  onBattle: () => void;
}

function useFreshIds(graph: Graph): Set<string> {
  const known = useRef<Set<string> | null>(null);
  const previous = known.current;
  const fresh = useMemo(
    () =>
      new Set(
        previous
          ? graph.nodes
              .filter((node) => !previous.has(node.id))
              .map((n) => n.id)
          : [],
      ),
    [graph.nodes, previous],
  );
  useEffect(() => {
    known.current = new Set(graph.nodes.map((node) => node.id));
  }, [graph.nodes]);
  return fresh;
}

function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      <li>
        <CircleX size={14} aria-hidden="true" className="rose-text" />
        Test failed
      </li>
      <li>
        <Check size={14} aria-hidden="true" className="emerald-text" />
        Fix verified
      </li>
      <li>
        <span className="swatch plan" aria-hidden="true" />
        Revised plan
      </li>
      <li>
        <span className="swatch memory" aria-hidden="true" />
        Hindsight memory
      </li>
      <li>
        <span className="swatch running" aria-hidden="true" />
        Executing
      </li>
    </ul>
  );
}

function Skeleton() {
  return (
    <div className="graph-skeleton" aria-hidden="true">
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}

export function Arena({ run, onStudio, onBattle }: Props) {
  const { session, chapter, view } = run;
  const compact = useMediaQuery("(max-width: 699px)");
  const [mode, setMode] = useState<"graph" | "list" | null>(null);
  const layout = mode ?? (compact ? "list" : "graph");
  const graph = useMemo(() => buildGraph(view), [view]);
  const fresh = useFreshIds(graph);
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(
    null,
  );
  const reduced = usePrefersReducedMotion();
  const inspector = useRef<HTMLDivElement>(null);
  const key = `${chapter?.key}:${view?.id}`;
  const selected = picked?.key === key ? picked.id : null;

  const select = useCallback(
    (id: string) =>
      setPicked((current) =>
        current?.key === key && current.id === id ? null : { key, id },
      ),
    [key],
  );
  useEffect(() => {
    if (selected && compact)
      inspector.current?.scrollIntoView({
        block: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
  }, [selected, compact, reduced]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !selected) return;
    const id = selected;
    setPicked(null);
    requestAnimationFrame(() => document.getElementById(`node-${id}`)?.focus());
  };

  if (!chapter || (!view && !chapter.starting && !chapter.notice))
    return (
      <StateCard
        icon={ShieldCheck}
        center
        title="No simulation yet"
        hint="The recorded demo needs no backend and no model: it replays real, executed verifier evidence."
        actions={
          <>
            <button className="primary" onClick={() => run.startRecorded()}>
              <Play size={16} aria-hidden="true" />
              Watch the recorded demo
            </button>
            <button className="secondary" onClick={onStudio}>
              Write your own decision
            </button>
          </>
        }
      >
        Submit a decision in the Studio, or watch Nemesis attack a plan right
        now.
      </StateCard>
    );

  if (!view && chapter.notice)
    return (
      <StateCard
        icon={CloudOff}
        tone="error"
        title="The run could not start"
        actions={
          <>
            {chapter.decision && (
              <button
                className="primary"
                onClick={() => run.retry(session.active)}
              >
                <RefreshCw size={16} aria-hidden="true" />
                Try again
              </button>
            )}
            <button className="secondary" onClick={() => run.startRecorded()}>
              Watch the recorded demo instead
            </button>
          </>
        }
      >
        {chapter.notice}
      </StateCard>
    );

  const focused = view ? focusNode(view, graph) : null;
  const shown = graph.nodes.find((node) => node.id === selected) ?? focused;
  const next = session.chapters[session.active + 1];
  const showFlight =
    run.advancing &&
    !!view &&
    view.retained.length > 0 &&
    !!next &&
    !run.session.fast &&
    !reduced;

  return (
    <div className="arena" onKeyDown={onKeyDown}>
      <section className="panel graph-panel" aria-labelledby="arena-title">
        <header className="graph-head">
          <div className="graph-title">
            <h2 id="arena-title">
              {view?.request.domain === "ecommerce"
                ? "Operation Flash Sale"
                : "The reservation dilemma"}
            </h2>
            {view && (
              <p className="decision-line" title={view.request.decision}>
                <b>Decision</b> {view.request.decision}
              </p>
            )}
          </div>
          {!compact && (
            <div className="segmented" role="group" aria-label="Arena layout">
              <button
                aria-pressed={layout === "graph"}
                onClick={() => setMode("graph")}
              >
                <Network size={15} aria-hidden="true" />
                Graph
              </button>
              <button
                aria-pressed={layout === "list"}
                onClick={() => setMode("list")}
              >
                <ListTree size={15} aria-hidden="true" />
                List
              </button>
            </div>
          )}
        </header>
        {session.story && session.chapters.length > 1 && (
          <div className="chapters" role="group" aria-label="Story chapters">
            {session.chapters.map((entry, index) => (
              <button
                key={entry.key}
                aria-pressed={index === session.active}
                disabled={!entry.record && !entry.starting}
                onClick={() => run.select(index)}
              >
                <span className="seg-num" aria-hidden="true">
                  {isFinished(entry) ? (
                    <Check size={12} strokeWidth={3} />
                  ) : (
                    index + 1
                  )}
                </span>
                {entry.label}
                <small>
                  {isFinished(entry)
                    ? "done"
                    : index === session.active
                      ? "playing"
                      : "up next"}
                </small>
              </button>
            ))}
          </div>
        )}
        <div className={`canvas ${layout}`}>
          {showFlight && view && next && (
            <LessonFlight
              count={view.retained.length}
              from={domainLabel(view.request.domain)}
              to={next.label}
            />
          )}
          {graph.nodes.length === 0 ? (
            view && ["failed", "interrupted"].includes(view.phase) ? (
              <StateCard
                icon={CircleX}
                tone="error"
                title="Nothing was executed"
              >
                The run stopped before the first step, so there is no evidence
                to show. Nothing was stored as a lesson.
              </StateCard>
            ) : (
              <Skeleton />
            )
          ) : layout === "graph" ? (
            <FlowCanvas
              graph={graph}
              selectedId={selected}
              freshIds={fresh}
              onSelect={select}
            />
          ) : (
            <BranchList
              graph={graph}
              selectedId={selected}
              freshIds={fresh}
              onSelect={select}
            />
          )}
        </div>
        {layout === "graph" && <Legend />}
      </section>
      <div ref={inspector} className="inspector-wrap">
        {view && (
          <Inspector
            view={view}
            graph={graph}
            node={shown}
            pinned={selected !== null}
            onClose={() => setPicked(null)}
            onSelect={select}
            onBattle={onBattle}
          />
        )}
      </div>
    </div>
  );
}
