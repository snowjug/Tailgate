import { useRef, type KeyboardEvent } from "react";
import {
  domainLabel,
  failureClassLabel,
  operationName,
} from "../../lib/labels";
import { testsOfDomain } from "../../lib/scene";
import type { Domain } from "../../types";
import { Vignette } from "./Vignettes";

// The five worlds, and a gate of your own: describe a case that none of them fits.
export type Gate = Domain | "custom";

const GATE_ORDER: Gate[] = [
  "ecommerce",
  "ticketing",
  "devops",
  "banking",
  "logistics",
  "custom",
];

// The gates on one radio group: arrow keys move the choice, one tab stop for the whole row. A
// gate that cannot be chosen (the story and the recording fix their own worlds, and your own case
// needs the live site) stays visible and says so; the arrows step over a gate that cannot be chosen.
export function Portals({
  value,
  onChange,
  lit,
  disabled,
  customBlocked,
  reasonId,
}: {
  value: Gate;
  onChange: (gate: Gate) => void;
  // The gates the chosen mode plays; the rest are dimmed.
  lit: Gate[];
  disabled: boolean;
  // Why "Your own case" cannot be chosen now, or "" when it can.
  customBlocked: string;
  // The element that says it, so the gate can point to it.
  reasonId: string;
}) {
  const nodes = useRef<Partial<Record<Gate, HTMLButtonElement | null>>>({});
  const blocked = (gate: Gate) =>
    disabled || (gate === "custom" && customBlocked !== "");

  function onKeyDown(event: KeyboardEvent, index: number) {
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    const backward = event.key === "ArrowLeft" || event.key === "ArrowUp";
    if (!forward && !backward) return;
    event.preventDefault();
    const size = GATE_ORDER.length;
    for (let step = 1; step < size; step += 1) {
      const next =
        GATE_ORDER[(index + (forward ? step : -step) + size * size) % size];
      if (blocked(next)) continue;
      onChange(next);
      nodes.current[next]?.focus();
      return;
    }
  }

  return (
    <div className="portals-cell">
      <div className="portals" role="radiogroup" aria-label="Choose a world">
        {GATE_ORDER.map((id, index) => {
          const world = id === "custom" ? null : id;
          const tests = world ? testsOfDomain(world) : [];
          const classes = [...new Set(tests.map((test) => test.failure_class))];
          const selected = value === id;
          const off = blocked(id);
          return (
            <button
              key={id}
              ref={(node) => {
                nodes.current[id] = node;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-disabled={off || undefined}
              aria-describedby={
                id === "custom" && customBlocked ? reasonId : undefined
              }
              tabIndex={selected ? 0 : -1}
              className="portal"
              data-world={id}
              data-selected={selected}
              data-lit={lit.includes(id)}
              aria-label={
                world
                  ? `${domainLabel(world)}, ${operationName(world)}, ${tests.length} tests`
                  : "Your own case, bring your own, read before it runs"
              }
              title={
                world
                  ? classes.map(failureClassLabel).join(", ")
                  : customBlocked ||
                    "Describe a case none of the worlds fits. It is read once, and run in the closest world."
              }
              onClick={() => !off && onChange(id)}
              onKeyDown={(event) => !disabled && onKeyDown(event, index)}
            >
              <span className="portal-art" aria-hidden="true">
                <Vignette domain={id} />
              </span>
              <span className="portal-name">
                {world ? domainLabel(world) : "Your own case"}
              </span>
              <span className="portal-sub">
                {world ? operationName(world) : "Bring your own"}
              </span>
            </button>
          );
        })}
      </div>
      {customBlocked && (
        <p className="portal-note" id={reasonId}>
          Your own case: {customBlocked}
        </p>
      )}
    </div>
  );
}
