import {
  ArrowRight,
  ChevronDown,
  CloudOff,
  FlaskConical,
  Info,
  Loader,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api } from "../api";
import { describeError, type FriendlyError } from "../lib/errors";
import { classifyEvidence } from "../lib/evidence";
import { formatMetric } from "../metrics";
import { EVIDENCE_POLL_MS, useEvidence } from "../session/useEvidence";
import type { Benchmark, Health, MetricRange } from "../types";
import { EvidenceCaption } from "./EvidenceCaption";
import { QuotaNote } from "./QuotaNote";
import { RunningCard } from "./RunningCard";

// "0.58 [0.5, 0.6]" may wrap between the mean and the range, never inside the range.
function Metric({ range }: { range: MetricRange | null | undefined }) {
  const text = formatMetric(range);
  const split = text.indexOf(" [");
  return split < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, split)}{" "}
      <span className="range">{text.slice(split + 1)}</span>
    </>
  );
}

const metrics: [string, string][] = [
  ["known_failure_modes", "Known failure modes discovered"],
  ["failure_detection_rate", "Failure detection rate"],
  ["repeated_failed_approaches", "Repeated failed approaches"],
  ["valid_executable_tests", "Valid executable tests"],
  ["regression_tests_passed", "Regression tests passed"],
  ["rounds_required", "Rounds required"],
  ["cross_domain_transfer", "Cross-domain lesson transfer"],
];

function loadedNote(record: Benchmark): string {
  const label =
    record.source === "scripted"
      ? "SCRIPTED harness record: not model output and not evidence of improvement."
      : "Only validated evidence is shown in the table above, never a record looked up by ID.";
  return `${label} Status: ${record.status}${record.notice ? ` · ${record.notice}` : ""}`;
}

export function Lab({ health }: { health: Health | null }) {
  const ids = useId();
  const polled = useEvidence(true);
  const view = classifyEvidence(polled.evidence);
  const running = polled.evidence?.running ?? null;
  const quota = polled.quota ?? health?.quota ?? null;
  const settled = polled.evidence !== null || polled.error !== null;
  const phase = !settled
    ? "loading"
    : view.kind === "available"
      ? "available"
      : polled.evidence
        ? "unavailable"
        : "error";
  const real = view.kind === "available";

  const [benchmark, setBenchmark] = useState<Benchmark | null>(null);
  const [id, setId] = useState(
    () => localStorage.getItem("tailgate-benchmark") ?? "",
  );
  const [error, setError] = useState<FriendlyError | null>(null);
  const [busy, setBusy] = useState(false);
  const online = health !== null;
  const pending =
    benchmark?.status === "queued" || benchmark?.status === "running";

  useEffect(() => {
    if (!pending || !benchmark) return;
    const timer = window.setInterval(() => {
      api
        .benchmark(benchmark.id)
        .then(setBenchmark)
        .catch((err: unknown) => {
          setError(describeError(err, "benchmark"));
          setBenchmark((previous) =>
            previous ? { ...previous, status: "failed" } : null,
          );
        });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pending, benchmark]);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      setBenchmark(await api.benchmark(id));
      localStorage.setItem("tailgate-benchmark", id);
    } catch (err) {
      setError(describeError(err, "benchmark"));
      setBenchmark(null);
    } finally {
      setBusy(false);
    }
  }

  async function start(provider: "scripted" | "groq") {
    setBusy(true);
    setError(null);
    try {
      const record = await api.createBenchmark(provider);
      setBenchmark(record);
      setId(record.id);
      localStorage.setItem("tailgate-benchmark", record.id);
    } catch (err) {
      setError(describeError(err, "benchmark"));
    } finally {
      setBusy(false);
    }
  }

  const realReady = Boolean(
    health?.real_model_configured && health.memory_configured,
  );
  const missing = [
    !health?.real_model_configured && "GROQ_API_KEY",
    !health?.memory_configured && "HINDSIGHT_API_KEY",
  ].filter(Boolean);
  const why = !online
    ? "Both buttons need the backend, which is offline right now."
    : running
      ? "A real benchmark is already running on this server. It continues by itself; starting another would compete for the same free-tier requests."
      : realReady
        ? "A real benchmark takes hours on the free tier and every request counts against the daily quota. make bench does the same from a terminal and resumes after an interruption."
        : `The real benchmark is unavailable: this server lacks ${missing.join(" and ")}. The scripted harness only checks the plumbing.`;
  const now = polled.checkedAt ?? Date.now();

  return (
    <div className="lab" data-evidence={phase}>
      <section className="panel lab-hero" aria-labelledby={`${ids}-hero`}>
        <div>
          <span className="eyebrow violet-text">Measure. Don’t claim.</span>
          <h2 id={`${ids}-hero`}>Does remembering make a difference?</h2>
          <p>
            Same model. Same scenario. Same budget. The only difference is
            access to verified experience.
          </p>
        </div>
        <div className="comparison-symbol" aria-hidden="true">
          <span>OFF</span>
          <ArrowRight size={26} />
          <b>ON</b>
        </div>
      </section>

      {running && <RunningCard running={running} now={now} />}

      {polled.error && (
        <div className="alert" role="alert">
          {polled.error.offline ? (
            <CloudOff size={18} aria-hidden="true" />
          ) : (
            <TriangleAlert size={18} aria-hidden="true" />
          )}
          <div>
            <strong>{polled.error.title}</strong>
            <p>
              {polled.error.message} {polled.error.hint} This screen checks
              again every {EVIDENCE_POLL_MS / 1000} seconds.
            </p>
          </div>
        </div>
      )}

      <section className="panel metric-panel" aria-labelledby={`${ids}-table`}>
        <div className="metric-head">
          <FlaskConical className="violet-text" size={22} aria-hidden="true" />
          <div>
            <h3 id={`${ids}-table`}>Memory OFF vs Memory ON</h3>
            <p>
              {real
                ? `Real model · mean [min, max] across ${view.facts.repetitions} paired repetitions`
                : "Nothing has been measured with a real model yet."}
            </p>
          </div>
          <span className={`badge ${real ? "emerald" : "amber"}`}>
            {real ? "Measured" : "Awaiting evidence"}
          </span>
        </div>
        {view.kind === "unavailable" && phase !== "loading" && (
          <div className="why-tbd">
            <Info size={16} aria-hidden="true" />
            <div>
              <p>
                <b>TBD means not measured.</b> These cells fill only from a real
                Groq model run against real Hindsight that the server has
                validated, with every raw record saved. Scripted runs never fill
                them.
              </p>
              {polled.evidence && <p className="reason">{view.reason}</p>}
              {running && (
                <p>
                  A real benchmark is running now. Its numbers appear here when
                  it finishes and passes validation.
                </p>
              )}
            </div>
          </div>
        )}
        <figure className="evidence">
          <div className="table-scroll">
            <table aria-busy={phase === "loading"}>
              <caption className="sr-only">
                Memory OFF compared with Memory ON for seven evaluation metrics
              </caption>
              <thead>
                <tr>
                  <th scope="col">Evaluation metric</th>
                  <th scope="col">
                    <span className="dot off" aria-hidden="true" />
                    Memory OFF
                  </th>
                  <th scope="col">
                    <span className="dot on" aria-hidden="true" />
                    Memory ON
                  </th>
                </tr>
              </thead>
              <tbody>
                {metrics.map(([key, label]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    {phase === "loading" ? (
                      <>
                        <td>
                          <span className="skeleton cell" aria-hidden="true" />
                        </td>
                        <td>
                          <span className="skeleton cell" aria-hidden="true" />
                        </td>
                      </>
                    ) : (
                      <>
                        <td className={real ? "" : "tbd"}>
                          <Metric
                            range={
                              view.kind === "available"
                                ? view.manifest.summary.off[key]
                                : null
                            }
                          />
                        </td>
                        <td className={real ? "violet-text" : "tbd"}>
                          <Metric
                            range={
                              view.kind === "available"
                                ? view.manifest.summary.on[key]
                                : null
                            }
                          />
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.kind === "available" && <EvidenceCaption facts={view.facts} />}
        </figure>
        {view.kind !== "available" && (
          <p className="table-footnote">
            Source: none yet · a validated real Groq + Hindsight benchmark is
            required
          </p>
        )}
      </section>

      <section className="panel experiment" aria-labelledby={`${ids}-exp`}>
        <div className="experiment-copy">
          <h3 id={`${ids}-exp`}>Reproduce the experiment.</h3>
          <p>
            E-commerce seeds the lesson. Ticket booking tests transfer. Every
            raw run is saved, including failures.
          </p>
          <QuotaNote quota={quota} />
        </div>
        <div className="experiment-actions">
          <button
            className="primary"
            disabled={!realReady || busy || pending || Boolean(running)}
            aria-describedby={`${ids}-why`}
            onClick={() => void start("groq")}
          >
            Run real benchmark
            <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button
            className="secondary"
            disabled={!online || busy || pending}
            onClick={() => void start("scripted")}
          >
            Test scripted harness
          </button>
        </div>
        <p className="field-help" id={`${ids}-why`}>
          {why}
        </p>
        <details className="advanced manual">
          <summary>
            Look up a recorded benchmark by ID (harness checks)
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <form
            className="load-benchmark"
            onSubmit={(event) => {
              event.preventDefault();
              void load();
            }}
          >
            <div>
              <label htmlFor={`${ids}-id`}>Recorded benchmark ID</label>
              <input
                id={`${ids}-id`}
                placeholder="e.g. scripted-… (numbers are never shown here)"
                value={id}
                onChange={(event) => setId(event.target.value)}
              />
            </div>
            <button
              className="secondary"
              disabled={!id || !online || busy || pending}
            >
              Load record
            </button>
          </form>
        </details>
        {pending && (
          <p className="progress" role="status">
            <Loader size={16} aria-hidden="true" className="spin" />
            Benchmark {benchmark?.status}… checking once a second.
          </p>
        )}
        {benchmark && !pending && (
          <p className="notice" role="status">
            {loadedNote(benchmark)}
          </p>
        )}
        {benchmark?.error && (
          <div className="alert" role="alert">
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <strong>The benchmark did not complete</strong>
              <p>{benchmark.error}</p>
            </div>
          </div>
        )}
        {error && (
          <div className="alert" role="alert">
            {error.offline ? (
              <CloudOff size={18} aria-hidden="true" />
            ) : (
              <TriangleAlert size={18} aria-hidden="true" />
            )}
            <div>
              <strong>{error.title}</strong>
              <p>
                {error.message} {error.hint}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
