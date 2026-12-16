import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  applyNodeChanges,
  useReactFlow,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import {
  BookOpen,
  Compass,
  CircleCheck,
  CircleX,
  Loader,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  STATE_WORD,
  describeNode,
  type Graph,
  type GraphNode,
  type NodeState,
} from "../lib/graph";
import { usePrefersReducedMotion } from "../session/usePrefersReducedMotion";

const KIND_ICON: Record<GraphNode["kind"], LucideIcon> = {
  plan: Compass,
  test: ShieldCheck,
  memory: BookOpen,
  lesson: BookOpen,
  outcome: CircleCheck,
};

const STATE_ICON: Partial<Record<NodeState, LucideIcon>> = {
  failed: CircleX,
  unresolved: CircleX,
  fixed: CircleCheck,
  passed: CircleCheck,
  verified: CircleCheck,
  converged: CircleCheck,
  running: Loader,
  verifying: Loader,
  drafting: Loader,
};

const WORKING: NodeState[] = ["running", "verifying", "drafting"];

interface CardProps {
  node: GraphNode;
  selected: boolean;
  fresh: boolean;
  onSelect: (id: string) => void;
}

export function NodeCard({ node, selected, fresh, onSelect }: CardProps) {
  const Icon = STATE_ICON[node.state] ?? KIND_ICON[node.kind];
  return (
    <button
      type="button"
      id={`node-${node.id}`}
      className={`gnode k-${node.kind} s-${node.state}${selected ? " selected" : ""}${fresh ? " fresh" : ""}`}
      aria-pressed={selected}
      aria-label={describeNode(node)}
      onClick={() => onSelect(node.id)}
    >
      <span className="gnode-head">
        <Icon
          size={16}
          aria-hidden="true"
          className={WORKING.includes(node.state) ? "spin" : undefined}
        />
        <span className="gnode-title">{node.title}</span>
      </span>
      <span className="gnode-sub">
        <b>{STATE_WORD[node.state]}</b>
        {node.subtitle}
      </span>
      {node.reused && (
        <span className="gnode-reuse">
          <BookOpen size={12} aria-hidden="true" />
          Lesson from {node.reused}
        </span>
      )}
    </button>
  );
}

interface FlowData extends Record<string, unknown> {
  card: CardProps;
}

function StoryNode({ data }: NodeProps<Node<FlowData, "story">>) {
  const { node } = data.card;
  return (
    <>
      {node.kind === "plan" && (
        <>
          <Handle
            type="target"
            position={Position.Left}
            id="in"
            isConnectable={false}
          />
          <Handle
            type="target"
            position={Position.Top}
            id="top"
            isConnectable={false}
          />
          <Handle
            type="source"
            position={Position.Bottom}
            id="out"
            isConnectable={false}
            style={{ left: 14 }}
          />
        </>
      )}
      {node.kind === "outcome" && (
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          isConnectable={false}
        />
      )}
      {node.kind === "test" && (
        <>
          <Handle
            type="target"
            position={Position.Left}
            id="in"
            isConnectable={false}
          />
          <Handle
            type="source"
            position={Position.Right}
            id="out"
            isConnectable={false}
          />
        </>
      )}
      {node.kind === "memory" && (
        <Handle
          type="source"
          position={Position.Bottom}
          id="out"
          isConnectable={false}
          style={{ left: 14 }}
        />
      )}
      <NodeCard {...data.card} />
    </>
  );
}

const nodeTypes = { story: StoryNode };

function Refit({ count }: { count: number }) {
  const { fitView } = useReactFlow();
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void fitView({
        padding: 0.1,
        maxZoom: 1.15,
        duration: reduced ? 0 : 250,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [count, fitView, reduced]);
  return null;
}

interface CanvasProps {
  graph: Graph;
  selectedId: string | null;
  freshIds: Set<string>;
  onSelect: (id: string) => void;
}

const MARKER: Record<string, string> = {
  attack: "#fb7185",
  fix: "#22d3ee",
  memory: "#a78bfa",
  converge: "#34d399",
};

export function FlowCanvas({
  graph,
  selectedId,
  freshIds,
  onSelect,
}: CanvasProps) {
  const [nodes, setNodes] = useState<Node<FlowData, "story">[]>([]);
  // React Flow reports measured sizes through change events. Keeping them on the nodes
  // stops a re-created node from staying hidden until it is measured again.
  const onNodesChange = useCallback(
    (changes: NodeChange<Node<FlowData, "story">>[]) =>
      setNodes((current) => applyNodeChanges(changes, current)),
    [],
  );
  useEffect(() => {
    setNodes((current) =>
      graph.nodes.map((node) => ({
        id: node.id,
        type: "story",
        position: { x: node.x, y: node.y },
        width: node.width,
        measured: current.find((entry) => entry.id === node.id)?.measured,
        draggable: false,
        selectable: false,
        focusable: false,
        // The card inside is the interactive element; without this React Flow would make a
        // non-selectable node click-through.
        style: { pointerEvents: "all" },
        data: {
          card: {
            node,
            selected: node.id === selectedId,
            fresh: freshIds.has(node.id),
            onSelect,
          },
        },
      })),
    );
  }, [graph.nodes, selectedId, freshIds, onSelect]);
  const edges = useMemo<Edge[]>(
    () =>
      graph.edges.map((edge) => {
        const target = graph.nodes.find((node) => node.id === edge.target);
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: "out",
          targetHandle: edge.kind === "memory" ? "top" : "in",
          type: "smoothstep",
          className: `edge ${edge.kind}`,
          focusable: false,
          animated:
            (target !== undefined && WORKING.includes(target.state)) ||
            (edge.kind === "memory" && graph.latest === "memory"),
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 14,
            height: 14,
            color: MARKER[edge.kind],
          },
        };
      }),
    [graph],
  );
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      nodeTypes={nodeTypes}
      fitView
      minZoom={0.4}
      maxZoom={1.5}
      colorMode="dark"
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      elementsSelectable={false}
      disableKeyboardA11y
      zoomOnScroll={false}
      preventScrolling={false}
      aria-label="Adversarial simulation graph. Every node is a button."
    >
      <Background color="#25344a" gap={24} />
      <Controls showInteractive={false} />
      <Refit count={graph.nodes.length} />
    </ReactFlow>
  );
}

export function BranchList({
  graph,
  selectedId,
  freshIds,
  onSelect,
}: CanvasProps) {
  const memory = graph.nodes.find((node) => node.kind === "memory");
  const plans = graph.nodes.filter((node) => node.kind === "plan");
  const lessons = graph.nodes.filter((node) => node.kind === "lesson");
  const card = (node: GraphNode) => (
    <NodeCard
      node={node}
      selected={node.id === selectedId}
      fresh={freshIds.has(node.id)}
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
                  (node.kind === "test" || node.kind === "outcome") &&
                  node.ref.version === plan.ref.version,
              )
              .map((node) => (
                <li key={node.id}>{card(node)}</li>
              ))}
          </ul>
        </li>
      ))}
      {lessons.length > 0 && (
        <li className="branch lessons-row">
          <span className="eyebrow violet-text">Stored in Hindsight</span>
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
