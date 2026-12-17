import {
  BookOpen,
  BrainCircuit,
  FileClock,
  RefreshCw,
  Server,
} from "lucide-react";
import { quotaDetail, quotaLine, lowQuota } from "../../lib/quota";
import {
  configuredProviders,
  providerName,
  quotaOf,
} from "../../lib/providers";
import type { Connection, Health, Quota, RealProvider } from "../../types";

type State = "ok" | "bad" | "wait";

const STATIC_HINT =
  "This page has no backend. It replays committed records. Live runs, a real model and live memory need the backend.";

function Ring({ quota }: { quota: Quota }) {
  const radius = 11;
  const length = 2 * Math.PI * radius;
  const share = Math.max(0, Math.min(1, quota.remaining / (quota.limit || 1)));
  return (
    <svg viewBox="0 0 28 28" className="ring" aria-hidden="true">
      <circle className="ring-track" cx="14" cy="14" r={radius} />
      <circle
        className="ring-value"
        data-low={lowQuota(quota)}
        cx="14"
        cy="14"
        r={radius}
        strokeDasharray={`${length * share} ${length}`}
        transform="rotate(-90 14 14)"
      />
    </svg>
  );
}

// What this server can do right now, as icons and one numeral. The detail is in the tooltip.
// `provider` is the real model the Studio would run: its quota is the one shown.
export function Glance({
  connection,
  health,
  provider,
  onRetry,
}: {
  connection: Connection;
  health: Health | null;
  provider: RealProvider | null;
  onRetry: () => void;
}) {
  // A static page has no backend to report on: one honest chip, not three greyed-out ones.
  if (connection === "static")
    return (
      <ul className="glance" aria-label="System">
        <li data-state="off" data-static="true" title={STATIC_HINT}>
          <FileClock size={16} aria-hidden="true" />
          <span>Static page</span>
          <span className="sr-only">{STATIC_HINT}</span>
        </li>
      </ul>
    );
  const online = connection === "ready" && health !== null;
  const backend: State =
    connection === "ready" ? "ok" : connection === "offline" ? "bad" : "wait";
  const memory: State = !online
    ? "wait"
    : health.memory_configured
      ? "ok"
      : "bad";
  const providers = configuredProviders(health);
  const model: State = !online ? "wait" : providers.length > 0 ? "ok" : "bad";
  const quota = online && provider ? quotaOf(health, provider) : null;
  const backendHint =
    connection === "ready"
      ? "The backend is answering."
      : connection === "offline"
        ? "Can’t reach the backend. Live runs need it (make dev); the recorded demo does not."
        : "Checking the backend.";
  const unknown = "Unknown while the backend is not reached.";
  const memoryHint =
    memory === "ok"
      ? "Hindsight memory is available."
      : memory === "bad"
        ? "No Hindsight key on this server."
        : unknown;
  const modelHint =
    model === "ok"
      ? `${providers.map(providerName).join(" and ")} ${providers.length > 1 ? "are" : "is"} available as a real model.`
      : model === "bad"
        ? "No real-model key (GEMINI_API_KEY or GROQ_API_KEY) on this server, so only the scripted agents can run."
        : unknown;

  return (
    <ul className="glance" aria-label="System">
      <li data-state={backend} title={backendHint}>
        <Server size={16} aria-hidden="true" />
        <span>Backend</span>
        <i className="state-dot" aria-hidden="true" />
        <span className="sr-only">{backendHint}</span>
        {connection === "offline" && (
          <button
            type="button"
            className="glance-retry"
            onClick={onRetry}
            aria-label="Retry connection"
            title="Retry connection"
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        )}
      </li>
      <li data-state={memory} title={memoryHint}>
        <BookOpen size={16} aria-hidden="true" />
        <span>Memory</span>
        <i className="state-dot" aria-hidden="true" />
        <span className="sr-only">{memoryHint}</span>
      </li>
      <li data-state={model} title={modelHint}>
        <BrainCircuit size={16} aria-hidden="true" />
        <span>Model</span>
        <i className="state-dot" aria-hidden="true" />
        <span className="sr-only">{modelHint}</span>
      </li>
      {quota && (
        <li
          data-state={lowQuota(quota) ? "low" : "ok"}
          className="glance-quota"
          title={`${quotaLine(quota)}. ${quotaDetail(quota)}`}
        >
          <Ring quota={quota} />
          <b>{Math.round(quota.remaining)}</b>
          <span className="sr-only">
            {quotaLine(quota)} (estimate). {quotaDetail(quota)}
          </span>
        </li>
      )}
    </ul>
  );
}
