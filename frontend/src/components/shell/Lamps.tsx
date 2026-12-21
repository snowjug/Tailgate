import { FileClock, Loader, RefreshCw } from "lucide-react";
import { LAMPS_LABEL, lampWords } from "../../copy/system";
import { TOUR_COPY } from "../../copy/ui";
import { useView } from "../../copy/view";
import { ViewSwitch } from "./ViewSwitch";
import {
  configuredProviders,
  modelLabel,
  modelsOf,
  quotaOf,
} from "../../lib/providers";
import { lowQuota, quotaLine } from "../../lib/quota";
import { memoryLamp } from "../../lib/memoryModes";
import type { Connection, Health } from "../../types";

type Tone = "emerald" | "rose" | "violet" | "cyan" | "slate";

interface Lamp {
  key: string;
  name: string;
  tone: Tone;
  lit: boolean;
  text: string;
}

function lampsOf(
  connection: Connection,
  health: Health | null,
  view: ReturnType<typeof useView>,
): Lamp[] {
  const online = connection === "ready" && health !== null;
  const real = configuredProviders(health)[0] ?? null;
  const quota = real ? quotaOf(health, real) : null;
  const words = lampWords(view, {
    connection,
    online,
    memory: memoryLamp(health, view),
    model: online && real ? modelLabel(real, modelsOf(health, real)) : null,
    quota: (quota && quotaLine(quota, view)) ?? null,
  });
  const meta: Record<string, { tone: Tone; lit: boolean }> = {
    backend: {
      tone: connection === "offline" ? "rose" : "emerald",
      lit: connection === "ready",
    },
    memory: {
      tone: "violet",
      lit: online && Boolean(health?.memory_configured),
    },
    model: { tone: "cyan", lit: online && real !== null },
    quota: {
      tone: quota && lowQuota(quota) ? "rose" : "cyan",
      lit: online && quota !== null,
    },
  };
  return words.map((word) => ({ ...word, ...meta[word.key] }));
}

// All the status of the system as four lamps. Nothing is read from the lamps themselves: the
// button says it all in its name, and the details appear on hover or focus.
export function Lamps({
  connection,
  health,
  onRetry,
  onTour,
}: {
  connection: Connection;
  health: Health | null;
  onRetry: () => void;
  // The tour's own button is in the header on a wide screen; on a phone it is here.
  onTour?: () => void;
}) {
  const view = useView();
  const lamps = lampsOf(connection, health, view);
  const summary = lamps.map((lamp) => `${lamp.name} ${lamp.text}`).join(", ");
  return (
    <div className="lamps">
      <button
        className="lamps-button"
        aria-label={`${LAMPS_LABEL[view]}: ${summary}`}
      >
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
        <div className="lamps-phone">
          <ViewSwitch where="popover" />
          {onTour && (
            <button type="button" className="link-button" onClick={onTour}>
              {TOUR_COPY.open}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
