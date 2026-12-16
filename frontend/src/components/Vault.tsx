import { ArrowRight, BookOpen, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
import type { Experience, RunRecord } from "../types";

export function Vault({
  run,
  replay,
}: {
  run: RunRecord | null;
  replay: boolean;
}) {
  const [query, setQuery] = useState(
    "Verified failures and cross-domain lessons",
  );
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (replay) {
      setExperiences(run?.lessons ?? []);
      setMessage(
        "Recorded recalled lessons · scripted memory fixture, not a live Hindsight query.",
      );
      return;
    }
    let active = true;
    setLoading(true);
    api
      .memory("Verified failures and cross-domain lessons")
      .then((response) => {
        if (active) {
          setExperiences(response.experiences);
          setMessage(
            response.available
              ? "Verified-only recall · persistent Hindsight bank"
              : (response.reason ?? "Memory unavailable"),
          );
        }
      })
      .catch((error: Error) => {
        if (active) setMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [replay, run?.id, run?.lessons]);

  async function search() {
    if (replay) return;
    setLoading(true);
    setMessage("");
    try {
      const result = await api.memory(query);
      setExperiences(result.experiences);
      setMessage(
        result.available
          ? "Verified-only recall · persistent Hindsight bank"
          : (result.reason ?? ""),
      );
    } catch (error) {
      setExperiences([]);
      setMessage(error instanceof Error ? error.message : "Memory unavailable");
    } finally {
      setLoading(false);
    }
  }

  const unique = [
    ...new Map(experiences.map((item) => [item.id, item])).values(),
  ];
  return (
    <div className="vault-layout">
      <div className="panel vault-intro">
        <div className="icon-tile violet">
          <BookOpen size={22} />
        </div>
        <div>
          <span className="eyebrow violet-text">
            EXPERIENCE, NOT JUST STORAGE
          </span>
          <h2>The lesson outlives the scenario.</h2>
          <p>
            Only executed failures and re-verified countermeasures enter memory.
            Cross-domain connections share a failure class, not a canned answer.
          </p>
        </div>
      </div>
      <form
        className="search-bar"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <Search size={18} />
        <input
          aria-label="Search verified memories"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          disabled={replay}
        />
        <button className="secondary" disabled={loading || replay}>
          {loading ? "Recalling…" : "Recall lessons"}
        </button>
      </form>
      <p className="notice">{message}</p>
      <div className="memory-grid">
        {unique.map((experience) => (
          <article className="panel memory-card" key={experience.id}>
            <div className="memory-card-head">
              <span className="badge violet">VERIFIED EXPERIENCE</span>
              <span>{experience.domain}</span>
            </div>
            <h3>{experience.lesson}</h3>
            <p>{experience.text}</p>
            {[
              "async-payment-after-reservation-expiry",
              "duplicate-event",
            ].includes(experience.failure_class) && (
              <div
                className="transfer-link"
                title="Shared catalog failure class; applicability remains a hypothesis until executed."
              >
                <span>{experience.domain}</span>
                <ArrowRight size={17} />
                <span>
                  {experience.domain === "ecommerce"
                    ? "ticketing"
                    : "ecommerce"}
                </span>
              </div>
            )}
            <div className="memory-meta">
              <span>{experience.failure_class}</span>
              <code>{experience.test_id || experience.id}</code>
            </div>
          </article>
        ))}
      </div>
      {!unique.length && (
        <div className="panel empty">
          <BookOpen size={35} />
          <h3>
            {loading
              ? "Looking for verified lessons…"
              : "Nothing recalled. Nothing invented."}
          </h3>
          <p>
            Run a simulation with memory enabled, or replay the ticket-booking
            scenario to inspect a recorded transfer.
          </p>
        </div>
      )}
    </div>
  );
}
