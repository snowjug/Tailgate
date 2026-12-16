import {
  ArrowRight,
  BookOpen,
  CloudOff,
  RefreshCw,
  Search,
  ServerOff,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "../api";
import { describeError, type FriendlyError } from "../lib/errors";
import { domainLabel, failureClassLabel } from "../lib/labels";
import { groupLessons, lessonReuse, uniqueLessons } from "../lib/lessons";
import type { RunView } from "../lib/runView";
import type { Experience } from "../types";
import { StateCard } from "./StateCard";

type Recall =
  | { status: "loading" }
  | { status: "ready"; experiences: Experience[]; bankExists: boolean }
  | { status: "unavailable"; reason: string }
  | { status: "failed"; error: FriendlyError };

interface Props {
  replay: boolean;
  online: boolean;
  view: RunView | null;
  views: (RunView | null)[];
  onRecorded: () => void;
  onStudio: () => void;
}

const DEFAULT_QUERY = "Verified failures and cross-domain lessons";

function Skeletons() {
  return (
    <div className="memory-grid" aria-hidden="true">
      {[0, 1].map((key) => (
        <div className="panel memory-skeleton" key={key}>
          <div className="skeleton" style={{ height: 22, width: "40%" }} />
          <div className="skeleton" style={{ height: 18, marginTop: 18 }} />
          <div
            className="skeleton"
            style={{ height: 18, marginTop: 8, width: "80%" }}
          />
          <div
            className="skeleton"
            style={{ height: 14, marginTop: 24, width: "55%" }}
          />
        </div>
      ))}
    </div>
  );
}

export function Vault({
  replay,
  online,
  view,
  views,
  onRecorded,
  onStudio,
}: Props) {
  const ids = useId();
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [recall, setRecall] = useState<Recall>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const latest = useRef(0);
  const load = useCallback((text: string) => {
    const mine = ++latest.current;
    setRecall({ status: "loading" });
    api
      .memory(text)
      .then((response) => {
        if (mine !== latest.current) return;
        setRecall(
          response.available
            ? {
                status: "ready",
                experiences: response.experiences,
                bankExists: response.bank_exists !== false,
              }
            : {
                status: "unavailable",
                reason: response.reason ?? "Memory is not configured.",
              },
        );
      })
      .catch((error: unknown) => {
        if (mine === latest.current)
          setRecall({
            status: "failed",
            error: describeError(error, "memory"),
          });
      });
  }, []);

  useEffect(() => {
    if (replay || !online) return;
    load(DEFAULT_QUERY);
    return () => {
      latest.current += 1;
    };
  }, [replay, online, load, view?.id, view?.phase, attempt]);

  const recorded = useMemo(
    () =>
      uniqueLessons(views.flatMap((entry) => entry?.recalled?.lessons ?? [])),
    [views],
  );
  const experiences = replay
    ? recorded
    : recall.status === "ready"
      ? recall.experiences
      : [];
  const groups = groupLessons(experiences);
  const reuse = views.flatMap((entry) =>
    entry
      ? lessonReuse(entry).map((item) => ({
          ...item,
          target: entry.request.domain,
        }))
      : [],
  );

  let body;
  if (replay) {
    body = groups.length ? null : (
      <StateCard
        icon={BookOpen}
        title="No lesson has been recalled yet in this recording"
        hint="The ticket-booking chapter recalls the lessons that the e-commerce chapter stored."
        actions={
          <button className="secondary" onClick={onRecorded}>
            Replay the story
          </button>
        }
      >
        Lessons appear here the moment Hindsight returns them.
      </StateCard>
    );
  } else if (!online) {
    body = (
      <StateCard
        icon={CloudOff}
        title="The backend is offline"
        hint="Live memory is read from Hindsight through the backend, so nothing can be shown or invented right now."
        actions={
          <button className="primary" onClick={onRecorded}>
            See recorded lessons in the demo
          </button>
        }
      >
        Start the API with make dev, or open the recorded demo, which carries a
        lesson from e-commerce to ticket booking offline.
      </StateCard>
    );
  } else if (recall.status === "loading") {
    body = <Skeletons />;
  } else if (recall.status === "unavailable") {
    body = (
      <StateCard
        icon={ServerOff}
        title="Memory is not configured"
        hint="Set HINDSIGHT_API_KEY and restart the backend to enable it. Until then Tailgate stores and recalls nothing."
        actions={
          <button className="secondary" onClick={onRecorded}>
            See recorded lessons in the demo
          </button>
        }
      >
        {recall.reason}
      </StateCard>
    );
  } else if (recall.status === "failed") {
    body = (
      <StateCard
        icon={ServerOff}
        tone="error"
        title={recall.error.title}
        hint={recall.error.hint}
        actions={
          <>
            <button className="primary" onClick={() => setAttempt(attempt + 1)}>
              <RefreshCw size={16} aria-hidden="true" />
              Try again
            </button>
            <button className="secondary" onClick={onRecorded}>
              See recorded lessons in the demo
            </button>
          </>
        }
      >
        {recall.error.message}
      </StateCard>
    );
  } else if (!groups.length) {
    body = (
      <StateCard
        icon={BookOpen}
        center
        title="Nothing recalled. Nothing invented."
        hint="Only failures the Verifier executed, with a re-verified fix, are ever stored."
        actions={
          <>
            <button className="primary" onClick={onStudio}>
              Run a simulation with Memory ON
            </button>
            <button className="secondary" onClick={onRecorded}>
              Watch the recorded demo
            </button>
          </>
        }
      >
        {recall.status === "ready" && !recall.bankExists
          ? "The Hindsight bank does not exist yet. The first Memory ON run creates it."
          : "The Hindsight bank holds no verified lessons yet."}
      </StateCard>
    );
  }

  return (
    <div className="vault">
      <section className="panel vault-intro" aria-labelledby={`${ids}-intro`}>
        <span className="state-icon" aria-hidden="true">
          <BookOpen size={22} />
        </span>
        <div>
          <span className="eyebrow violet-text">
            Experience, not just storage
          </span>
          <h2 id={`${ids}-intro`}>The lesson outlives the scenario.</h2>
          <p>
            Only executed failures and re-verified countermeasures enter memory.
            A lesson is reused where the same failure class appears, not as a
            canned answer.
          </p>
        </div>
      </section>
      <form
        className="search-bar"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (!replay && online) load(query);
        }}
      >
        <div>
          <label htmlFor={`${ids}-q`} className="sr-only">
            Search verified memories
          </label>
          <input
            id={`${ids}-q`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={replay || !online}
          />
        </div>
        <button
          className="secondary"
          disabled={replay || !online || recall.status === "loading"}
        >
          <Search size={16} aria-hidden="true" />
          {recall.status === "loading" && !replay && online
            ? "Recalling…"
            : "Recall lessons"}
        </button>
      </form>
      <p className="field-help" role="status">
        {replay
          ? "Recorded lessons · scripted memory fixture, not a live Hindsight query."
          : online && recall.status === "ready"
            ? "Verified-only recall · persistent Hindsight bank."
            : ""}
      </p>
      {body}
      {groups.length > 0 && (
        <div className="memory-grid">
          {groups.map((group) => {
            const reused = reuse.find(
              (entry) =>
                entry.lesson.failure_class === group.failureClass &&
                entry.matches.length > 0,
            );
            const matches = reused?.matches ?? [];
            return (
              <article
                className="panel memory-card"
                key={group.failureClass || group.lesson}
              >
                <div className="memory-card-head">
                  <span className="badge violet">Verified experience</span>
                  {group.domains.length > 1 && (
                    <span className="chip violet">
                      Proven in {group.domains.length} domains
                    </span>
                  )}
                </div>
                <h3>{group.lesson}</h3>
                <p className="muted-text">
                  {failureClassLabel(group.failureClass)}
                </p>
                <ul className="origins">
                  {group.domains.map((entry) => (
                    <li key={entry.domain}>
                      <span className="chip">{domainLabel(entry.domain)}</span>
                      {entry.testIds.map((id) => (
                        <code key={id}>{id}</code>
                      ))}
                    </li>
                  ))}
                </ul>
                {reused && (
                  <div className="transfer-link">
                    <span className="chip violet">
                      {domainLabel(reused.lesson.domain)}
                    </span>
                    <ArrowRight size={16} aria-hidden="true" />
                    <span className="chip violet">
                      {domainLabel(reused.target)}
                    </span>
                    <p>
                      Verified again here:{" "}
                      {matches
                        .map(
                          (match) =>
                            `${match.testId} ${match.failed ? "failed" : "passed"}${match.fixed ? " then was fixed" : ""} in round ${match.round}`,
                        )
                        .join("; ")}
                      .
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
