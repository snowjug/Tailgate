import { attackOf, resultOf, retainedOf, roundOf } from "./events";
import { violationsOf } from "./explain";
import { countermeasureLabel, domainLabel } from "./labels";
import { crossDomainLessons } from "./lessons";
import type { RoundView, RunView, TestRow } from "./runView";
import type { Experience } from "../types";

export type NodeKind =
  "plan" | "test" | "memory" | "lesson" | "outcome" | "pending";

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
  | "converged"
  | "pending";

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
  // One sentence for assistive technology; the card itself prints the fields below.
  subtitle: string;
  ref: NodeRef;
  reused: string | null;
  round: number | null;
  items: string[];
  clause: string | null;
  detail: string;
  facts: string[];
}

export type EdgeKind =
  "attack" | "fix" | "memory" | "reuse" | "store" | "converge" | "pending";

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  // Edges of one bundle share a source or a target and may run along one trunk.
  bundle: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  latest: string | null;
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

function planNode(view: RunView, version: number, lastPlan: number): GraphNode {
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
  const added =
    version === 1
      ? (view.opening?.countermeasures ?? [])
      : (created?.added ?? []);
  return {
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
    ref: { kind: "plan", version },
    reused: null,
    round: null,
    items: added.map(countermeasureLabel),
    clause: null,
    detail: "",
    facts: [],
  };
}

function testNode(
  round: RoundView,
  row: TestRow,
  foreign: Experience[],
): GraphNode {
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
  const match = result
    ? foreign.find((lesson) => lesson.failure_class === result.failure_class)
    : undefined;
  const failing = state === "unresolved" ? (row.rerun ?? result) : result;
  return {
    id: testNodeId(round.number, row.testId),
    kind: "test",
    state,
    title: row.testId,
    subtitle,
    ref: {
      kind: "test",
      round: round.number,
      testId: row.testId,
      version: round.planVersion,
    },
    reused: match ? domainLabel(match.domain) : null,
    round: round.number,
    items: [],
    clause: failed && failing ? (violationsOf(failing)[0] ?? null) : null,
    detail: `plan v${state === "fixed" || state === "unresolved" ? fixedIn : round.planVersion}`,
    facts: [],
  };
}

function memoryNode(view: RunView, foreign: Experience[]): GraphNode {
  const count = new Set((view.recalled?.lessons ?? []).map((l) => l.id)).size;
  const origins = [...new Set(foreign.map((l) => domainLabel(l.domain)))];
  return {
    id: "memory",
    kind: "memory",
    state: count ? "recalled" : "empty",
    title: count ? "Recalled lessons" : "Memory is empty",
    subtitle: count
      ? `${count} verified${origins.length ? ` · from ${origins.join(", ")}` : ""}`
      : "Nothing verified stored yet",
    ref: { kind: "memory" },
    reused: null,
    round: null,
    items: [],
    clause: null,
    detail: "",
    facts: count ? [String(count), ...origins] : [],
  };
}

function outcomeNode(
  converged: NonNullable<RunView["converged"]>,
  column: number,
): GraphNode {
  return {
    id: "converged",
    kind: "outcome",
    state: "converged",
    title: "Converged",
    subtitle: `Round ${converged.round}: all ${converged.tests} catalog tests pass`,
    ref: { kind: "outcome", version: column },
    reused: null,
    round: converged.round,
    items: [],
    clause: null,
    detail: "",
    facts: [
      `Round ${converged.round}`,
      `${converged.tests} of ${converged.tests} pass`,
    ],
  };
}

function lessonNode(
  view: RunView,
  stored: RunView["retained"][number],
): GraphNode {
  return {
    id: `lesson-${stored.experienceId}`,
    kind: "lesson",
    state: "stored",
    title: "Lesson stored",
    subtitle: stored.testId,
    ref: {
      kind: "lesson",
      experienceId: stored.experienceId,
      testId: stored.testId,
    },
    reused: null,
    round: null,
    items: [],
    clause: null,
    detail: "",
    facts: [domainLabel(view.request.domain)],
  };
}

interface Upcoming {
  round: number;
  version: number | null;
}

// Rounds the run plan still allows. A round attacks a known plan once the previous round has
// settled its plan (a revision arrived, or the round ended); until then the placeholder has no
// plan to sit under.
function upcomingRounds(view: RunView, lastPlan: number): Upcoming[] {
  const live = view.phase === "queued" || view.phase === "running";
  if (!live || view.converged) return [];
  const last = view.rounds[view.rounds.length - 1];
  const done = last ? last.number : 0;
  const known = !last || last.revision || last.regression ? lastPlan : null;
  const rounds: Upcoming[] = [];
  for (let round = done + 1; round <= view.request.max_rounds; round++)
    rounds.push({ round, version: round === done + 1 ? known : null });
  return rounds;
}

function pendingNode({ round, version }: Upcoming): GraphNode {
  return {
    id: `pending-${round}`,
    kind: "pending",
    state: "pending",
    title: `Round ${round}`,
    subtitle: "Not run yet",
    ref:
      version === null
        ? { kind: "pending", round }
        : { kind: "pending", round, version },
    reused: null,
    round,
    items: [],
    clause: null,
    detail: "",
    facts: [],
  };
}

export function buildGraph(view: RunView | null): Graph {
  if (!view || !view.events.length)
    return { nodes: [], edges: [], latest: null };
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const edge = (
    kind: EdgeKind,
    source: string,
    target: string,
    bundle: string,
    id = `${kind}-${source}-${target}`,
  ) => edges.push({ id, source, target, kind, bundle });
  const foreign = crossDomainLessons(view);
  const lastPlan = Math.max(1, view.planVersion);

  for (let version = 1; version <= lastPlan; version++)
    nodes.push(planNode(view, version, lastPlan));

  for (const round of view.rounds)
    for (const row of round.tests) {
      const node = testNode(round, row, foreign);
      nodes.push(node);
      edge(
        "attack",
        planId(round.planVersion),
        node.id,
        `attack-${round.planVersion}`,
      );
      if (node.clause !== null && round.revision)
        edge(
          "fix",
          node.id,
          planId(round.planVersion + 1),
          `fix-${round.planVersion + 1}`,
        );
    }

  if (view.request.memory && view.recalled !== null) {
    nodes.push(memoryNode(view, foreign));
    edge("memory", "memory", planId(1), "memory");
    for (const node of nodes)
      if (node.reused) edge("reuse", "memory", node.id, "reuse");
  }

  if (view.converged) {
    const column = lastPlan;
    nodes.push(outcomeNode(view.converged, column));
    edge("converge", planId(column), "converged", `converge-${column}`);
  }

  for (const stored of view.retained) {
    const lesson = lessonNode(view, stored);
    nodes.push(lesson);
    const sources = nodes.filter(
      (node) => node.kind === "test" && node.ref.testId === stored.testId,
    );
    const source = sources.find((node) => node.clause !== null) ?? sources[0];
    if (source) edge("store", source.id, lesson.id, `store-${lesson.id}`);
  }

  let before = planId(lastPlan);
  for (const upcoming of upcomingRounds(view, lastPlan)) {
    const node = pendingNode(upcoming);
    nodes.push(node);
    if (upcoming.version === null)
      edge("pending", before, node.id, `pending-${node.id}`);
    else
      edge(
        "pending",
        planId(upcoming.version),
        node.id,
        `attack-${upcoming.version}`,
      );
    before = node.id;
  }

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
  pending: "Not run yet",
};

// The one word a card prints for its state; STATE_WORD is the fuller form for assistive technology.
export const STATE_SHORT: Record<NodeState, string> = {
  drafting: "Drafting",
  open: "Active",
  superseded: "Replaced",
  verifying: "Checking",
  verified: "Verified",
  unresolved: "Failing",
  running: "Running",
  failed: "Failed",
  fixed: "Fixed",
  passed: "Passed",
  recalled: "Recalled",
  empty: "Empty",
  stored: "Stored",
  converged: "Converged",
  pending: "Pending",
};

export function describeNode(node: GraphNode): string {
  if (node.kind === "pending")
    return `${node.title}: ${STATE_WORD.pending.toLowerCase()}.`;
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
