import {
  ArrowRight,
  BookOpen,
  CircleCheck,
  CircleX,
  Clock,
  Compass,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { assumedWords } from "../lib/cases";
import {
  countermeasureLabel,
  domainLabel,
  failureClassLabel,
} from "../lib/labels";
import type { Graph, GraphNode } from "../lib/graph";
import { lessonReuse, uniqueLessons } from "../lib/lessons";
import type { RunView } from "../lib/runView";
import {
  Adjustments,
  Consequences,
  Section,
  TestDetails,
  TestHeader,
  Verdict,
} from "./Evidence";

// Explanations live here, closed until the viewer asks for them.
function Details({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="more">
      <summary>{title}</summary>
      <div className="more-body">{children}</div>
    </details>
  );
}

interface Props {
  view: RunView;
  graph: Graph;
  node: GraphNode | null;
  pinned: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onBattle: () => void;
}

function PlanDetails({
  view,
  version,
  onSelect,
}: {
  view: RunView;
  version: number;
  onSelect: (id: string) => void;
}) {
  const created = view.rounds.find(
    (round) => round.revision && round.planVersion + 1 === version,
  );
  const plan = version === 1 ? view.opening : (created?.revision ?? null);
  const carried = new Set(created?.plan.countermeasures ?? []);
  const attackedBy = view.rounds
    .filter((round) => round.planVersion === version)
    .flatMap((round) => round.tests.map((row) => ({ round, row })));
  return (
    <>
      <Section level={3} title="Countermeasures in this plan">
        {plan?.countermeasures.length ? (
          <div className="chips">
            {plan.countermeasures.map((id) => (
              <span
                key={id}
                className={
                  carried.has(id) || version === 1 ? "chip" : "chip added"
                }
              >
                {!carried.has(id) && version > 1 ? "+ " : ""}
                {countermeasureLabel(id)}
              </span>
            ))}
          </div>
        ) : (
          <p className="muted-text">No protections yet</p>
        )}
        {version === 1 && view.openingSource === "baseline" && (
          <span
            className="chip"
            title="The decision as submitted. No model call."
          >
            Baseline
          </span>
        )}
        {plan && (
          <Details title="Why this plan">
            <p>{plan.rationale}</p>
            <Adjustments
              notes={
                version === 1
                  ? view.openingNotes
                  : (created?.revisionNotes ?? [])
              }
            />
          </Details>
        )}
      </Section>
      {created?.regression && (
        <Section level={3} title="Re-verified against this plan">
          <ul className="rows">
            {created.regression.map((result) => (
              <li key={result.test_id}>
                <Verdict result={result} />
                <span className="test-id">{result.test_id}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {attackedBy.length > 0 && (
        <Section level={3} title="Attacked by">
          <ul className="rows">
            {attackedBy.map(({ round, row }) => (
              <li key={`${round.number}-${row.testId}`}>
                <button
                  className="link-row"
                  onClick={() => onSelect(`test-${round.number}-${row.testId}`)}
                >
                  <TestHeader row={row} />
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function MemoryDetails({
  view,
  onSelect,
}: {
  view: RunView;
  onSelect: (id: string) => void;
}) {
  const lessons = uniqueLessons(view.recalled?.lessons ?? []);
  const reuse = lessonReuse(view);
  if (!lessons.length)
    return (
      <Section level={3} title="Nothing to recall yet">
        <p className="muted-text">No verified lessons stored.</p>
        <Details title="Why it is empty">
          <p>
            Hindsight holds no verified lessons for this bank. Nothing was
            invented. Run a simulation with Memory ON to store the first one.
          </p>
        </Details>
      </Section>
    );
  return (
    <>
      {reuse.length > 0 && (
        <Section level={3} title="Where this run verified them again">
          <ul className="rows reuse">
            {reuse.map(({ lesson, matches }) => (
              <li key={lesson.id}>
                <b>{failureClassLabel(lesson.failure_class)}</b>
                {matches.length ? (
                  matches.map((match) => (
                    <button
                      className="link-row"
                      key={`${match.round}:${match.testId}`}
                      onClick={() =>
                        onSelect(`test-${match.round}-${match.testId}`)
                      }
                    >
                      {match.failed ? (
                        <CircleX
                          size={15}
                          aria-hidden="true"
                          className="rose-text"
                        />
                      ) : (
                        <CircleCheck
                          size={15}
                          aria-hidden="true"
                          className="emerald-text"
                        />
                      )}
                      <span>
                        {match.testId} (round {match.round}):{" "}
                        {match.failed
                          ? match.fixed
                            ? "failed, then fixed"
                            : "failed"
                          : "passed"}
                      </span>
                    </button>
                  ))
                ) : (
                  <span className="muted-text">
                    No test in this run shares this failure class.
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section level={3} title="Verified lessons recalled">
        <ul className="lessons">
          {lessons.map((lesson) => (
            <li key={lesson.id}>
              <span className="chip violet">{domainLabel(lesson.domain)}</span>
              <p>{lesson.lesson}</p>
              <span className="muted-text">
                {failureClassLabel(lesson.failure_class)}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      {view.source === "scripted" && (
        <Details title="About this evidence">
          <p>
            Scripted agents follow a fixed script and do not read recalled
            lessons. The overlap above is real, but only a measured model
            benchmark can show memory changing the attacker’s choices (the
            Intelligence Lab shows the benchmarks that were measured).
          </p>
        </Details>
      )}
    </>
  );
}

function OutcomeDetails({ view }: { view: RunView }) {
  const { converged } = view;
  if (!converged) return null;
  const early = converged.round < view.request.max_rounds;
  return (
    <>
      <div className="chips">
        <span className="chip">Round {converged.round}</span>
        <span className="chip added">
          {converged.tests} of {converged.tests} pass
        </span>
        <span className="chip">plan v{view.planVersion}</span>
      </div>
      <Details title="What this means">
        <p>
          By round {converged.round}, every one of the {converged.tests} catalog
          tests for this domain had been executed, and all of them pass against
          plan v{view.planVersion}.
        </p>
        <p>
          {early
            ? `The run stopped in round ${converged.round} of ${view.request.max_rounds}: further rounds had nothing left to attack.`
            : "This was the last round the run was allowed."}{" "}
          Passing every catalog test says nothing about risks outside the
          synthetic model.
        </p>
      </Details>
    </>
  );
}

function LessonDetails({ view, node }: { view: RunView; node: GraphNode }) {
  const round = view.rounds.find((entry) =>
    entry.tests.some((row) => row.testId === node.ref.testId),
  );
  const row = round?.tests.find((entry) => entry.testId === node.ref.testId);
  return (
    <>
      <div className="chips">
        <span className="chip violet">Verified</span>
        {row?.rerun?.passed && (
          <span className="chip added">Fix re-verified</span>
        )}
      </div>
      {row?.result && (
        <p className="muted-text">
          {failureClassLabel(row.result.failure_class)} · {node.ref.testId}
        </p>
      )}
      <Details title="About this lesson">
        <p>
          Stored in Hindsight only after the Verifier executed the failure
          {row?.rerun?.passed ? " and re-verified the fix" : ""}.
        </p>
        <p>
          Record <code>{node.ref.experienceId}</code>
        </p>
      </Details>
    </>
  );
}

const KIND: Record<GraphNode["kind"], { label: string; icon: LucideIcon }> = {
  plan: { label: "Strategist plan", icon: Compass },
  test: { label: "Verifier test", icon: ShieldCheck },
  memory: { label: "Hindsight memory", icon: BookOpen },
  lesson: { label: "Stored lesson", icon: BookOpen },
  outcome: { label: "Run result", icon: CircleCheck },
  pending: { label: "Not run yet", icon: Clock },
};

export function Inspector({
  view,
  graph,
  node,
  pinned,
  onClose,
  onSelect,
  onBattle,
}: Props) {
  let body: ReactNode = <p className="muted-text">Select a node</p>;
  let subtitle = "";
  if (node) {
    const round =
      node.ref.kind === "test"
        ? view.rounds.find((entry) => entry.number === node.ref.round)
        : undefined;
    const row = round?.tests.find((entry) => entry.testId === node.ref.testId);
    subtitle =
      node.kind === "test" && round
        ? `Round ${round.number} · against plan v${round.planVersion}`
        : "";
    body =
      node.kind === "test" && round && row ? (
        <>
          <div className="inspector-verdict">
            <Verdict result={row.result} />
            {row.result && (
              <span className="muted-text">
                {failureClassLabel(row.result.failure_class)} · seed{" "}
                {row.result.seed}
              </span>
            )}
          </div>
          <TestDetails
            round={round}
            row={row}
            level={3}
            assumed={view.case ? assumedWords(row.result, view.case) : []}
          />
          {row.result && !row.result.passed && (
            <Consequences round={round} request={view.request} />
          )}
          <Adjustments notes={round.attackNotes} />
        </>
      ) : node.kind === "outcome" ? (
        <OutcomeDetails view={view} />
      ) : node.kind === "plan" ? (
        <PlanDetails
          view={view}
          version={node.ref.version ?? 1}
          onSelect={onSelect}
        />
      ) : node.kind === "memory" ? (
        <MemoryDetails view={view} onSelect={onSelect} />
      ) : (
        <LessonDetails view={view} node={node} />
      );
  }
  const canOpen = node?.kind === "test" && view.rounds.length > 0;
  const live = view.phase === "running" || view.phase === "queued";
  const { label, icon: KindIcon } = node
    ? KIND[node.kind]
    : { label: "Inspector", icon: BookOpen };
  return (
    <aside className="panel inspector" aria-label="Inspector">
      <header className="inspector-head">
        <div>
          <span className="eyebrow">
            <KindIcon size={14} aria-hidden="true" />
            {label}
          </span>
          <h2>{node ? node.title : "Waiting for the first step"}</h2>
          {subtitle && <p className="field-help">{subtitle}</p>}
        </div>
        {pinned ? (
          <button
            className="icon-button compact"
            onClick={onClose}
            aria-label="Close inspector and follow the run again (Escape)"
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : (
          live && <span className="chip cyan">Follows the run</span>
        )}
      </header>
      <div className="inspector-body">
        {graph.nodes.length === 0 ? (
          <div className="skeletons" aria-hidden="true">
            <div className="skeleton" style={{ height: 18, width: "70%" }} />
            <div className="skeleton" style={{ height: 14 }} />
            <div className="skeleton" style={{ height: 14, width: "85%" }} />
          </div>
        ) : (
          body
        )}
      </div>
      {canOpen && (
        <footer className="inspector-foot">
          <button
            className="secondary compact"
            aria-label="Open the full transcript in the Battle Room"
            onClick={onBattle}
          >
            Full transcript
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </footer>
      )}
    </aside>
  );
}
