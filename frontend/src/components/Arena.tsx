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
import { buildGraph, focusNode } from "../lib/graph";
import { domainLabel, operationName } from "../lib/labels";
import { layoutGraph } from "../lib/layout";
import { READABLE_ZOOM, widthZoom } from "../lib/viewport";
import { isFinished } from "../lib/session";
import type { RunSession } from "../session/useRunSession";
import { useElementWidth } from "../session/useElementWidth";
import { useFresh } from "../session/useFresh";
import { useMediaQuery } from "../session/useMediaQuery";
import { usePrefersReducedMotion } from "../session/usePrefersReducedMotion";
import { BranchList, FlowCanvas } from "./GraphView";
import { Inspector } from "./Inspector";
import { LessonFlight } from "./LessonFlight";
import { ICON_STROKE } from "./NodeCard";
import { StateCard } from "./StateCard";

interface Props {
  run: RunSession;
  onStudio: () => void;
  onBattle: () => void;
  // The parent already shows the title and the story: draw the graph and the inspector only.
  embedded?: boolean;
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

interface ToggleProps {
  layout: "graph" | "list";
  onChange: (layout: "graph" | "list") => void;
}

function LayoutToggle({ layout, onChange }: ToggleProps) {
  return (
    <div className="segmented" role="group" aria-label="Arena layout">
      <button
        aria-pressed={layout === "graph"}
        onClick={() => onChange("graph")}
      >
        <Network size={15} strokeWidth={ICON_STROKE} aria-hidden="true" />
        Graph
      </button>
      <button aria-pressed={layout === "list"} onClick={() => onChange("list")}>
        <ListTree size={15} strokeWidth={ICON_STROKE} aria-hidden="true" />
        List
      </button>
    </div>
  );
}

export function Arena(props: Props) {
  const { run, onStudio } = props;
  const { session, chapter, view } = run;

  if (!chapter || (!view && !chapter.starting && !chapter.notice))
    return (
      <div data-testid="arena-inspect">
        <StateCard
          icon={ShieldCheck}
          center
          title="No simulation yet"
          actions={
            <>
              <button
                className="primary"
                title="Replays real, executed Verifier evidence. Needs no backend and no model."
                onClick={() => run.startRecorded()}
              >
                <Play size={16} aria-hidden="true" />
                Watch the recorded demo
              </button>
              <button className="secondary" onClick={onStudio}>
                Write your own decision
              </button>
            </>
          }
        />
      </div>
    );

  if (!view && chapter.notice)
    return (
      <div data-testid="arena-inspect">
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
      </div>
    );

  return <ArenaView {...props} />;
}

function ArenaView({ run, onBattle, embedded = false }: Props) {
  const { session, chapter, view } = run;
  const compact = useMediaQuery("(max-width: 699px)");
  const stacked = useMediaQuery("(max-width: 1000px)");
  const reduced = usePrefersReducedMotion();
  const motion = !reduced && !session.fast;
  const [panel, panelWidth] = useElementWidth<HTMLElement>();
  const [mode, setMode] = useState<"graph" | "list" | null>(null);
  const graph = useMemo(() => buildGraph(view), [view]);
  const drawing = useMemo(() => layoutGraph(graph), [graph]);
  const readable =
    panelWidth === null ||
    graph.nodes.length === 0 ||
    widthZoom(drawing.bounds, panelWidth) >= READABLE_ZOOM;
  const layout = mode ?? (compact || !readable ? "list" : "graph");
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(
    null,
  );
  const inspector = useRef<HTMLDivElement>(null);
  const key = `${chapter?.key}:${view?.id}`;
  const fresh = useFresh(graph, motion, key);
  const selected = picked?.key === key ? picked.id : null;

  const select = useCallback(
    (id: string) =>
      setPicked((current) =>
        current?.key === key && current.id === id ? null : { key, id },
      ),
    [key],
  );
  useEffect(() => {
    if (selected && stacked)
      inspector.current?.scrollIntoView({
        block: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
  }, [selected, stacked, reduced]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !selected) return;
    const id = selected;
    setPicked(null);
    requestAnimationFrame(() => document.getElementById(`node-${id}`)?.focus());
  };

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
  const toggle = !compact && (
    <LayoutToggle layout={layout} onChange={setMode} />
  );

  return (
    <div className="arena" data-testid="arena-inspect" onKeyDown={onKeyDown}>
      <section
        className="panel graph-panel"
        ref={panel}
        aria-labelledby={embedded ? undefined : "arena-title"}
        aria-label={embedded ? "Simulation graph" : undefined}
      >
        {embedded ? (
          toggle && <div className="graph-bar">{toggle}</div>
        ) : (
          <header className="graph-head">
            <div className="graph-title">
              <h2 id="arena-title">
                {view ? operationName(view.request.domain) : "Simulation"}
              </h2>
              {view && (
                <p className="decision-line" title={view.request.decision}>
                  <b>Decision</b> {view.request.decision}
                </p>
              )}
            </div>
            {toggle}
          </header>
        )}
        {!embedded && session.story && session.chapters.length > 1 && (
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
                Nothing was stored.
              </StateCard>
            ) : (
              <Skeleton />
            )
          ) : layout === "graph" ? (
            <FlowCanvas
              key={key}
              graph={graph}
              layout={drawing}
              selectedId={selected}
              fresh={fresh}
              motion={motion}
              onSelect={select}
            />
          ) : (
            <BranchList
              graph={graph}
              selectedId={selected}
              fresh={fresh}
              motion={motion}
              onSelect={select}
            />
          )}
        </div>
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
