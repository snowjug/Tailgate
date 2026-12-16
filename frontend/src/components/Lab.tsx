import { FlaskConical, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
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
  const [benchmark, setBenchmark] = useState<Benchmark | null>(null);
  const [id, setId] = useState(
    () => localStorage.getItem("tailgate-benchmark") ?? "",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending =
    benchmark?.status === "queued" || benchmark?.status === "running";

  useEffect(() => {
    if (!pending || !benchmark) return;
    const timer = window.setInterval(() => {
      api
        .benchmark(benchmark.id)
        .then(setBenchmark)
        .catch((err: Error) => {
          setError(err.message);
          setBenchmark((previous) =>
            previous ? { ...previous, status: "failed" } : null,
          );
        });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pending, benchmark]);

  async function load() {
    setBusy(true);
    setError("");
    try {
      setBenchmark(await api.benchmark(id));
      localStorage.setItem("tailgate-benchmark", id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Benchmark unavailable");
      setBenchmark(null);
    } finally {
      setBusy(false);
    }
  }

  async function start(provider: "scripted" | "groq") {
    setBusy(true);
    setError("");
    try {
      const record = await api.createBenchmark(provider);
      setBenchmark(record);
      setId(record.id);
      localStorage.setItem("tailgate-benchmark", record.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Benchmark could not start",
      );
    } finally {
      setBusy(false);
    }
  }

  const real =
    benchmark?.source === "groq" &&
    benchmark.memory_backend === "hindsight" &&
    benchmark.status === "completed";
  return (
    <div className="lab-layout">
      <div className="panel lab-hero">
        <div>
          <span className="eyebrow violet-text">MEASURE. DON’T CLAIM.</span>
          <h2>
            Does remembering
            <br />
            make a difference?
          </h2>
          <p>
            Same model. Same scenario. Same budget.
            <br />
            The only difference is access to verified experience.
          </p>
        </div>
        <div className="comparison-symbol">
          <span>OFF</span>
          <ArrowRight size={28} />
          <b>ON</b>
        </div>
      </div>
      <div className="panel metric-panel">
        <div className="panel-heading">
          <FlaskConical className="violet-text" size={21} />
          <div>
            <h3>Memory OFF vs Memory ON</h3>
            <p>
              {real
                ? "Real model · mean [min, max] across recorded repetitions"
                : "Unmeasured model performance. No synthetic improvement claims."}
            </p>
          </div>
          <span className={`badge ${real ? "emerald" : "amber"}`}>
            {real ? "MEASURED" : "AWAITING EVIDENCE"}
          </span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Evaluation metric</th>
                <th>
                  <span className="dot muted-bg" />
                  Memory OFF
                </th>
                <th>
                  <span className="dot violet-bg" />
                  Memory ON
                </th>
              </tr>
            </thead>
            <tbody>
              {metrics.map(([key, label]) => (
                <tr key={key}>
                  <td>{label}</td>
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
            : "TBD · a real Groq + Hindsight experiment is required"}
        </p>
      </div>
      <div className="panel experiment-panel">
        <div>
          <h3>Reproduce the experiment.</h3>
          <p>
            E-commerce seeds the lesson. Ticket booking tests transfer. Every
            raw run is saved, including failures.
          </p>
        </div>
        <div className="experiment-actions">
          <button
            className="primary"
            disabled={
              !health?.real_model_configured ||
              !health.memory_configured ||
              busy ||
              pending
            }
            onClick={() => void start("groq")}
          >
            Run real benchmark
            <ArrowRight size={16} />
          </button>
          <button
            className="secondary"
            disabled={!health || busy || pending}
            onClick={() => void start("scripted")}
          >
            Test scripted harness
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
          className="load-benchmark"
        >
          <input
            aria-label="Benchmark ID"
            placeholder="Load a recorded benchmark ID"
            value={id}
            onChange={(event) => setId(event.target.value)}
          />
          <button className="secondary" disabled={!id || busy || pending}>
            Load evidence
          </button>
        </form>
        {benchmark && (
          <p className="notice">
            {benchmark.source === "scripted" &&
              "SCRIPTED · not model output or memory-improvement evidence. "}
            {benchmark.status}
            {benchmark.notice ? ` · ${benchmark.notice}` : ""}
            {benchmark.error ? ` · ${benchmark.error}` : ""}
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
