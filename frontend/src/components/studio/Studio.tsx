import {
  Bot,
  BookOpen,
  BrainCircuit,
  Clapperboard,
  Loader,
  Play,
  Radio,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { useId, useState } from "react";
import {
  configuredProviders,
  modelLabel,
  modelsOf,
  providerName,
  quotaOf,
} from "../../lib/providers";
import { lowQuota, lowQuotaCopy } from "../../lib/quota";
import {
  DEFAULT_CONSTRAINTS,
  DEFAULT_OBJECTIVES,
  SCENARIOS,
  decisionFor,
} from "../../lib/scenarios";
import type {
  Connection,
  Decision,
  Domain,
  Health,
  Provider,
  RealProvider,
} from "../../types";
import { FlowRail } from "./FlowRail";
import { Glance } from "./Glance";
import { Worlds } from "./Worlds";

interface Props {
  health: Health | null;
  connection: Connection;
  busy: boolean;
  onLaunch: (decision: Decision) => void;
  onRecorded: () => void;
  // Offered only when a run of the real model has been recorded and committed.
  onRealRecording?: () => void;
  // The guided story, played by the scripted agents or by the real provider chosen here.
  onLiveStory: (provider: Provider) => void;
  onRetryConnection: () => void;
}

// The one reason every live-only control gives on the static page.
const LIVE_ONLY = "Live runs need the backend.";

// The launchpad: pick a world, write the decision, launch. Everything else is a tooltip or a
// drawer, so the first screen is an invitation rather than a manual.
export function Studio({
  health,
  connection,
  busy,
  onLaunch,
  onRecorded,
  onRealRecording,
  onLiveStory,
  onRetryConnection,
}: Props) {
  const ids = useId();
  const [domain, setDomain] = useState<Domain>("ecommerce");
  const [decision, setDecision] = useState(SCENARIOS.ecommerce);
  const [objectives, setObjectives] = useState(DEFAULT_OBJECTIVES.ecommerce);
  const [constraints, setConstraints] = useState(DEFAULT_CONSTRAINTS);
  const [mode, setMode] = useState<"scripted" | "real">("scripted");
  const [choice, setChoice] = useState<RealProvider | null>(null);
  const [memory, setMemory] = useState(false);
  const [options, setOptions] = useState(false);
  const online = connection === "ready" && health !== null;
  const staticPage = connection === "static";
  // "Real model" means the provider chosen here, else the first the server has a key for (Gemini).
  const available = configuredProviders(health);
  const real: RealProvider | null =
    choice && available.includes(choice) ? choice : (available[0] ?? null);
  const provider: Provider = mode === "real" && real ? real : "scripted";
  const realModels = real ? modelsOf(health, real) : [];
  const realQuota = real ? quotaOf(health, real) : null;
  const modelMissing = mode === "real" && real === null;
  const modelUnavailable = staticPage || (online && available.length === 0);
  const memoryReady = online && health.memory_configured;
  const storyReady = online && health.memory_configured;
  const reason = !online
    ? connection === "checking"
      ? "Checking the backend…"
      : staticPage
        ? `This page replays committed records. ${LIVE_ONLY}`
        : "The backend is offline, so live runs are unavailable."
    : modelMissing
      ? "The real model is unavailable on this server."
      : "";
  const reasonShort = !online
    ? connection === "checking"
      ? "Checking"
      : staticPage
        ? "Static demo"
        : "Offline"
    : modelMissing
      ? "No model key"
      : "";
  const low = mode === "real" && real !== null && lowQuota(realQuota);

  function chooseDomain(value: Domain) {
    const untouchedDecision = Object.values(SCENARIOS).includes(decision);
    const untouchedObjectives =
      Object.values(DEFAULT_OBJECTIVES).includes(objectives);
    setDomain(value);
    if (untouchedDecision) setDecision(SCENARIOS[value]);
    if (untouchedObjectives) setObjectives(DEFAULT_OBJECTIVES[value]);
  }

  return (
    <div className="launchpad" data-testid="studio">
      <div className="launch-top">
        <p className="lead">Pick a world, then try to break the plan.</p>
        <Glance
          connection={connection}
          health={health}
          provider={real}
          onRetry={onRetryConnection}
        />
      </div>

      <Worlds value={domain} onChange={chooseDomain} />

      <form
        className="deck glass"
        aria-label="Simulation setup"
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
              ...(provider !== "scripted" ? { swarm: false } : {}),
            }),
          );
        }}
      >
        <div className="deck-main">
          <label className="deck-label" htmlFor={`${ids}-decision`}>
            Decision
          </label>
          <textarea
            id={`${ids}-decision`}
            className="decision-input"
            value={decision}
            minLength={8}
            maxLength={4000}
            required
            rows={2}
            onChange={(event) => setDecision(event.target.value)}
          />
          <div className="deck-controls">
            <div
              className="segmented"
              role="radiogroup"
              aria-label="Reasoning provider"
            >
              <label
                data-checked={mode === "scripted"}
                title="Scripted agents with the real Verifier. Labelled scripted everywhere; never model output."
              >
                <input
                  type="radio"
                  name={`${ids}-provider`}
                  checked={mode === "scripted"}
                  onChange={() => setMode("scripted")}
                />
                <Bot size={16} aria-hidden="true" />
                Scripted
              </label>
              <label
                data-checked={mode === "real"}
                data-disabled={modelUnavailable}
                title={
                  staticPage
                    ? LIVE_ONLY
                    : modelUnavailable
                      ? "No real-model key on this server (GEMINI_API_KEY or GROQ_API_KEY), so nothing can be generated by a model."
                      : `${real ? modelLabel(real, realModels.slice(0, 1)) : "A real model"} on the deterministic Verifier. Real-model runs skip the Swarm narration to save ${real === "groq" ? "free-tier " : ""}requests.`
                }
              >
                <input
                  type="radio"
                  name={`${ids}-provider`}
                  checked={mode === "real"}
                  disabled={modelUnavailable}
                  onChange={() => setMode("real")}
                />
                <BrainCircuit size={16} aria-hidden="true" />
                Real model
                {online && real && (
                  <small className="mono">
                    {modelLabel(real, realModels.slice(0, 1))}
                  </small>
                )}
              </label>
            </div>
            {online && available.length > 1 && (
              <div
                className="segmented mini"
                role="radiogroup"
                aria-label="Real model provider"
                title="Which real model runs. Gemini is the default."
              >
                {available.map((name) => (
                  <label
                    key={name}
                    data-checked={mode === "real" && real === name}
                    title={modelLabel(name, modelsOf(health, name).slice(0, 1))}
                  >
                    <input
                      type="radio"
                      name={`${ids}-real`}
                      checked={mode === "real" && real === name}
                      onChange={() => {
                        setChoice(name);
                        setMode("real");
                      }}
                    />
                    {providerName(name)}
                  </label>
                ))}
              </div>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={memory && memoryReady}
              disabled={!memoryReady}
              className="toggle-chip"
              data-on={memory && memoryReady}
              onClick={() => setMemory(!memory)}
              title={
                memoryReady
                  ? "Recall and store verified lessons in Hindsight."
                  : online
                    ? "No Hindsight key on this server."
                    : staticPage
                      ? LIVE_ONLY
                      : "Unavailable while the backend is not reached."
              }
            >
              <BookOpen size={16} aria-hidden="true" />
              Memory
            </button>
            <button
              type="button"
              className="toggle-chip"
              aria-expanded={options}
              aria-controls={`${ids}-options`}
              data-on={options}
              onClick={() => setOptions(!options)}
              title="Objectives and guardrails"
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              Options
            </button>
            {low && realQuota && (
              <span className="chip rose" title={lowQuotaCopy(realQuota).title}>
                <TriangleAlert size={14} aria-hidden="true" />
                {Math.round(realQuota.remaining)} left
                <span className="sr-only">
                  . {lowQuotaCopy(realQuota).speech}
                </span>
              </span>
            )}
          </div>
          <div id={`${ids}-options`} className="options" hidden={!options}>
            <div>
              <label htmlFor={`${ids}-objectives`}>Success</label>
              <textarea
                id={`${ids}-objectives`}
                value={objectives}
                maxLength={2000}
                rows={2}
                onChange={(event) => setObjectives(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${ids}-constraints`}>Guardrails</label>
              <textarea
                id={`${ids}-constraints`}
                value={constraints}
                maxLength={2000}
                rows={2}
                onChange={(event) => setConstraints(event.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="deck-launch">
          <button
            className="launch"
            type="submit"
            disabled={busy || Boolean(reason)}
            aria-describedby={`${ids}-why`}
          >
            {busy ? (
              <Loader size={28} className="spin" aria-hidden="true" />
            ) : (
              <Play size={28} aria-hidden="true" />
            )}
            <span>{busy ? "Running" : "Launch"}</span>
          </button>
          <span
            id={`${ids}-why`}
            className="launch-why"
            data-tone={
              connection === "static" || connection === "checking"
                ? "info"
                : "error"
            }
            title={reason}
          >
            <span aria-hidden="true">{reasonShort}</span>
            <span className="sr-only">{reason}</span>
          </span>
        </div>
      </form>

      <div className="launch-foot">
        <div className="shortcuts">
          <button className="pill" onClick={onRecorded}>
            <Clapperboard size={16} aria-hidden="true" />
            Recorded demo
          </button>
          {onRealRecording && (
            <button
              className="pill"
              onClick={onRealRecording}
              title="A recorded run of the real model with real Hindsight memory. One run, not a benchmark."
            >
              <BrainCircuit size={16} aria-hidden="true" />
              Real run
            </button>
          )}
          <button
            className="pill"
            onClick={() => onLiveStory(provider)}
            disabled={!storyReady || busy}
            title={
              storyReady
                ? `Run both stories on this backend with real Hindsight memory.${
                    provider !== "scripted" && real
                      ? ` The agents are ${modelLabel(real, realModels.slice(0, 1))}.`
                      : ""
                  }`
                : staticPage
                  ? LIVE_ONLY
                  : "Needs the backend and a Hindsight key."
            }
          >
            <Radio size={16} aria-hidden="true" />
            Live story
          </button>
        </div>
        <FlowRail />
      </div>
    </div>
  );
}
