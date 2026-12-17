import { useEffect, useMemo, useRef } from "react";
import type { Graph } from "../lib/graph";
import { STAGGER } from "../motion/tokens";

export interface Fresh {
  nodes: Map<string, number>;
  edges: Map<string, number>;
}

const none: Fresh = { nodes: new Map(), edges: new Map() };

interface Seen {
  run: string;
  nodes: Set<string>;
  edges: Set<string>;
}

// What appeared since the last render, each with its place in the entrance stagger (in ms).
// The first render of a run only records: a run that is already on screen does not replay itself.
export function useFresh(graph: Graph, enabled: boolean, run: string): Fresh {
  const seen = useRef<Seen | null>(null);
  const previous = seen.current?.run === run ? seen.current : null;
  const fresh = useMemo(() => {
    if (!previous || !enabled) return none;
    const nodes = new Map<string, number>();
    for (const node of graph.nodes)
      if (!previous.nodes.has(node.id))
        nodes.set(node.id, nodes.size * STAGGER.base);
    const edges = new Map<string, number>();
    for (const edge of graph.edges)
      if (!previous.edges.has(edge.id))
        edges.set(edge.id, nodes.get(edge.target) ?? 0);
    return { nodes, edges };
  }, [graph, previous, enabled]);
  useEffect(() => {
    seen.current = {
      run,
      nodes: new Set(graph.nodes.map((node) => node.id)),
      edges: new Set(graph.edges.map((edge) => edge.id)),
    };
  }, [graph, run]);
  return fresh;
}
