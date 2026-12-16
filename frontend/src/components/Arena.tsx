import {
  Background,
  Controls,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import {
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { RunRecord, TestResult } from "../types";

function graph(run: RunRecord): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [
    {
      id: "decision",
      position: { x: 0, y: 120 },
      data: { label: "THE DECISION\nSubmit → challenge → prove" },
      className: "decision-node",
    },
  ];
  const edges: Edge[] = [];
  for (const event of run.events) {
    const number = Number(event.data.round);
    if (event.kind === "attack") {
      const id = `round-${number}`;
      nodes.push({
        id,
        position: { x: number * 300, y: 40 },
        data: { label: `ROUND ${number}\nNemesis challenges` },
        className: "attack-node",
      });
      edges.push({
        id: `to-${id}`,
        source: number === 1 ? "decision" : `round-${number - 1}`,
        target: id,
        animated: run.status === "running",
        style: { stroke: "#F43F5E" },
      });
    }
    if (event.kind === "test_result") {
      const result = event.data.result as unknown as TestResult;
      const count = nodes.filter((node) =>
        node.id.startsWith(`test-${number}-`),
      ).length;
      const id = `test-${number}-${count}`;
      nodes.push({
        id,
        position: { x: number * 300, y: 165 + count * 115 },
        data: {
          label: `${result.passed ? "PASS" : "FAIL"} · EXECUTED\n${result.test_id}`,
        },
        className: result.passed ? "passed-node" : "failed-node",
      });
      edges.push({
        id: `edge-${id}`,
        source: `round-${number}`,
        target: id,
        style: { stroke: result.passed ? "#10B981" : "#F43F5E" },
      });
    }
    if (event.kind === "regression") {
      const results = event.data.results as unknown as TestResult[];
      const id = `verified-${number}`;
      nodes.push({
        id,
        position: { x: number * 300, y: 430 },
        data: {
          label: `REVISED PLAN · RE-EXECUTED\n${results.filter((result) => result.passed).length} / ${results.length} regressions pass`,
        },
        className: results.every((result) => result.passed)
          ? "passed-node"
          : "failed-node",
      });
      edges.push({
        id: `edge-${id}`,
        source: `round-${number}`,
        target: id,
        style: { stroke: "#22D3EE" },
      });
    }
  }
  return { nodes, edges };
}

interface Props {
  run: RunRecord | null;
  replay: boolean;
  playing: boolean;
  onToggle: () => void;
  onRestart: () => void;
}

export function Arena({ run, replay, playing, onToggle, onRestart }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const { nodes, edges } = useMemo(
    () => (run ? graph(run) : { nodes: [], edges: [] }),
    [run],
  );
  const chosen = nodes.find((node) => node.id === selected);
  return (
    <div className="arena-layout">
      <div className="panel graph-panel">
        <div className="graph-toolbar">
          <div>
            <span className="eyebrow">THE ADVERSARIAL LOOP</span>
            <h2>
              {run
                ? run.request.domain === "ecommerce"
                  ? "Operation Flash Sale"
                  : "The reservation dilemma"
                : "Your next decision starts here"}
            </h2>
          </div>
          <div className="toolbar-actions">
            {replay && (
              <>
                <button className="secondary compact" onClick={onToggle}>
                  {playing ? <Pause size={15} /> : <Play size={15} />}
                  {playing ? "Pause" : "Play replay"}
                </button>
                <button
                  className="icon-button"
                  aria-label="Restart replay"
                  onClick={onRestart}
                >
                  <RotateCcw size={17} />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="flow-wrap">
          {run ? (
            <ReactFlow
              key={nodes.length}
              nodes={nodes}
              edges={edges}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.25}
              maxZoom={1.5}
              colorMode="dark"
              nodesDraggable={false}
              onNodeClick={(_, node) => setSelected(node.id)}
              aria-label="Adversarial simulation graph"
            >
              <Background color="#253044" gap={24} />
              <Controls showInteractive={false} />
            </ReactFlow>
          ) : (
            <div className="empty">
              <ShieldCheck size={40} />
              <h3>No simulation loaded</h3>
              <p>Launch a decision or open a recorded replay in the Studio.</p>
            </div>
          )}
        </div>
        <div className="graph-legend">
          <span>
            <i className="dot rose-bg" />
            Adversarial challenge
          </span>
          <span>
            <i className="dot emerald-bg" />
            Executed proof
          </span>
          <span>
            <i className="dot cyan-bg" />
            Revised strategy
          </span>
        </div>
      </div>
      <div className="arena-bottom">
        <div className="panel">
          <span className="eyebrow">SELECTED BRANCH</span>
          <h3>
            {chosen
              ? String(chosen.data.label).split("\n")[0]
              : "Follow the evidence."}
          </h3>
          <p>
            {chosen
              ? String(chosen.data.label).split("\n").slice(1).join(" ")
              : "Select a graph node to inspect it. Battle Room contains complete evidence and event traces."}
          </p>
        </div>
        <div className="panel">
          <span className="eyebrow">VERIFIER STATUS</span>
          <h3 className="with-icon">
            <CheckCircle2 className="emerald-text" size={20} />
            {run?.status === "completed"
              ? "Report ready"
              : run
                ? "Simulation in progress"
                : "Awaiting a decision"}
          </h3>
          <p>
            {run?.report.scope ??
              "No model or stakeholder can declare a test passed. Only executed invariant checks decide."}
          </p>
          {run?.status === "completed" && (
            <div className="chips">
              <span>
                {run.final_regression.filter((r) => r.passed).length} /{" "}
                {run.final_regression.length} final checks pass
              </span>
              <span>{run.report.untested?.length ?? 0} untested scenarios</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
