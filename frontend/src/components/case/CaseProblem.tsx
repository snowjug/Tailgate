import {
  CloudOff,
  Hourglass,
  PenLine,
  RefreshCw,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { lostLine, PROBLEM_COPY, type ProblemKind } from "../../copy/cases";
import { useView } from "../../copy/view";
import type { FriendlyError } from "../../lib/errors";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";
import { StateCard } from "../StateCard";

const ICON: Record<ProblemKind, LucideIcon> = {
  wait: Hourglass,
  limit: Hourglass,
  switch: Hourglass,
  expired: RefreshCw,
  offline: CloudOff,
  text: PenLine,
  other: TriangleAlert,
};

// Why a case could not be read, or why a reading could not be used. Plain: what happened, whether
// anything was lost, and the one thing to do next as a button. Technical: the card as it always was.
export function CaseProblem({
  problem,
  kind,
  onAction,
}: {
  problem: FriendlyError;
  kind: ProblemKind;
  onAction: () => void;
}) {
  const view = useView();
  const reduced = usePrefersReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  // The panel appears below the button, which on a phone can be behind the bottom bar.
  useEffect(() => {
    panel.current?.scrollIntoView?.({
      block: "nearest",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [problem, reduced]);
  if (view === "technical")
    return (
      <StateCard
        icon={CloudOff}
        tone="error"
        title={problem.title}
        hint={problem.hint}
      >
        {problem.message}
      </StateCard>
    );
  const Icon = ICON[kind];
  const lost = lostLine(kind, `${problem.message} ${problem.hint}`);
  return (
    <div className="state error case-problem" role="alert" ref={panel}>
      <span className="state-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <div className="state-body">
        <h3>{problem.title}</h3>
        <p>{problem.message}</p>
        {lost && <p className="case-problem-lost">{lost}</p>}
        {problem.hint && <p className="state-hint">{problem.hint}</p>}
        <div className="state-actions">
          <button type="button" className="primary compact" onClick={onAction}>
            {PROBLEM_COPY[kind].action}
          </button>
        </div>
      </div>
    </div>
  );
}
