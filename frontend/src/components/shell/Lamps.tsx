import { FileClock, Loader, RefreshCw } from "lucide-react";
import {
  configuredProviders,
  modelLabel,
  modelsOf,
  quotaOf,
} from "../../lib/providers";
import { lowQuota, quotaLine } from "../../lib/quota";
import type { Connection, Health } from "../../types";

type Tone = "emerald" | "rose" | "violet" | "cyan" | "slate";

interface Lamp {
  key: string;
  name: string;
  tone: Tone;
  lit: boolean;
  text: string;
}

function lampsOf(connection: Connection, health: Health | null): Lamp[] {
  const online = connection === "ready" && health !== null;
  const real = configuredProviders(health)[0] ?? null;
  const quota = real ? quotaOf(health, real) : null;
  return [
    {
      key: "backend",
      name: "Backend",
      tone: connection === "offline" ? "rose" : "emerald",
      lit: connection === "ready",
      text:
        connection === "ready"
          ? "connected"
          : connection === "offline"
            ? "offline"
            : connection === "static"
              ? "none: this page replays records"
              : "checking",
    },
    {
      key: "memory",
      name: "Memory",
      tone: "violet",
      lit: online && Boolean(health?.memory_configured),
      text: online
        ? health?.memory_configured
          ? "Hindsight is ready"
          : "no Hindsight key"
        : "unavailable",
    },
    {
      key: "model",
      name: "Model",
      tone: "cyan",
      lit: online && real !== null,
      text:
        online && real
          ? modelLabel(real, modelsOf(health, real))
          : online
            ? "no model key: scripted agents only"
            : "unavailable",
    },
    {
      key: "quota",
      name: "Quota",
      tone: quota && lowQuota(quota) ? "rose" : "cyan",
      lit: online && quota !== null,
      text: (quota && quotaLine(quota)) ?? "not reported",
    },
  ];
}

// All the status of the system as four lamps. Nothing is read from the lamps themselves: the
// button says it all in its name, and the details appear on hover or focus.
export function Lamps({
  connection,
  health,
  onRetry,
}: {
  connection: Connection;
  health: Health | null;
  onRetry: () => void;
}) {
  const lamps = lampsOf(connection, health);
  const summary = lamps.map((lamp) => `${lamp.name} ${lamp.text}`).join(", ");
  return (
    <div className="lamps">
      <button className="lamps-button" aria-label={`System status: ${summary}`}>
        {connection === "checking" ? (
          <Loader size={12} className="spin" aria-hidden="true" />
        ) : connection === "static" ? (
          <FileClock size={12} aria-hidden="true" />
        ) : null}
        {lamps.map((lamp) => (
          <span
            key={lamp.key}
            className="lamp"
            data-tone={lamp.tone}
            data-lit={lamp.lit}
            aria-hidden="true"
          />
        ))}
      </button>
      <div className="lamps-pop" aria-hidden="false">
        <dl>
          {lamps.map((lamp) => (
            <div key={lamp.key} className="lamps-row">
              <dt>
                <span
                  className="lamp"
                  data-tone={lamp.tone}
                  data-lit={lamp.lit}
                  aria-hidden="true"
                />
                {lamp.name}
              </dt>
              <dd>{lamp.text}</dd>
            </div>
          ))}
        </dl>
        {connection === "offline" && (
          <button className="lamps-retry" onClick={onRetry}>
            <RefreshCw size={14} aria-hidden="true" />
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
