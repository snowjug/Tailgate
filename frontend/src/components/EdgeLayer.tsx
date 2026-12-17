import { useEffect, useRef } from "react";
import { roundedPath } from "../lib/edgePath";
import type { EdgeKind, Graph } from "../lib/graph";
import type { EdgeLabel } from "../lib/edgeLabels";
import type { Layout, PlacedEdge } from "../lib/layout";
import { drawIn, fadeIn, travel } from "../motion/graphMotion";
import { DURATION } from "../motion/tokens";

const KINDS: EdgeKind[] = [
  "attack",
  "fix",
  "memory",
  "reuse",
  "store",
  "converge",
  "pending",
];
const DASHED: EdgeKind[] = ["reuse", "pending"];
const WORKING = ["running", "verifying", "drafting"];
const safe = (id: string) => id.replace(/[^\w-]/g, "_");

interface ShapeProps {
  edge: PlacedEdge;
  working: boolean;
  // Milliseconds until the edge starts drawing, or null when it was already on screen.
  enter: number | null;
}

function EdgeShape({ edge, working, enter }: ShapeProps) {
  const line = useRef<SVGPathElement>(null);
  const reveal = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const entry = useRef(enter);
  const d = roundedPath(edge.points);
  const dashed = DASHED.includes(edge.kind);

  useEffect(() => {
    const delay = entry.current;
    const drawn = dashed ? reveal.current : line.current;
    if (delay === null || !drawn || !line.current) return;
    const stops = [drawIn(drawn, delay)];
    if (edge.kind === "fix" && dot.current)
      stops.push(travel(dot.current, line.current, delay + DURATION.slow / 2));
    return () => stops.forEach((stop) => stop());
  }, [dashed, edge.kind]);

  const mask = `gf-reveal-${safe(edge.id)}`;
  return (
    <g
      className={`edge e-${edge.kind}${working ? " working" : ""}`}
      data-edge={edge.id}
    >
      {dashed && (
        <mask
          id={mask}
          maskUnits="userSpaceOnUse"
          x="-4000"
          y="-4000"
          width="8000"
          height="8000"
        >
          <path ref={reveal} className="edge-reveal" d={d} />
        </mask>
      )}
      <path
        ref={line}
        className="edge-line"
        d={d}
        markerEnd={`url(#gf-arrow-${edge.kind})`}
        mask={dashed ? `url(#${mask})` : undefined}
      />
      {edge.kind === "fix" && <circle ref={dot} className="edge-dot" r="4" />}
    </g>
  );
}

function EdgeTag({ label, enter }: { label: EdgeLabel; enter: number | null }) {
  const tag = useRef<SVGGElement>(null);
  const entry = useRef(enter);
  useEffect(() => {
    if (entry.current === null || !tag.current) return;
    return fadeIn(tag.current, entry.current + DURATION.base);
  }, []);
  const { x, y, width, height } = label.rect;
  return (
    <g
      ref={tag}
      className={`edge-tag e-${label.kind}`}
      transform={`translate(${x} ${y})`}
    >
      <rect width={width} height={height} rx={height / 2} />
      <text x={width / 2} y={height / 2}>
        {label.text}
      </text>
    </g>
  );
}

interface LayerProps {
  layout: Layout;
  graph: Graph;
  enter: Map<string, number>;
}

export function EdgeLayer({ layout, graph, enter }: LayerProps) {
  const state = new Map(graph.nodes.map((node) => [node.id, node.state]));
  const pendingFirst = [...layout.edges].sort(
    (a, b) => Number(b.kind === "pending") - Number(a.kind === "pending"),
  );
  const bundleEnter = new Map<string, number>();
  for (const edge of layout.edges) {
    const delay = enter.get(edge.id);
    if (delay !== undefined)
      bundleEnter.set(
        edge.bundle,
        Math.min(delay, bundleEnter.get(edge.bundle) ?? delay),
      );
  }
  return (
    <svg
      className="edge-layer"
      width="1"
      height="1"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {KINDS.map((kind) => (
          <marker
            key={kind}
            id={`gf-arrow-${kind}`}
            className={`e-${kind}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M1 1.5 9 5 1 8.5Z" />
          </marker>
        ))}
      </defs>
      {pendingFirst.map((edge) => (
        <EdgeShape
          key={edge.id}
          edge={edge}
          working={WORKING.includes(state.get(edge.target) ?? "")}
          enter={enter.get(edge.id) ?? null}
        />
      ))}
      {layout.labels.map((label) => (
        <EdgeTag
          key={label.bundle}
          label={label}
          enter={bundleEnter.get(label.bundle) ?? null}
        />
      ))}
    </svg>
  );
}
