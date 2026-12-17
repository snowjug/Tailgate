import { useRef, type KeyboardEvent } from "react";
import {
  domainLabel,
  failureClassLabel,
  operationName,
} from "../../lib/labels";
import { glyphIconOf, testsOfDomain } from "../../lib/scene";
import type { Domain } from "../../types";
import { GLYPH_ICON } from "../hero/glyphs";
import { Vignette } from "./Vignettes";

const WORLD_ORDER: Domain[] = ["ecommerce", "ticketing", "devops"];

// The worlds as one radio group: arrow keys move the choice, one tab stop for the whole row.
export function Worlds({
  value,
  onChange,
}: {
  value: Domain;
  onChange: (domain: Domain) => void;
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
    <div className="worlds" role="radiogroup" aria-label="Choose a world">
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
            tabIndex={selected ? 0 : -1}
            className="world-tile"
            data-world={id}
            data-selected={selected}
            aria-label={`${domainLabel(id)}, ${operationName(id)}, ${tests.length} tests`}
            onClick={() => onChange(id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <Vignette domain={id} />
            <span className="tile-title">{domainLabel(id)}</span>
            <span className="tile-sub">{operationName(id)}</span>
            <span className="tile-classes" aria-hidden="true">
              {classes.map((failureClass) => {
                const Icon = GLYPH_ICON[glyphIconOf(failureClass)];
                return (
                  <i key={failureClass} title={failureClassLabel(failureClass)}>
                    <Icon size={14} />
                  </i>
                );
              })}
              <b>{tests.length}</b>
            </span>
          </button>
        );
      })}
    </div>
  );
}
