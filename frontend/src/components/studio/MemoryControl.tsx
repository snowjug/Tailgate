import { BookOpen, BookX, Columns2, type LucideIcon } from "lucide-react";
import { useId } from "react";
import type { MemoryChoice } from "../../lib/memoryModes";

const OPTIONS: { id: MemoryChoice; label: string; icon: LucideIcon }[] = [
  { id: "off", label: "Off", icon: BookX },
  { id: "on", label: "On", icon: BookOpen },
  { id: "both", label: "Both", icon: Columns2 },
];

// Memory: Off, On, or Both (the same decision twice, side by side). One short line under it says
// what the choice does. When the mode decides memory itself (the story, a recording) or the
// backend is not there, the group only shows the state, and each option that cannot be chosen
// carries its reason as its title.
export function MemoryControl({
  name,
  value,
  reasons,
  locked,
  caption,
  bothCost,
  onChange,
}: {
  name: string;
  value: MemoryChoice;
  reasons: Partial<Record<MemoryChoice, string>>;
  locked: boolean;
  caption: string;
  // What a pair costs, said on the Both option itself, so it is seen before launching.
  bothCost?: string;
  onChange: (choice: MemoryChoice) => void;
}) {
  const line = `${useId()}-memory-line`;
  return (
    <>
      <div
        className="segmented"
        role="radiogroup"
        aria-label="Memory"
        aria-describedby={line}
        data-locked={locked}
      >
        {OPTIONS.map(({ id, label, icon: Icon }) => {
          const reason = reasons[id];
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
              <Icon size={18} aria-hidden="true" />
              {label}
              {id === "both" && bothCost && !locked && (
                <>
                  {" "}
                  <small className="mono">{bothCost}</small>
                </>
              )}
            </label>
          );
        })}
      </div>
      <p className="memory-line" id={line}>
        {caption}
      </p>
    </>
  );
}
