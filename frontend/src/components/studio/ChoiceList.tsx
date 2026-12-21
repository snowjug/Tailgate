import type { LucideIcon } from "lucide-react";

export interface Choice<T extends string> {
  id: T;
  label: string;
  // One line on what choosing it does.
  does: string;
  icon?: LucideIcon;
  // Why it cannot be chosen now.
  reason?: string;
}

// A choice of one among a few, each with its own line of explanation: the Plain view's version of
// the segmented controls, for choices a stranger has to understand before making them.
export function ChoiceList<T extends string>({
  name,
  legend,
  value,
  choices,
  onChange,
  locked = false,
  describedBy,
}: {
  name: string;
  legend: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
  locked?: boolean;
  describedBy?: string;
}) {
  return (
    <div
      className="choice-list"
      role="radiogroup"
      aria-label={legend}
      aria-describedby={describedBy}
      data-locked={locked}
    >
      {choices.map(({ id, label, does, icon: Icon, reason }) => {
        const disabled = locked || Boolean(reason);
        return (
          <label
            key={id}
            data-checked={value === id}
            data-disabled={disabled}
            title={reason || undefined}
          >
            <input
              type="radio"
              name={name}
              checked={value === id}
              disabled={disabled}
              onChange={() => onChange(id)}
            />
            {Icon && <Icon size={18} aria-hidden="true" />}
            <span className="choice-text">
              <strong>{label}</strong>
              <small>{does}</small>
            </span>
          </label>
        );
      })}
    </div>
  );
}
