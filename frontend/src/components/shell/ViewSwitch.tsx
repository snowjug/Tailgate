import { VIEW_SWITCH } from "../../copy/ui";
import { setView, useView, type ViewMode } from "../../copy/view";

const CHOICES: ViewMode[] = ["plain", "technical"];

// The words the interface speaks: Plain (everyday words, the default) or Technical (the builders'
// names). The choice is remembered. It sits in the header on a wide screen and in the status popover
// on a phone, where the header has no room left.
export function ViewSwitch({ where }: { where: "rail" | "popover" }) {
  const view = useView();
  return (
    <div
      className="view-switch-words"
      data-where={where}
      role="group"
      aria-label={VIEW_SWITCH.label}
      data-tour={where === "rail" ? "words" : undefined}
      title={VIEW_SWITCH.hint}
    >
      <span className="view-switch-label" aria-hidden="true">
        {VIEW_SWITCH.label}
      </span>
      {CHOICES.map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={view === choice}
          onClick={() => setView(choice)}
        >
          {VIEW_SWITCH[choice]}
        </button>
      ))}
    </div>
  );
}
