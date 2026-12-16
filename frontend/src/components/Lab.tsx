import {
  ArrowRight,
  CloudOff,
  FlaskConical,
  Info,
  Loader,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api } from "../api";
import { describeError, type FriendlyError } from "../lib/errors";
import { formatMetric } from "../metrics";
import type { Benchmark, Health } from "../types";

const metrics: [string, string][] = [
  ["known_failure_modes", "Known failure modes discovered"],
  ["failure_detection_rate", "Failure detection rate"],
  ["repeated_failed_approaches", "Repeated failed approaches"],
  ["valid_executable_tests", "Valid executable tests"],
  ["regression_tests_passed", "Regression tests passed"],
  ["rounds_required", "Rounds required"],
  ["cross_domain_transfer", "Cross-domain lesson transfer"],
];

export function Lab({ health }: { health: Health | null }) {
  const ids = useId();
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

  const real =
    benchmark?.source === "groq" &&
    benchmark.memory_backend === "hindsight" &&
    benchmark.status === "completed";
  const realReady = Boolean(
    health?.real_model_configured && health.memory_configured,
  );
  const missing = [
    !health?.real_model_configured && "GROQ_API_KEY",
    !health?.memory_configured && "HINDSIGHT_API_KEY",
  ].filter(Boolean);

  return (
    <div className="lab">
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

      <section className="panel metric-panel" aria-labelledby={`${ids}-table`}>
        <div className="metric-head">
          <FlaskConical className="violet-text" size={22} aria-hidden="true" />
          <div>
            <h3 id={`${ids}-table`}>Memory OFF vs Memory ON</h3>
            <p>
              {real
                ? "Real model · mean [min, max] across recorded repetitions"
                : "Nothing has been measured with a real model yet."}
            </p>
          </div>
          <span className={`badge ${real ? "emerald" : "amber"}`}>
            {real ? "Measured" : "Awaiting evidence"}
          </span>
        </div>
        {!real && (
          <p className="why-tbd">
            <Info size={16} aria-hidden="true" />
            TBD means not measured. These cells fill only from a real Groq model
            run against real Hindsight, with every raw record saved. Scripted
            runs test the harness and never fill them.
          </p>
        )}
        <div className="table-scroll">
          <table>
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
                  <td className={real ? "" : "tbd"}>
                    {formatMetric(real ? benchmark.summary?.off[key] : null)}
                  </td>
                  <td className={real ? "violet-text" : "tbd"}>
                    {formatMetric(real ? benchmark.summary?.on[key] : null)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="table-footnote">
          Source:{" "}
          {real
            ? benchmark.id
            : "none yet · a real Groq + Hindsight experiment is required"}
        </p>
      </section>

      <section className="panel experiment" aria-labelledby={`${ids}-exp`}>
        <div className="experiment-copy">
          <h3 id={`${ids}-exp`}>Reproduce the experiment.</h3>
          <p>
            E-commerce seeds the lesson. Ticket booking tests transfer. Every
            raw run is saved, including failures.
          </p>
        </div>
        <div className="experiment-actions">
          <button
            className="primary"
            disabled={!realReady || busy || pending}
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
          {!online
            ? "Both buttons need the backend, which is offline right now."
            : realReady
              ? "The real benchmark calls Groq and Hindsight and takes a while. Every repetition is saved under results/."
              : `The real benchmark is unavailable: this server lacks ${missing.join(" and ")}. The scripted harness only checks the plumbing.`}
        </p>
        <form
          className="load-benchmark"
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
        >
          <div>
            <label htmlFor={`${ids}-id`}>Load a recorded benchmark</label>
            <input
              id={`${ids}-id`}
              placeholder="Benchmark ID, e.g. groq-… or scripted-…"
              value={id}
              onChange={(event) => setId(event.target.value)}
            />
          </div>
          <button
            className="secondary"
            disabled={!id || !online || busy || pending}
          >
            Load evidence
          </button>
        </form>
        {pending && (
          <p className="progress" role="status">
            <Loader size={16} aria-hidden="true" className="spin" />
            Benchmark {benchmark?.status}… checking once a second.
          </p>
        )}
        {benchmark && !pending && (
          <p className="notice" role="status">
            {benchmark.source === "scripted" &&
              "SCRIPTED · not model output or memory-improvement evidence. "}
            Status: {benchmark.status}
            {benchmark.notice ? ` · ${benchmark.notice}` : ""}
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
