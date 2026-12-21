import {
  Ban,
  BrainCircuit,
  CalendarCheck,
  CircleCheck,
  CircleX,
  Clock,
  Database,
  Dices,
  FileJson,
  Fingerprint,
  Gauge,
  GitCommitHorizontal,
  Hourglass,
  ListChecks,
  LoaderCircle,
  Repeat,
  ScrollText,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Swords,
  Terminal,
  Thermometer,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { api } from "../../api";
import { LAB, type LabWords } from "../../copy/lab";
import { fill } from "../../copy/template";
import { useView, type ViewMode } from "../../copy/view";
import { anyCensored, censoringKey } from "../../lib/lab/censoring";
import { factsOf, plainFactsOf, type FactId } from "../../lib/lab/facts";
import { capitalised } from "../../lib/lab/names";
import type { FileResult } from "../../lib/lab/verify";
import { STATIC } from "../../static";
import type { BenchmarkEntry } from "../../types";
import { DataTable } from "./DataTable";
import { Drawer } from "./Drawer";
import { Ring } from "./Ring";
import { StateBadge } from "./StateBadge";
import {
  useVerification,
  type BrowserCheck,
  type ServerCheck,
} from "./useVerification";

type Words = LabWords["data"];

const FACT_ICON: Record<FactId, LucideIcon> = {
  tries: ListChecks,
  models: BrainCircuit,
  temperature: Thermometer,
  protocol: ScrollText,
  seeds: Dices,
  rounds: Repeat,
  levers: SlidersHorizontal,
  requests: Gauge,
  discarded: Ban,
  created: Clock,
  completed: CalendarCheck,
  quota: Zap,
  waited: Hourglass,
  revision: GitCommitHorizontal,
  prereg: Fingerprint,
  guidance: Swords,
};

function BrowserResult({
  check,
  view,
}: {
  check: BrowserCheck;
  view: ViewMode;
}) {
  const words = LAB[view].data;
  const plain = view === "plain";
  if (check.phase === "idle") return null;
  if (check.phase === "running")
    return (
      <p className="verify-result" data-state="running" role="status">
        <Ring share={check.total ? check.done / check.total : 0} size={36} />
        <span>
          {plain ? (
            fill(words.checking, { done: check.done, total: check.total })
          ) : (
            <>
              Checking <b>{check.done}</b>/{check.total} records
            </>
          )}
        </span>
      </p>
    );
  const { summary } = check;
  return (
    <p
      className="verify-result"
      data-state={summary.ok ? "ok" : "failed"}
      role={summary.ok ? "status" : "alert"}
    >
      {summary.ok ? (
        <CircleCheck size={22} aria-hidden="true" />
      ) : (
        <CircleX size={22} aria-hidden="true" />
      )}
      <span>
        {summary.total === 0
          ? words.none
          : summary.ok
            ? fill(words.allMatch, { total: summary.total })
            : fill(words.someFail, {
                matched: summary.matched,
                total: summary.total,
              })}
        {plain && !summary.ok && summary.total > 0 && (
          <span className="verify-detail">{words.failNext}</span>
        )}
      </span>
    </p>
  );
}

function ServerResult({ check, view }: { check: ServerCheck; view: ViewMode }) {
  const words = LAB[view].data;
  const plain = view === "plain";
  if (check.phase === "idle") return null;
  if (check.phase === "running")
    return (
      <p className="verify-result" data-state="running" role="status">
        <LoaderCircle size={22} className="spin" aria-hidden="true" />
        <span>{words.asking}</span>
      </p>
    );
  if (check.phase === "failed") {
    const Wrap = plain ? "div" : "p";
    return (
      <Wrap className="verify-result" data-state="failed" role="alert">
        <CircleX size={22} aria-hidden="true" />
        {plain ? (
          <div>
            <p>{words.serverDown}</p>
            <details className="verify-rules" data-technical="true">
              <summary>{words.technicalSummary}</summary>
              <p className="verify-detail">{check.message}</p>
            </details>
          </div>
        ) : (
          <span>{check.message}</span>
        )}
      </Wrap>
    );
  }
  const { result } = check;
  const matched = result.files.filter((file) => file.ok).length;
  const counts = { matched, total: result.files.length };
  return (
    <div
      className="verify-result"
      data-state={result.ok ? "ok" : "failed"}
      role={result.ok ? "status" : "alert"}
    >
      {result.ok ? (
        <CircleCheck size={22} aria-hidden="true" />
      ) : (
        <CircleX size={22} aria-hidden="true" />
      )}
      <div>
        <p>
          {result.ok
            ? fill(words.serverOk, counts)
            : fill(words.serverFail, counts)}
          {result.partial && words.stillRunning}
        </p>
        {plain ? (
          (result.message || result.rules.length > 0) && (
            <details className="verify-rules" data-technical="true">
              <summary>{words.technicalSummary}</summary>
              {result.message && (
                <p className="verify-detail">{result.message}</p>
              )}
              {result.rules.length > 0 && (
                <>
                  <p>{words.rules}</p>
                  <ul>
                    {result.rules.map((rule) => (
                      <li key={rule}>{rule}</li>
                    ))}
                  </ul>
                </>
              )}
            </details>
          )
        ) : (
          <>
            {result.message && (
              <p className="verify-detail">{result.message}</p>
            )}
            {result.rules.length > 0 && (
              <details className="verify-rules">
                <summary>{words.rules}</summary>
                <ul>
                  {result.rules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Records({
  entry,
  check,
  words,
}: {
  entry: BenchmarkEntry;
  check: BrowserCheck;
  words: Words;
}) {
  const files = entry.manifest?.files ?? {};
  const names = Object.keys(files).sort();
  const results = new Map<string, FileResult>(
    check.phase === "idle"
      ? []
      : check.results.map((result) => [result.name, result]),
  );
  if (!names.length) return <p className="data-note">{words.noRecords}</p>;
  return (
    <ul className="files">
      {names.map((name) => {
        const result = results.get(name);
        const state = result
          ? result.outcome === "ok"
            ? "ok"
            : "failed"
          : check.phase === "running"
            ? "pending"
            : "idle";
        return (
          <li key={name} data-state={state}>
            <span className="file-mark">
              {state === "ok" && (
                <CircleCheck size={16} aria-label={words.matches} />
              )}
              {state === "failed" && (
                <CircleX size={16} aria-label={words.differs} />
              )}
              {state === "pending" && (
                <LoaderCircle
                  size={16}
                  className="spin"
                  aria-label={words.checkingFile}
                />
              )}
              {state === "idle" && <FileJson size={16} aria-hidden="true" />}
            </span>
            <a
              href={api.evidenceFileUrl(entry.id, name)}
              target="_blank"
              rel="noreferrer"
            >
              {name}
            </a>
            <code title={files[name]}>{files[name].slice(0, 10)}</code>
            {result && result.outcome !== "ok" && (
              <span className="file-why">{words.why[result.outcome]}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Facts({ facts }: { facts: ReturnType<typeof factsOf> }) {
  return (
    <dl className="facts">
      {facts.map((fact) => {
        const Icon = FACT_ICON[fact.id];
        return (
          <div
            key={fact.id}
            data-tone={fact.tone}
            data-wide={fact.value.length > 32}
          >
            <dt>
              <Icon size={15} aria-hidden="true" />
              {fact.label}
            </dt>
            <dd>
              {fact.id === "revision" || fact.id === "prereg" ? (
                <code>{fact.value}</code>
              ) : (
                fact.value
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

// The make target that re-runs each protocol's benchmark.
const COMMANDS = [
  ["v1", "make bench"],
  ["v2", "make bench-v2"],
  ["v3", "make bench-v3"],
] as const;

function Reproduce({ words }: { words: Words }) {
  return (
    <section className="data-section" aria-labelledby="data-repro">
      <h3 id="data-repro">
        <Terminal size={15} aria-hidden="true" />
        {words.reproduce}
      </h3>
      <ul className="commands">
        {COMMANDS.map(([protocol, command]) => (
          <li key={protocol}>
            <span>{protocol}</span>
            <code>{command}</code>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Content({
  entry,
  name,
  verification,
  view,
}: {
  entry: BenchmarkEntry;
  name: string | null;
  verification: ReturnType<typeof useVerification>;
  view: ViewMode;
}) {
  const { manifest, analysis } = entry;
  const { browser, server, checkInBrowser, checkOnServer } = verification;
  const words = LAB[view].data;
  const plain = view === "plain";
  if (!manifest) return null;
  const hasFiles = Object.keys(manifest.files ?? {}).length > 0;
  const raw = (
    <section className="data-section" aria-labelledby="data-records">
      <h3 id="data-records">{words.records}</h3>
      <Records entry={entry} check={browser} words={words} />
    </section>
  );
  return (
    <>
      <p className="data-id">
        {plain ? (
          <span className="data-name">
            {capitalised(name ?? LAB.plain.picker.record)}
          </span>
        ) : (
          <code>{entry.id}</code>
        )}
        <StateBadge
          state={entry.state}
          pairs={analysis?.pairs ?? null}
          target={analysis?.target ?? null}
        />
      </p>
      <section className="data-section" aria-labelledby="data-facts">
        <h3 id="data-facts">{words.how}</h3>
        <Facts
          facts={
            plain
              ? plainFactsOf(manifest, analysis)
              : factsOf(manifest, analysis)
          }
        />
      </section>
      <section className="data-section" aria-labelledby="data-verify">
        <h3 id="data-verify">{words.verify}</h3>
        {plain && <p className="data-note">{words.verifyLead}</p>}
        <div className="verify-actions">
          <button
            type="button"
            className="verify-button"
            data-primary="true"
            disabled={!hasFiles || browser.phase === "running"}
            onClick={() => void checkInBrowser()}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            {words.inBrowser}
          </button>
          {!STATIC && (
            <button
              type="button"
              className="verify-button"
              disabled={server.phase === "running"}
              onClick={() => void checkOnServer()}
            >
              <Server size={16} aria-hidden="true" />
              {words.onServer}
            </button>
          )}
        </div>
        <BrowserResult check={browser} view={view} />
        {!STATIC && <ServerResult check={server} view={view} />}
      </section>
      {!plain && raw}
      {analysis && (
        <section className="data-section" aria-labelledby="data-values">
          <h3 id="data-values">{words.every}</h3>
          {plain && <p className="data-note">{words.everyLead}</p>}
          {anyCensored(analysis) && (
            <p className="data-note">{censoringKey(view)}</p>
          )}
          <DataTable analysis={analysis} />
        </section>
      )}
      {plain && (
        <details className="data-technical" data-technical="true">
          <summary>{words.technicalSummary}</summary>
          <p className="data-id">
            <code>{entry.id}</code>
          </p>
          <Facts facts={factsOf(manifest, analysis)} />
          {raw}
          <Reproduce words={words} />
        </details>
      )}
    </>
  );
}

// The button, and the drawer behind it: how the numbers were measured, the raw records they
// come from, and two ways to check that those records are what the manifest says they are. In the
// Plain view the open part is what a stranger can read, and everything technical (the model, the
// settings, the hashes, the records and the commands) is inside "Technical details".
export function Data({
  entry,
  name = null,
}: {
  entry: BenchmarkEntry | null;
  // The Plain view's name for this benchmark: "the third round of tests".
  name?: string | null;
}) {
  const view = useView();
  const words = LAB[view].data;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const verification = useVerification(
    entry?.manifest ? entry.id : null,
    entry?.manifest?.files,
  );
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="data-button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Database size={16} aria-hidden="true" />
        {words.button}
      </button>
      <Drawer
        open={open}
        title={words.title}
        onClose={close}
        returnFocus={trigger}
      >
        {view === "plain" && <p className="data-lead">{words.lead}</p>}
        {entry && (
          <Content
            entry={entry}
            name={name}
            verification={verification}
            view={view}
          />
        )}
        {view === "plain" && !entry?.manifest && (
          <details className="data-technical" data-technical="true">
            <summary>{words.technicalSummary}</summary>
            <Reproduce words={words} />
          </details>
        )}
        {view === "technical" && <Reproduce words={words} />}
      </Drawer>
    </>
  );
}
