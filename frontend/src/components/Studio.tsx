import {
  ArrowRight,
  ChevronDown,
  CloudOff,
  Play,
  Radio,
  RefreshCw,
  ShoppingBag,
  Ticket,
  TriangleAlert,
} from "lucide-react";
import { useId, useState } from "react";
import { storyProgress } from "../lib/narrative";
import { lowQuota } from "../lib/quota";
import {
  DEFAULT_CONSTRAINTS,
  DEFAULT_OBJECTIVES,
  SCENARIOS,
  decisionFor,
} from "../lib/scenarios";
import type { Decision, Domain, Health, Provider } from "../types";
import { QuotaNote } from "./QuotaNote";
import { StoryRibbon } from "./StoryRibbon";

export type Connection = "checking" | "ready" | "offline";

interface Props {
  health: Health | null;
  connection: Connection;
  busy: boolean;
  onLaunch: (decision: Decision) => void;
  onRecorded: () => void;
  onLiveStory: () => void;
  onRetryConnection: () => void;
}

const WORLDS: {
  id: Domain;
  label: string;
  operation: string;
  icon: typeof Ticket;
}[] = [
  {
    id: "ecommerce",
    label: "E-commerce",
    operation: "Operation Flash Sale",
    icon: ShoppingBag,
  },
  {
    id: "ticketing",
    label: "Ticket booking",
    operation: "The reservation dilemma",
    icon: Ticket,
  },
];

export function Studio({
  health,
  connection,
  busy,
  onLaunch,
  onRecorded,
  onLiveStory,
  onRetryConnection,
}: Props) {
  const ids = useId();
  const [domain, setDomain] = useState<Domain>("ecommerce");
  const [decision, setDecision] = useState(SCENARIOS.ecommerce);
  const [objectives, setObjectives] = useState(DEFAULT_OBJECTIVES);
  const [constraints, setConstraints] = useState(DEFAULT_CONSTRAINTS);
  const [provider, setProvider] = useState<Provider>("scripted");
  const [memory, setMemory] = useState(false);
  const online = connection === "ready" && health !== null;
  const modelMissing = provider === "groq" && !health?.real_model_configured;
  const memoryReady = online && health.memory_configured;
  const reason = !online
    ? connection === "checking"
      ? "Checking the backend…"
      : "The backend is offline, so live runs are unavailable."
    : modelMissing
      ? "The real model is unavailable on this server."
      : "";

  function chooseDomain(value: Domain) {
    const untouched = Object.values(SCENARIOS).includes(decision);
    setDomain(value);
    if (untouched) setDecision(SCENARIOS[value]);
  }

  return (
    <div className="studio">
      <section className="hero" aria-labelledby={`${ids}-hero`}>
        <span className="eyebrow cyan-text">
          <i className="dot cyan" aria-hidden="true" />
          Adaptive adversarial decision simulation
        </span>
        <h2 id={`${ids}-hero`} className="hero-title">
          Great decisions deserve a challenge.
        </h2>
        <p className="hero-lead">
          Nemesis attacks your plan. A deterministic Verifier executes every
          attack and shows the evidence. Hindsight keeps only the proven lesson
          and reuses it in a new domain.
        </p>
        <div className="hero-actions">
          <button className="primary big" onClick={onRecorded}>
            <Play size={18} aria-hidden="true" />
            Recorded demo
            <small>instant · offline</small>
          </button>
          <button
            className="secondary big"
            onClick={onLiveStory}
            disabled={!online || !health.memory_configured || busy}
            aria-describedby={`${ids}-live`}
          >
            <Radio size={18} aria-hidden="true" />
            Run the story live
            <small>backend + Hindsight</small>
          </button>
        </div>
        <p className="field-help" id={`${ids}-live`}>
          The recorded demo replays real executed verifier evidence: two
          scripted runs, e-commerce then ticket booking.{" "}
          {online && health.memory_configured
            ? "The live story runs them on this backend with real Hindsight memory (about a minute)."
            : "The live story needs the backend and a Hindsight key."}
        </p>
        <StoryRibbon steps={storyProgress([], null)} variant="full" />
      </section>

      <form
        className="panel decision-form"
        aria-labelledby={`${ids}-form`}
        onSubmit={(event) => {
          event.preventDefault();
          if (reason) return;
          onLaunch(
            decisionFor(domain, {
              decision,
              objectives,
              constraints,
              provider,
              memory: memory && memoryReady,
              // Narrating stakeholder consequences costs a model request per failure.
              ...(provider === "groq" ? { swarm: false } : {}),
            }),
          );
        }}
      >
        <h2 id={`${ids}-form`}>Or test your own decision</h2>
        {connection === "offline" && (
          <div className="alert" role="alert">
            <CloudOff size={18} aria-hidden="true" />
            <div>
              <strong>Can’t reach the backend</strong>
              <p>
                Live runs need the API on port 8000 (start it with make dev).
                The recorded demo works fully offline.
              </p>
              <div className="alert-actions">
                <button
                  type="button"
                  className="secondary compact"
                  onClick={onRetryConnection}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Retry connection
                </button>
              </div>
            </div>
          </div>
        )}
        <div role="group" aria-labelledby={`${ids}-world`}>
          <span className="field-label" id={`${ids}-world`}>
            Choose your world
          </span>
          <div className="worlds">
            {WORLDS.map(({ id, label, operation, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={domain === id}
                className={domain === id ? "world selected" : "world"}
                onClick={() => chooseDomain(id)}
              >
                <Icon size={20} aria-hidden="true" />
                <span>
                  {label}
                  <small>{operation}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor={`${ids}-decision`}>The decision</label>
          <textarea
            id={`${ids}-decision`}
            value={decision}
            minLength={8}
            maxLength={4000}
            required
            rows={4}
            onChange={(event) => setDecision(event.target.value)}
          />
        </div>
        <details className="advanced">
          <summary>
            Objectives and guardrails
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="advanced-body">
            <div>
              <label htmlFor={`${ids}-objectives`}>
                What success looks like
              </label>
              <textarea
                id={`${ids}-objectives`}
                value={objectives}
                maxLength={2000}
                rows={3}
                onChange={(event) => setObjectives(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-constraints`}>
                Guardrails and constraints
              </label>
              <textarea
                id={`${ids}-constraints`}
                value={constraints}
                maxLength={2000}
                rows={3}
                onChange={(event) => setConstraints(event.target.value)}
              />
            </div>
          </div>
        </details>
        <div className="settings">
          <div>
            <label htmlFor={`${ids}-provider`}>Reasoning provider</label>
            <select
              id={`${ids}-provider`}
              value={provider}
              onChange={(event) => setProvider(event.target.value as Provider)}
            >
              <option value="scripted">Scripted (labelled)</option>
              <option value="groq">
                {online && !health.real_model_configured
                  ? "Groq (unavailable)"
                  : `Groq · ${health?.models?.[0] ?? "real model"}`}
              </option>
            </select>
            <QuotaNote quota={health?.quota} />
          </div>
          <label className="toggle" htmlFor={`${ids}-memory`}>
            <input
              id={`${ids}-memory`}
              type="checkbox"
              checked={memory && memoryReady}
              disabled={!memoryReady}
              onChange={(event) => setMemory(event.target.checked)}
            />
            <span>
              <b>Hindsight memory</b>
              <small>
                {memoryReady
                  ? "Recall and store verified lessons"
                  : online
                    ? "Unavailable: no Hindsight key on this server"
                    : "Unavailable while the backend is offline"}
              </small>
            </span>
          </label>
        </div>
        {provider === "groq" && !modelMissing && online && (
          <p className="field-help">
            Real-model runs skip the Swarm narration to save free-tier requests.
          </p>
        )}
        {provider === "groq" && !modelMissing && lowQuota(health?.quota) && (
          <div className="alert" role="status">
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <strong>Only a few model requests are left today</strong>
              <p>
                About {Math.round(health?.quota?.remaining ?? 0)} requests
                remain, and the owner keeps a reserve for the demo. A real-model
                run may stop with a quota message. The scripted agents need no
                quota.
              </p>
              <div className="alert-actions">
                <button
                  type="button"
                  className="secondary compact"
                  onClick={() => setProvider("scripted")}
                >
                  Use the scripted agents
                </button>
              </div>
            </div>
          </div>
        )}
        {modelMissing && (
          <div className="alert" role="status">
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <strong>The real model is unavailable</strong>
              <p>
                This server has no GROQ_API_KEY, so nothing is generated by a
                model. Switch to the scripted agents, which are always labelled
                as scripted, or set the key and restart the backend.
              </p>
              <div className="alert-actions">
                <button
                  type="button"
                  className="secondary compact"
                  onClick={() => setProvider("scripted")}
                >
                  Use the scripted agents
                </button>
              </div>
            </div>
          </div>
        )}
        <div className="form-foot">
          <span id={`${ids}-why`} className="field-help">
            {reason || "Hypotheses in. Executable evidence out."}
          </span>
          <button
            className="primary"
            type="submit"
            disabled={busy || Boolean(reason)}
            aria-describedby={`${ids}-why`}
          >
            {busy ? "Simulation running…" : "Enter the arena"}
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
}
