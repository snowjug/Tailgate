import { useMemo, useState } from "react";
import { LAB, type ProblemKind } from "../../copy/lab";
import { useView } from "../../copy/view";
import { chipOf, defaultChoice, entriesOf } from "../../lib/evidence";
import { plainNames } from "../../lib/lab/names";
import { useEvidence } from "../../session/useEvidence";
import { STATIC } from "../../static";
import { Answer } from "./Answer";
import { Data } from "./Data";
import { Empty } from "./Empty";
import { LabSkeleton } from "./LabSkeleton";
import { Measured } from "./Measured";
import { Picker } from "./Picker";
import { Plots } from "./Plots";
import { Problem } from "./Problem";
import { Race } from "./Race";
import { Verdict } from "./Verdict";

// The Intelligence Lab ("Does it work?" in the Plain view): every benchmark the server has validated
// or is still measuring, the verdict it computed, and the evidence behind it. It only ever reads;
// nothing here can start a run. The Plain view starts with the short answer and what was measured,
// and keeps the rest below it; the Technical view is the screen it has always been.
export default function LabScreen() {
  const view = useView();
  const plain = view === "plain";
  const words = LAB[view];
  const { evidence, error, loading, refresh } = useEvidence(true);
  const entries = useMemo(() => entriesOf(evidence), [evidence]);
  const names = useMemo(() => plainNames(entries), [entries]);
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
  const kind: ProblemKind = STATIC
    ? "static"
    : error?.offline
      ? "offline"
      : "other";
  // What a record that failed its check can offer instead: the newest one that passed.
  const passed = defaultChoice(
    entries.filter((candidate) => candidate.state !== "invalid"),
  );
  const name = entry ? (names.get(entry.id) ?? null) : null;

  return (
    <div className="lab" data-evidence={phase}>
      <header className="lab-head">
        <p className="lab-intro">{words.intro}</p>
        {chips.length > 0 && (
          <Picker
            chips={chips}
            selected={selectedId}
            now={Date.now()}
            onSelect={setPicked}
            names={names}
          />
        )}
        <Data entry={entry} name={name} />
      </header>
      {error && (
        <Problem
          error={error}
          busy={loading}
          kind={kind}
          kept={evidence !== null}
          onRetry={refresh}
        />
      )}
      {phase === "unavailable" &&
        (plain ? (
          <Empty reason={evidence?.reason ?? null} running={running} />
        ) : (
          <p className="lab-empty">
            {words.empty}
            {evidence?.reason ? ` · ${evidence.reason}` : ""}
          </p>
        ))}
      {phase === "available" && entry && (
        <>
          <Answer
            entry={entry}
            name={name}
            live={chipOf(entry, running).live?.status ?? null}
            onOther={
              passed && passed !== entry.id ? () => setPicked(passed) : null
            }
            onRetry={refresh}
            busy={loading}
          />
          <Measured entry={entry} />
          <Verdict entry={entry} />
        </>
      )}
      {(!plain || analysis) && (
        <Race
          key={selectedId ?? "none"}
          sequences={analysis?.sequences ?? []}
        />
      )}
      {(!plain || analysis) && <Plots analysis={analysis} />}
    </div>
  );
}
