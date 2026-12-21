import { BookOpen, BookX, Columns2, type LucideIcon } from "lucide-react";
import { useId } from "react";
import { MEMORY_WORDS } from "../../copy/home";
import { useView } from "../../copy/view";
import type { MemoryChoice } from "../../lib/memoryModes";

const OPTIONS: { id: MemoryChoice; label: string; icon: LucideIcon }[] = [
  { id: "off", label: "Off", icon: BookX },
  { id: "on", label: "On", icon: BookOpen },
  { id: "both", label: "Both", icon: Columns2 },
];

// What comparing does, said under its checkbox in the Plain view.
const PLAIN_DOES = {
  both: "Runs twice, once each way, so you can compare the two.",
};

// Memory: Off, On, or Both (the same decision twice, side by side). One short line under it says
// what the choice does. When the mode decides memory itself (the story, a recording) or the
// backend is not there, the group only shows the state, and each option that cannot be chosen
// carries its reason as its title. In the Plain view the three are two switches: learn from
// earlier runs, and, when learning, compare with and without.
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
  const plain = useView() === "plain";
  if (plain) {
    const learning = value !== "off";
    const comparing = value === "both";
    // Two plain switches stand for the three choices: learn or not, and, when learning, compare.
    const learnOff = locked || Boolean(reasons.on);
    const compareOff = locked || !learning || Boolean(reasons.both);
    return (
      <div className="memory-plain" data-locked={locked}>
        <label
          className="switch-row"
          data-disabled={learnOff}
          title={reasons.on || undefined}
        >
          <input
            type="checkbox"
            role="switch"
            name={`${name}-learn`}
            checked={learning}
            disabled={learnOff}
            aria-describedby={line}
            onChange={(event) => onChange(event.target.checked ? "on" : "off")}
          />
          <span className="switch-track" aria-hidden="true" />
          <span className="switch-text">
            <strong>{MEMORY_WORDS.on}</strong>
          </span>
        </label>
        <label
          className="switch-row"
          data-disabled={compareOff}
          title={reasons.both || undefined}
        >
          <input
            type="checkbox"
            name={`${name}-compare`}
            checked={comparing}
            disabled={compareOff}
            onChange={(event) => onChange(event.target.checked ? "both" : "on")}
          />
          <span className="check-box" aria-hidden="true" />
          <span className="switch-text">
            <strong>{MEMORY_WORDS.both}</strong>
            <small>
              {PLAIN_DOES.both}
              {bothCost && !locked
                ? ` It uses ${bothCost} from the shared allowance.`
                : ""}
            </small>
          </span>
        </label>
        <p className="memory-line" id={line}>
          {caption}
        </p>
      </div>
    );
  }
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
