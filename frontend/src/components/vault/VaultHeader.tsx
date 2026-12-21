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
import { DRAWER, scopeLine, vaultWords } from "../../copy/vault";
import { useView } from "../../copy/view";
import type { VaultData } from "../../lib/bank";
import { formatLatency } from "../../lib/format";
import { isReal } from "../../lib/providers";
import type { BankScope, Visitor } from "../../session/useBank";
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
  // The first read is under way: the totals are held by placeholders, so nothing jumps in later.
  loading: boolean;
  mode: SceneMode;
  onMode: (mode: SceneMode) => void;
  // Which notebook is on show. The switch is offered only when the server says the visitor can have
  // one of their own.
  scope: BankScope;
  visitor: Visitor | null;
  onScope: (scope: BankScope) => void;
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
  loading,
  mode,
  onMode,
  scope,
  visitor,
  onScope,
  onAbout,
  onReads,
  onRefresh,
}: Props) {
  const lang = useView();
  const plain = lang === "plain";
  const words = vaultWords(lang);
  const offered = visitor?.mode === "per-visitor";
  const shown =
    scope === "own" ? "own" : data?.origin === "live" ? data.scope : null;
  const line =
    data?.origin === "live" || (offered && scope === "own")
      ? scopeLine(lang, shown, visitor ?? data?.visitor ?? null)
      : null;
  const reads = data?.fetchedMs != null && (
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
  );
  return (
    <header className="v-head v-glass">
      <div className="v-title">
        <span className="v-mark" aria-hidden="true">
          <Database size={22} />
        </span>
        <div className="v-title-body">
          <h2>{words.title}</h2>
          {plain && <p className="v-intro">{words.intro}</p>}
          <p className="v-bankline">
            {!plain && bank && <code>{bank}</code>}
            {provenance && <ProvenanceBadge kind={provenance} />}
            {provenance === "recorded" && (
              <ProvenanceBadge
                kind={source && isReal(source) ? "real-model" : "agents"}
              />
            )}
            {!plain && reads}
          </p>
          {line && (
            <p className="v-scope" data-testid="vault-scope">
              {line}
            </p>
          )}
        </div>
      </div>
      {data ? (
        <ul className="v-counters" aria-label={words.totals}>
          <Counter
            icon={BookOpen}
            value={data.counts.lessons}
            label={words.lessons}
            tone="violet"
            testId="count-lessons"
          />
          <Counter
            icon={Sparkles}
            value={data.counts.observations}
            label={words.patterns}
            tone="cyan"
            testId="count-observations"
          />
          <Counter
            icon={Repeat2}
            value={data.counts.reuses}
            label={words.used}
            tone="emerald"
            testId="count-reuses"
          />
        </ul>
      ) : (
        loading && (
          <ul className="v-counters v-counters-ghost" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <li key={index} className="skeleton v-count-ghost" />
            ))}
          </ul>
        )
      )}
      <div className="v-actions">
        {offered && (
          <div
            className="v-seg v-scope-switch"
            role="group"
            aria-label={words.scope.group}
          >
            <button
              type="button"
              aria-pressed={scope === "own"}
              title={words.scope.mineTitle}
              onClick={() => onScope("own")}
            >
              {words.scope.mine}
            </button>
            <button
              type="button"
              aria-pressed={scope === "curated"}
              title={words.scope.curatedTitle}
              onClick={() => onScope("curated")}
            >
              {words.scope.curated}
            </button>
          </div>
        )}
        <div className="v-seg" role="group" aria-label={words.view.group}>
          <button
            type="button"
            aria-pressed={mode === "constellation"}
            aria-label={words.view.map}
            title={words.view.mapTitle}
            onClick={() => onMode("constellation")}
          >
            <Orbit size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-pressed={mode === "list"}
            aria-label={words.view.list}
            title={words.view.listTitle}
            onClick={() => onMode("list")}
          >
            <List size={18} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className="v-icon-button"
          aria-label={words.view.about}
          title={words.view.about}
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
      {plain && data && (
        <div className="v-head-more">
          <details className="v-more v-numbers">
            <summary>{words.numbers.summary}</summary>
            <dl>
              <div>
                <dt>{words.lessons}</dt>
                <dd>{words.numbers.lessons}</dd>
              </div>
              <div>
                <dt>{words.patterns}</dt>
                <dd>{words.numbers.patterns}</dd>
              </div>
              <div>
                <dt>{words.used}</dt>
                <dd>{words.numbers.used}</dd>
              </div>
            </dl>
          </details>
          {(bank || reads) && (
            <details className="v-more v-tech" data-technical="true">
              <summary>{DRAWER.technical}</summary>
              <div className="v-tech-body">
                {bank && <code>{bank}</code>}
                {reads}
              </div>
            </details>
          )}
        </div>
      )}
    </header>
  );
}
