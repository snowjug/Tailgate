import { useRef, type KeyboardEvent } from "react";
import {
  domainLabel,
  failureClassLabel,
  operationName,
} from "../../lib/labels";
import { testsOfDomain } from "../../lib/scene";
import type { Domain } from "../../types";
import { Vignette } from "./Vignettes";

const WORLD_ORDER: Domain[] = ["ecommerce", "ticketing", "devops"];

// The worlds as three gates on one radio group: arrow keys move the choice, one tab stop for
// the whole row. A gate that cannot be chosen (the story and the recording fix their own
// worlds) stays visible and says so.
export function Portals({
  value,
  onChange,
  lit,
  disabled,
}: {
  value: Domain;
  onChange: (domain: Domain) => void;
  // The worlds the chosen mode plays; the rest are dimmed.
  lit: Domain[];
  disabled: boolean;
}) {
  const nodes = useRef<Partial<Record<Domain, HTMLButtonElement | null>>>({});

  function onKeyDown(event: KeyboardEvent, index: number) {
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    const backward = event.key === "ArrowLeft" || event.key === "ArrowUp";
    if (!forward && !backward) return;
    event.preventDefault();
    const size = WORLD_ORDER.length;
    const next = WORLD_ORDER[(index + (forward ? 1 : -1) + size) % size];
    onChange(next);
    nodes.current[next]?.focus();
  }

  return (
    <div className="portals" role="radiogroup" aria-label="Choose a world">
      {WORLD_ORDER.map((id, index) => {
        const tests = testsOfDomain(id);
        const classes = [...new Set(tests.map((test) => test.failure_class))];
        const selected = value === id;
        return (
          <button
            key={id}
            ref={(node) => {
              nodes.current[id] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-disabled={disabled || undefined}
            tabIndex={selected ? 0 : -1}
            className="portal"
            data-world={id}
            data-selected={selected}
            data-lit={lit.includes(id)}
            aria-label={`${domainLabel(id)}, ${operationName(id)}, ${tests.length} tests`}
            title={classes.map(failureClassLabel).join(", ")}
            onClick={() => !disabled && onChange(id)}
            onKeyDown={(event) => !disabled && onKeyDown(event, index)}
          >
            <span className="portal-art" aria-hidden="true">
              <Vignette domain={id} />
            </span>
            <span className="portal-name">{domainLabel(id)}</span>
            <span className="portal-sub">{operationName(id)}</span>
          </button>
        );
      })}
    </div>
  );
}
