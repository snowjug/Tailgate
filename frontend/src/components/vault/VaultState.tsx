import { Info, ShieldCheck, type LucideIcon } from "lucide-react";

interface Action {
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
}

interface Props {
  icon: LucideIcon;
  title: string;
  tone?: "neutral" | "rose";
  action?: Action;
  secondary?: Action;
  // The explanation lives in the details drawer, not on the card.
  info?: { label: string; onClick: () => void };
  note?: string;
  testId?: string;
}

// One designed shape for every state of the Vault: an icon, a few words, a button.
export function VaultState({
  icon: Icon,
  title,
  tone = "neutral",
  action,
  secondary,
  info,
  note,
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
      <h3>{title}</h3>
      {note && (
        <span className="v-note">
          <ShieldCheck size={14} aria-hidden="true" />
          {note}
        </span>
      )}
      <div className="v-state-actions">
        {action && (
          <button className="primary" onClick={action.onClick}>
            {action.icon && <action.icon size={16} aria-hidden="true" />}
            {action.label}
          </button>
        )}
        {secondary && (
          <button className="secondary" onClick={secondary.onClick}>
            {secondary.icon && <secondary.icon size={16} aria-hidden="true" />}
            {secondary.label}
          </button>
        )}
        {info && (
          <button
            className="v-icon-button"
            aria-label={info.label}
            title={info.label}
            onClick={info.onClick}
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
  return (
    <div
      className="v-skeleton"
      role="status"
      aria-busy="true"
      aria-label="Reading the bank"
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
