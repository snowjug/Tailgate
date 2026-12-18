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
import { anyCensored, CENSORING_KEY } from "../../lib/lab/censoring";
import { factsOf, type FactId } from "../../lib/lab/facts";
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

const FACT_ICON: Record<FactId, LucideIcon> = {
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

const WHY: Record<FileResult["outcome"], string> = {
  ok: "Matches",
  mismatch: "Hash differs",
  missing: "Not found",
  failed: "Could not load",
};

function BrowserResult({ check }: { check: BrowserCheck }) {
  if (check.phase === "idle") return null;
  if (check.phase === "running")
    return (
      <p className="verify-result" data-state="running" role="status">
        <Ring share={check.total ? check.done / check.total : 0} size={36} />
        <span>
          Checking <b>{check.done}</b>/{check.total} records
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
          ? "No records to check"
          : summary.ok
            ? `All ${summary.total} records match the manifest`
            : `Verification failed: ${summary.matched} of ${summary.total} records match`}
      </span>
    </p>
  );
}

function ServerResult({ check }: { check: ServerCheck }) {
  if (check.phase === "idle") return null;
  if (check.phase === "running")
    return (
      <p className="verify-result" data-state="running" role="status">
        <LoaderCircle size={22} className="spin" aria-hidden="true" />
        <span>Asking the server</span>
      </p>
    );
  if (check.phase === "failed")
    return (
      <p className="verify-result" data-state="failed" role="alert">
        <CircleX size={22} aria-hidden="true" />
        <span>{check.message}</span>
      </p>
    );
  const { result } = check;
  const matched = result.files.filter((file) => file.ok).length;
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
            ? `The server's checks pass: ${matched}/${result.files.length} records match`
            : `The server's checks fail: ${matched}/${result.files.length} records match`}
          {result.partial && " (benchmark still running)"}
        </p>
        {result.message && <p className="verify-detail">{result.message}</p>}
        {result.rules.length > 0 && (
          <details className="verify-rules">
            <summary>What the server checks</summary>
            <ul>
              {result.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}

function Records({
  entry,
  check,
}: {
  entry: BenchmarkEntry;
  check: BrowserCheck;
}) {
  const files = entry.manifest?.files ?? {};
  const names = Object.keys(files).sort();
  const results = new Map<string, FileResult>(
    check.phase === "idle"
      ? []
      : check.results.map((result) => [result.name, result]),
  );
  if (!names.length) return <p className="data-note">No raw records yet</p>;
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
                <CircleCheck size={16} aria-label="Matches the manifest" />
              )}
              {state === "failed" && (
                <CircleX size={16} aria-label="Does not match the manifest" />
              )}
              {state === "pending" && (
                <LoaderCircle
                  size={16}
                  className="spin"
                  aria-label="Checking"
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
              <span className="file-why">{WHY[result.outcome]}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Content({
  entry,
  verification,
}: {
  entry: BenchmarkEntry;
  verification: ReturnType<typeof useVerification>;
}) {
  const { manifest, analysis } = entry;
  const { browser, server, checkInBrowser, checkOnServer } = verification;
  if (!manifest) return null;
  const hasFiles = Object.keys(manifest.files ?? {}).length > 0;
  return (
    <>
      <p className="data-id">
        <code>{entry.id}</code>
        <StateBadge
          state={entry.state}
          pairs={analysis?.pairs ?? null}
          target={analysis?.target ?? null}
        />
      </p>
      <section className="data-section" aria-labelledby="data-facts">
        <h3 id="data-facts">How it was measured</h3>
        <dl className="facts">
          {factsOf(manifest, analysis).map((fact) => {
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
      </section>
      <section className="data-section" aria-labelledby="data-verify">
        <h3 id="data-verify">Verify</h3>
        <div className="verify-actions">
          <button
            type="button"
            className="verify-button"
            data-primary="true"
            disabled={!hasFiles || browser.phase === "running"}
            onClick={() => void checkInBrowser()}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            Verify in browser
          </button>
          {!STATIC && (
            <button
              type="button"
              className="verify-button"
              disabled={server.phase === "running"}
              onClick={() => void checkOnServer()}
            >
              <Server size={16} aria-hidden="true" />
              Verify on server
            </button>
          )}
        </div>
        <BrowserResult check={browser} />
        {!STATIC && <ServerResult check={server} />}
      </section>
      <section className="data-section" aria-labelledby="data-records">
        <h3 id="data-records">Raw records</h3>
        <Records entry={entry} check={browser} />
      </section>
      {analysis && (
        <section className="data-section" aria-labelledby="data-values">
          <h3 id="data-values">Every repetition</h3>
          {anyCensored(analysis) && (
            <p className="data-note">{CENSORING_KEY}</p>
          )}
          <DataTable analysis={analysis} />
        </section>
      )}
    </>
  );
}

// The make target that re-runs each protocol's benchmark.
const COMMANDS = [
  ["v1", "make bench"],
  ["v2", "make bench-v2"],
  ["v3", "make bench-v3"],
] as const;

function Reproduce() {
  return (
    <section className="data-section" aria-labelledby="data-repro">
      <h3 id="data-repro">
        <Terminal size={15} aria-hidden="true" />
        Reproduce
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

// The button, and the drawer behind it: how the numbers were measured, the raw records they
// come from, and two ways to check that those records are what the manifest says they are.
export function Data({ entry }: { entry: BenchmarkEntry | null }) {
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
        Data
      </button>
      <Drawer open={open} title="Data" onClose={close} returnFocus={trigger}>
        {entry && <Content entry={entry} verification={verification} />}
        <Reproduce />
      </Drawer>
    </>
  );
}
