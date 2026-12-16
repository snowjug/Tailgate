import { attackOf, resultOf, retainedOf, roundOf } from "./events";
import { violationsOf } from "./explain";
import { countermeasureLabel, domainLabel } from "./labels";
import { crossDomainLessons } from "./lessons";
import type { RunView } from "./runView";

export type NodeKind = "plan" | "test" | "memory" | "lesson" | "outcome";

export type NodeState =
  | "drafting"
  | "open"
  | "superseded"
  | "verifying"
  | "verified"
  | "unresolved"
  | "running"
  | "failed"
  | "fixed"
  | "passed"
  | "recalled"
  | "empty"
  | "stored"
  | "converged";

export interface NodeRef {
  kind: NodeKind;
  version?: number;
  round?: number;
  testId?: string;
  experienceId?: string;
}

export interface GraphNode {
  id: string;
  kind: NodeKind;
  state: NodeState;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  width: number;
  ref: NodeRef;
  reused: string | null;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: "attack" | "fix" | "memory" | "converge";
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  latest: string | null;
}

const PLAN_WIDTH = 180;
const TEST_INDENT = 16;
const TEST_WIDTH = 164;
const LESSON_WIDTH = 150;
const COLUMN = 206;
const GAP = 12;
const PLAN_HEIGHT = 74;
const OUTCOME_HEIGHT = 74;
const MEMORY_TOP = PLAN_HEIGHT + 2 * GAP;

// Nodes are measured by the browser; these estimates only space rows so nothing overlaps.
function testHeight(title: string, reused: boolean): number {
  return 16 + (title.length > 11 ? 2 : 1) * 19 + 18 + (reused ? 17 : 0);
}

const planId = (version: number) => `plan-${version}`;
const testNodeId = (round: number, testId: string) => `test-${round}-${testId}`;

function latestNode(view: RunView, ids: Set<string>): string | null {
  for (let index = view.events.length - 1; index >= 0; index--) {
    const event = view.events[index];
    const round = roundOf(event);
    let candidate: string | null = null;
    switch (event.kind) {
      case "test_result": {
        const result = resultOf(event);
        if (result && round !== null)
          candidate = testNodeId(round, result.test_id);
        break;
      }
      case "attack": {
        const first = attackOf(event)?.test_ids[0];
        if (first && round !== null) candidate = testNodeId(round, first);
        break;
      }
      case "revision": {
        const entry = view.rounds.find((item) => item.number === round);
        if (entry) candidate = planId(entry.planVersion + 1);
        break;
      }
      case "regression": {
        const entry = view.rounds.find((item) => item.number === round);
        const pick =
          entry?.tests.find((row) => row.result && !row.result.passed) ??
          entry?.tests[0];
        if (entry && pick) candidate = testNodeId(entry.number, pick.testId);
        break;
      }
      case "recalled":
        candidate = "memory";
        break;
      case "retained": {
        const stored = retainedOf(event);
        if (stored) candidate = `lesson-${stored.experienceId}`;
        break;
      }
      case "converged":
        candidate = "converged";
        break;
      case "strategy":
        candidate = planId(1);
        break;
    }
    if (candidate && ids.has(candidate)) return candidate;
  }
  return null;
}

export function buildGraph(view: RunView | null): Graph {
  if (!view || !view.events.length)
    return { nodes: [], edges: [], latest: null };
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const showMemory = view.request.memory && view.recalled !== null;
  const top = view.request.memory ? MEMORY_TOP : 0;
  const foreign = crossDomainLessons(view);
  const lastPlan = Math.max(1, view.planVersion);

  for (let version = 1; version <= lastPlan; version++) {
    const created = view.rounds.find(
      (round) => round.revision && round.planVersion + 1 === version,
    );
    const regression = created?.regression;
    const base: NodeState =
      version === 1
        ? view.opening
          ? "open"
          : "drafting"
        : !regression
          ? "verifying"
          : regression.every((result) => result.passed)
            ? "verified"
            : "unresolved";
    const state: NodeState =
      version < lastPlan && base !== "verified" && base !== "unresolved"
        ? "superseded"
        : base;
    const added = created?.added ?? [];
    nodes.push({
      id: planId(version),
      kind: "plan",
      state,
      title: `Plan v${version}`,
      subtitle:
        version === 1
          ? view.opening
            ? view.opening.countermeasures.length
              ? `${view.opening.countermeasures.length} protections`
              : "No protections yet"
            : view.request.initial_plan === "baseline"
              ? "Decision as submitted"
              : "Strategist is drafting"
          : added.map((id) => `+ ${countermeasureLabel(id)}`).join(", ") ||
            "No new protections",
      x: (version - 1) * COLUMN,
      y: top,
      width: PLAN_WIDTH,
      ref: { kind: "plan", version },
      reused: null,
    });
  }

  const nextY = new Map<number, number>();
  let bottom = top + PLAN_HEIGHT;
  for (const round of view.rounds) {
    for (const row of round.tests) {
      const result = row.result;
      const failed = result ? !result.passed : false;
      const state: NodeState = !result
        ? "running"
        : !failed
          ? "passed"
          : !row.rerun
            ? "failed"
            : row.rerun.passed
              ? "fixed"
              : "unresolved";
      const fixedIn = round.planVersion + 1;
      const subtitle = !result
        ? `against plan v${round.planVersion}`
        : state === "passed"
          ? `against plan v${round.planVersion}`
          : state === "fixed"
            ? `by plan v${fixedIn}`
            : state === "unresolved"
              ? `in plan v${fixedIn}`
              : (violationsOf(result)[0] ?? "Failed");
      const id = testNodeId(round.number, row.testId);
      const match = result
        ? foreign.find(
            (lesson) => lesson.failure_class === result.failure_class,
          )
        : undefined;
      const y = nextY.get(round.planVersion) ?? top + PLAN_HEIGHT + GAP;
      const height = testHeight(row.testId, Boolean(match));
      nextY.set(round.planVersion, y + height + GAP);
      bottom = Math.max(bottom, y + height);
      nodes.push({
        id,
        kind: "test",
        state,
        title: row.testId,
        subtitle,
        x: (round.planVersion - 1) * COLUMN + TEST_INDENT,
        y,
        width: TEST_WIDTH,
        ref: {
          kind: "test",
          round: round.number,
          testId: row.testId,
          version: round.planVersion,
        },
        reused: match ? domainLabel(match.domain) : null,
      });
      edges.push({
        id: `attack-${id}`,
        source: planId(round.planVersion),
        target: id,
        kind: "attack",
      });
      if (failed && round.revision)
        edges.push({
          id: `fix-${id}`,
          source: id,
          target: planId(fixedIn),
          kind: "fix",
        });
    }
  }

  if (showMemory) {
    const lessons = new Set((view.recalled?.lessons ?? []).map((l) => l.id));
    const origins = [...new Set(foreign.map((l) => domainLabel(l.domain)))];
    nodes.push({
      id: "memory",
      kind: "memory",
      state: lessons.size ? "recalled" : "empty",
      title: lessons.size ? "Recalled lessons" : "Memory is empty",
      subtitle: lessons.size
        ? `${lessons.size} verified${origins.length ? ` · from ${origins.join(", ")}` : ""}`
        : "Nothing verified stored yet",
      x: 0,
      y: 0,
      width: PLAN_WIDTH,
      ref: { kind: "memory" },
      reused: null,
    });
    edges.push({
      id: "memory-plan",
      source: "memory",
      target: planId(1),
      kind: "memory",
    });
  }

  if (view.converged) {
    const column = Math.max(1, view.planVersion);
    const y = nextY.get(column) ?? top + PLAN_HEIGHT + GAP;
    nodes.push({
      id: "converged",
      kind: "outcome",
      state: "converged",
      title: "Converged",
      subtitle: `Round ${view.converged.round}: all ${view.converged.tests} catalog tests pass`,
      x: (column - 1) * COLUMN + TEST_INDENT,
      y,
      width: TEST_WIDTH,
      ref: { kind: "outcome", version: column },
      reused: null,
    });
    edges.push({
      id: "converge-edge",
      source: planId(column),
      target: "converged",
      kind: "converge",
    });
    bottom = Math.max(bottom, y + OUTCOME_HEIGHT);
  }

  view.retained.forEach((stored, index) => {
    nodes.push({
      id: `lesson-${stored.experienceId}`,
      kind: "lesson",
      state: "stored",
      title: "Lesson stored",
      subtitle: stored.testId,
      x: index * (LESSON_WIDTH + 12),
      y: bottom + GAP,
      width: LESSON_WIDTH,
      ref: {
        kind: "lesson",
        experienceId: stored.experienceId,
        testId: stored.testId,
      },
      reused: null,
    });
  });

  return {
    nodes,
    edges,
    latest: latestNode(view, new Set(nodes.map((node) => node.id))),
  };
}

export const STATE_WORD: Record<NodeState, string> = {
  drafting: "Drafting",
  open: "Under attack",
  superseded: "Superseded",
  verifying: "Re-verifying",
  verified: "Verified",
  unresolved: "Still failing",
  running: "Executing",
  failed: "Failed",
  fixed: "Fixed",
  passed: "Passed",
  recalled: "Recalled",
  empty: "Empty",
  stored: "Stored",
  converged: "Converged",
};

export function describeNode(node: GraphNode): string {
  const kind = {
    plan: "Plan",
    test: "Test",
    memory: "Memory",
    lesson: "Lesson",
    outcome: "Result",
  }[node.kind];
  const colon = node.state === "failed" ? ":" : "";
  return `${kind} ${node.title}. ${STATE_WORD[node.state]}${colon} ${node.subtitle}.${node.reused ? ` A lesson from ${node.reused} applies.` : ""}`;
}

// What the inspector shows when the viewer has not picked a node.
export function focusNode(view: RunView, graph: Graph): GraphNode | null {
  const byId = (id: string | null) =>
    graph.nodes.find((node) => node.id === id) ?? null;
  if (view.phase === "completed") {
    if (crossDomainLessons(view).length) return byId("memory");
    const failure = graph.nodes.find(
      (node) =>
        node.kind === "test" &&
        ["failed", "fixed", "unresolved"].includes(node.state),
    );
    if (failure) return failure;
  }
  return byId(graph.latest);
}
