import { Info, ShieldCheck, type LucideIcon } from "lucide-react";
import { vaultWords, type StateWords } from "../../copy/vault";
import { useView } from "../../copy/view";

interface Props {
  icon: LucideIcon;
  // What the state says: a title and, per view, what happened (Plain) or a short note (Technical),
  // the one next step as a button, and a quieter second step and explanation when there are some.
  words: StateWords;
  tone?: "neutral" | "rose";
  onAction?: () => void;
  actionIcon?: LucideIcon;
  onSecondary?: () => void;
  secondaryIcon?: LucideIcon;
  // The explanation lives in the details drawer, not on the card.
  onInfo?: () => void;
  testId?: string;
}

// One designed shape for every state of the Vault: an icon, a few words, what happened and whether
// anything was lost, and the next step as a button.
export function VaultState({
  icon: Icon,
  words,
  tone = "neutral",
  onAction,
  actionIcon: ActionIcon,
  onSecondary,
  secondaryIcon: SecondaryIcon,
  onInfo,
  testId,
}: Props) {
  return (
    <div
      className={`v-state${tone === "rose" ? " is-error" : ""}`}
      role={tone === "rose" ? "alert" : "status"}
      data-testid={testId}
    >
      <span className="v-state-icon" aria-hidden="true">
        <Icon size={28} />
      </span>
      <h3>{words.title}</h3>
      {words.text && <p className="v-state-text">{words.text}</p>}
      {words.note && (
        <span className="v-note">
          <ShieldCheck size={14} aria-hidden="true" />
          {words.note}
        </span>
      )}
      <div className="v-state-actions">
        {words.action && onAction && (
          <button className="primary" onClick={onAction}>
            {ActionIcon && <ActionIcon size={16} aria-hidden="true" />}
            {words.action}
          </button>
        )}
        {words.secondary && onSecondary && (
          <button className="secondary" onClick={onSecondary}>
            {SecondaryIcon && <SecondaryIcon size={16} aria-hidden="true" />}
            {words.secondary}
          </button>
        )}
        {words.info && onInfo && (
          <button
            className="v-icon-button"
            aria-label={words.info}
            title={words.info}
            onClick={onInfo}
          >
            <Info size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

// A quiet outline of the constellation while the real bank is being read.
export function VaultSkeleton() {
  const label = vaultWords(useView()).skeleton;
  return (
    <div
      className="v-skeleton"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      {[0, 1, 2].map((index) => (
        <svg
          key={index}
          className="v-ghost"
          viewBox="-120 -120 240 240"
          aria-hidden="true"
          style={{ animationDelay: `${index * 160}ms` }}
        >
          <circle className="v-ghost-ring" r={76} />
          <circle className="v-ghost-ring" r={102} />
          <circle className="v-ghost-core" r={22} />
          {[-140, -90, -40].map((angle) => (
            <circle
              key={angle}
              className="v-ghost-node"
              r={12}
              cx={Math.cos((angle * Math.PI) / 180) * 76}
              cy={Math.sin((angle * Math.PI) / 180) * 76}
            />
          ))}
        </svg>
      ))}
    </div>
  );
}
