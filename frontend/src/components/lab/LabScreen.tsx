import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import type { FriendlyError } from "../../lib/errors";
import { chipOf, defaultChoice, entriesOf } from "../../lib/evidence";
import { useEvidence } from "../../session/useEvidence";
import { Data } from "./Data";
import { LabSkeleton } from "./LabSkeleton";
import { Picker } from "./Picker";
import { Plots } from "./Plots";
import { Race } from "./Race";
import { Tip } from "./Tip";
import { Verdict } from "./Verdict";

function Problem({
  error,
  busy,
  onRetry,
}: {
  error: FriendlyError;
  busy: boolean;
  onRetry: () => void;
}) {
  const Icon = error.offline ? CloudOff : TriangleAlert;
  return (
    <div className="lab-problem" role="alert">
      <Icon size={20} aria-hidden="true" />
      <div>
        <strong>{error.title}</strong>
        <span>{error.message}</span>
      </div>
      <Tip text={error.hint}>
        <button
          type="button"
          className="retry"
          aria-label="Try again"
          aria-busy={busy}
          onClick={onRetry}
        >
          <RefreshCw
            size={16}
            className={busy ? "spin" : undefined}
            aria-hidden="true"
          />
        </button>
      </Tip>
    </div>
  );
}

// The Intelligence Lab: every benchmark the server has validated or is still measuring, the
// verdict it computed, and the evidence behind it. It only ever reads; nothing here can start a run.
export default function LabScreen() {
  const { evidence, error, loading, refresh } = useEvidence(true);
  const entries = useMemo(() => entriesOf(evidence), [evidence]);
  const [picked, setPicked] = useState<string | null>(null);
  const selectedId =
    picked && entries.some((entry) => entry.id === picked)
      ? picked
      : defaultChoice(entries);
  const entry =
    entries.find((candidate) => candidate.id === selectedId) ?? null;
  const running = evidence?.running ?? null;
  const chips = useMemo(
    () => entries.map((candidate) => chipOf(candidate, running)),
    [entries, running],
  );

  if (evidence === null && error === null) return <LabSkeleton />;
  // The same words the capture and audit scripts wait for.
  const phase =
    evidence === null
      ? "error"
      : entries.length === 0
        ? "unavailable"
        : "available";
  const analysis = phase === "available" ? (entry?.analysis ?? null) : null;

  return (
    <div className="lab" data-evidence={phase}>
      <header className="lab-head">
        <p className="lab-intro">
          Same model, same budget: only memory differs.
        </p>
        {chips.length > 0 && (
          <Picker
            chips={chips}
            selected={selectedId}
            now={Date.now()}
            onSelect={setPicked}
          />
        )}
        <Data entry={entry} />
      </header>
      {error && <Problem error={error} busy={loading} onRetry={refresh} />}
      {phase === "unavailable" && (
        <p className="lab-empty">
          No benchmark yet
          {evidence?.reason ? ` · ${evidence.reason}` : ""}
        </p>
      )}
      {phase === "available" && entry && <Verdict entry={entry} />}
      <Race key={selectedId ?? "none"} sequences={analysis?.sequences ?? []} />
      <Plots analysis={analysis} />
    </div>
  );
}
