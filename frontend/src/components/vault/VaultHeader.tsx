import {
  BookOpen,
  Database,
  Info,
  List,
  Orbit,
  RefreshCw,
  Repeat2,
  Sparkles,
  Timer,
} from "lucide-react";
import type { VaultData } from "../../lib/bank";
import { formatLatency } from "../../lib/format";
import { isReal } from "../../lib/providers";
import { vaultScopeLine } from "../../lib/memoryModes";
import type { Provider } from "../../types";
import { Counter } from "./Counter";
import { ProvenanceBadge } from "./ProvenanceBadge";

export type SceneMode = "constellation" | "list";

interface Props {
  data: VaultData | null;
  bank: string | null;
  provenance: "live" | "recorded" | null;
  // Who played the agents in a recording: its badge says so beside "Recorded".
  source: Provider | null;
  refreshing: boolean;
  mode: SceneMode;
  onMode: (mode: SceneMode) => void;
  onAbout: () => void;
  onReads: () => void;
  onRefresh: (() => void) | null;
}

// The bank at a glance: its name, where the data comes from, and three totals.
export function VaultHeader({
  data,
  bank,
  provenance,
  source,
  refreshing,
  mode,
  onMode,
  onAbout,
  onReads,
  onRefresh,
}: Props) {
  return (
    <header className="v-head v-glass">
      <div className="v-title">
        <span className="v-mark" aria-hidden="true">
          <Database size={22} />
        </span>
        <div>
          <h2>The lesson outlives the scenario.</h2>
          <p className="v-bankline">
            {bank && <code>{bank}</code>}
            {provenance && <ProvenanceBadge kind={provenance} />}
            {provenance === "recorded" && (
              <ProvenanceBadge
                kind={source && isReal(source) ? "real-model" : "agents"}
              />
            )}
            {data?.fetchedMs != null && (
              <button
                type="button"
                className="v-pick"
                data-opener="reads"
                title="Hindsight reads"
                onClick={onReads}
              >
                <Timer size={14} aria-hidden="true" />
                {formatLatency(data.fetchedMs)}
              </button>
            )}
          </p>
          {data?.origin === "live" && (
            <p className="v-scope" data-testid="vault-scope">
              {vaultScopeLine(data.scope, data.visitor)}
            </p>
          )}
        </div>
      </div>
      {data && (
        <ul className="v-counters" aria-label="Totals">
          <Counter
            icon={BookOpen}
            value={data.counts.lessons}
            label="Lessons"
            tone="violet"
            testId="count-lessons"
          />
          <Counter
            icon={Sparkles}
            value={data.counts.observations}
            label="Observations"
            tone="cyan"
            testId="count-observations"
          />
          <Counter
            icon={Repeat2}
            value={data.counts.reuses}
            label="Reuses"
            tone="emerald"
            testId="count-reuses"
          />
        </ul>
      )}
      <div className="v-actions">
        <div className="v-seg" role="group" aria-label="View">
          <button
            type="button"
            aria-pressed={mode === "constellation"}
            aria-label="Constellation view"
            title="Constellation"
            onClick={() => onMode("constellation")}
          >
            <Orbit size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-pressed={mode === "list"}
            aria-label="List view"
            title="List"
            onClick={() => onMode("list")}
          >
            <List size={18} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className="v-icon-button"
          aria-label="About this view"
          title="About this view"
          data-opener="about"
          onClick={onAbout}
        >
          <Info size={18} aria-hidden="true" />
        </button>
        {onRefresh && (
          <button
            type="button"
            className="v-icon-button"
            aria-label="Refresh"
            title="Refresh"
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw
              size={18}
              aria-hidden="true"
              className={refreshing ? "spin" : undefined}
            />
          </button>
        )}
      </div>
    </header>
  );
}
