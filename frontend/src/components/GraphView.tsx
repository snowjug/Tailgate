import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useReactFlow,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import type { Graph, GraphNode } from "../lib/graph";
import type { Layout } from "../lib/layout";
import {
  CANVAS_HEIGHT,
  FIT,
  canvasHeight,
  fitViewport,
  type Size,
} from "../lib/viewport";
import { DURATION } from "../motion/tokens";
import { useElementWidth } from "../session/useElementWidth";
import type { Fresh } from "../session/useFresh";
import { EdgeLayer } from "./EdgeLayer";
import { Legend } from "./Legend";
import { GlyphIcon, ICON_STROKE, NodeCard, type CardProps } from "./NodeCard";

interface FlowData extends Record<string, unknown> {
  card: CardProps;
}

function StoryNode({ data }: NodeProps<Node<FlowData, "story">>) {
  return <NodeCard {...data.card} />;
}

function LaneNode() {
  return (
    <div className="glane">
      <span className="glane-title">
        <GlyphIcon name="book" />
        Historian
      </span>
    </div>
  );
}

const nodeTypes = { story: StoryNode, lane: LaneNode };

interface CanvasProps {
  graph: Graph;
  layout: Layout;
  selectedId: string | null;
  fresh: Fresh;
  motion: boolean;
  onSelect: (id: string) => void;
}

interface FlowProps extends CanvasProps {
  size: Size;
  touched: RefObject<boolean>;
}

interface ViewportProps {
  layout: Layout;
  size: Size;
  motion: boolean;
  touched: RefObject<boolean>;
}

// Keeps the whole graph in view as it grows, until the viewer pans or zooms; the Fit button
// hands control back.
function useFit({ layout, size, motion, touched }: ViewportProps) {
  const { setViewport } = useReactFlow();
  const fit = useCallback(
    () =>
      void setViewport(fitViewport(layout.bounds, size), {
        duration: motion ? DURATION.base : 0,
      }),
    [layout.bounds, size, motion, setViewport],
  );
  useEffect(() => {
    if (!touched.current) fit();
  }, [fit, touched]);
  return fit;
}

interface ToolsProps {
  fit: () => void;
  touched: RefObject<boolean>;
}

function ViewportTools({ fit, touched }: ToolsProps) {
  const { zoomIn, zoomOut } = useReactFlow();
  const tool = (label: string, Icon: typeof Plus, act: () => void) => (
    <button
      type="button"
      className="vtool"
      title={label}
      aria-label={label}
      onClick={() => {
        act();
      }}
    >
      <Icon size={15} strokeWidth={ICON_STROKE} aria-hidden="true" />
    </button>
  );
  return (
    <div className="vtools" role="group" aria-label="Graph view">
      {tool("Zoom out", Minus, () => {
        touched.current = true;
        void zoomOut();
      })}
      {tool("Zoom in", Plus, () => {
        touched.current = true;
        void zoomIn();
      })}
      {tool("Fit the whole graph in view", Maximize2, () => {
        touched.current = false;
        fit();
      })}
    </div>
  );
}

function Flow({
  graph,
  layout,
  size,
  touched,
  selectedId,
  fresh,
  motion,
  onSelect,
}: FlowProps) {
  const initial = useRef(fitViewport(layout.bounds, size));
  const nodes = useMemo(() => {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    const cards = layout.nodes.flatMap((placed) => {
      const node = byId.get(placed.id);
      if (!node) return [];
      return [
        {
          id: placed.id,
          type: "story",
          position: { x: placed.x, y: placed.y },
          width: placed.width,
          height: placed.height,
          draggable: false,
          selectable: false,
          focusable: false,
          // The card inside is the interactive element; without this React Flow would make a
          // non-selectable node click-through.
          style: { pointerEvents: "all" as const },
          data: {
            card: {
              node,
              selected: node.id === selectedId,
              enter: fresh.nodes.get(node.id) ?? null,
              live: motion,
              onSelect,
            },
          },
        } satisfies Node<FlowData, "story">,
      ];
    });
    const lanes = layout.lanes.map(
      (lane) =>
        ({
          id: `lane-${lane.id}`,
          type: "lane",
          position: { x: lane.rect.x, y: lane.rect.y },
          width: lane.rect.width,
          height: lane.rect.height,
          zIndex: -1,
          draggable: false,
          selectable: false,
          focusable: false,
          style: { pointerEvents: "none" as const },
          domAttributes: { "aria-hidden": true },
          data: {},
        }) satisfies Node,
    );
    return [...lanes, ...cards];
  }, [graph.nodes, layout, selectedId, fresh.nodes, motion, onSelect]);
  return (
    <ReactFlow
      nodes={nodes}
      edges={[]}
      nodeTypes={nodeTypes}
      defaultViewport={initial.current}
      minZoom={FIT.minZoom}
      maxZoom={1.6}
      colorMode="dark"
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      elementsSelectable={false}
      disableKeyboardA11y
      zoomOnScroll={false}
      preventScrolling={false}
      onMoveStart={(event) => {
        if (event) touched.current = true;
      }}
      aria-label="Adversarial simulation graph. Every node is a button."
    >
      <Background
        variant={BackgroundVariant.Dots}
        gap={24}
        size={1.2}
        color="var(--line)"
      />
      <ViewportPortal>
        <EdgeLayer layout={layout} graph={graph} enter={fresh.edges} />
      </ViewportPortal>
    </ReactFlow>
  );
}

function Canvas(props: CanvasProps) {
  const { layout } = props;
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const touched = useRef(false);
  const height =
    width === null ? CANVAS_HEIGHT.min : canvasHeight(layout.bounds, width);
  const size = useMemo(() => ({ width: width ?? 0, height }), [width, height]);
  const fit = useFit({ layout, size, motion: props.motion, touched });
  return (
    <>
      <div ref={ref} className="flow" style={{ height }}>
        {width !== null && <Flow {...props} size={size} touched={touched} />}
      </div>
      <footer className="graph-foot">
        <Legend />
        <ViewportTools fit={fit} touched={touched} />
      </footer>
    </>
  );
}

// The canvas is as tall as the graph is at the zoom its width allows: nothing is left empty
// and the text stays at the size the layout was drawn for.
export function FlowCanvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

export function BranchList({
  graph,
  selectedId,
  fresh,
  motion,
  onSelect,
}: Omit<CanvasProps, "layout">) {
  const memory = graph.nodes.find((node) => node.kind === "memory");
  const plans = graph.nodes.filter((node) => node.kind === "plan");
  const lessons = graph.nodes.filter((node) => node.kind === "lesson");
  const pending = graph.nodes.filter((node) => node.kind === "pending");
  const card = (node: GraphNode) => (
    <NodeCard
      node={node}
      selected={node.id === selectedId}
      enter={fresh.nodes.get(node.id) ?? null}
      live={motion}
      onSelect={onSelect}
    />
  );
  return (
    <ol className="branches" aria-label="Simulation steps">
      {memory && <li>{card(memory)}</li>}
      {plans.map((plan) => (
        <li key={plan.id} className="branch">
          {card(plan)}
          <ul className="branch-tests">
            {graph.nodes
              .filter(
                (node) =>
                  (node.kind === "test" ||
                    node.kind === "outcome" ||
                    (node.kind === "pending" &&
                      node.ref.version !== undefined)) &&
                  node.ref.version === plan.ref.version,
              )
              .map((node) => (
                <li key={node.id}>{card(node)}</li>
              ))}
          </ul>
        </li>
      ))}
      {pending
        .filter((node) => node.ref.version === undefined)
        .map((node) => (
          <li key={node.id}>{card(node)}</li>
        ))}
      {lessons.length > 0 && (
        <li className="branch lessons-row">
          <span className="gn-lane">
            <GlyphIcon name="book" />
            Historian
          </span>
          <ul className="branch-tests">
            {lessons.map((node) => (
              <li key={node.id}>{card(node)}</li>
            ))}
          </ul>
        </li>
      )}
    </ol>
  );
}
