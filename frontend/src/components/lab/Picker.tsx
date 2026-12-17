import { Check, Hourglass, LoaderCircle, TriangleAlert } from "lucide-react";
import { useId, useRef, type KeyboardEvent, type Ref } from "react";
import type { Chip } from "../../lib/evidence";
import { formatAgo } from "../../lib/quota";
import { StateBadge } from "./StateBadge";
import { Tip } from "./Tip";

function describe(chip: Chip, now: number): string[] {
  if (chip.state === "invalid")
    return [chip.reason ?? "This record failed validation."];
  const of =
    chip.pairs !== null && chip.target
      ? `${chip.pairs} of ${chip.target} pairs`
      : "pairs";
  if (chip.state === "complete") return [`Complete: ${of} measured.`];
  const lines = [
    chip.state === "partial"
      ? `Incomplete: ${of} measured so far.`
      : `Incomplete: stopped at ${of}.`,
  ];
  if (chip.live) {
    lines.push(
      chip.live.status === "paused" ? "Paused." : "Being measured right now.",
    );
    if (chip.live.waiting) lines.push(chip.live.waiting);
    const saved = formatAgo(chip.live.updated_at, now);
    if (saved) lines.push(`Last saved ${saved}.`);
  }
  return lines;
}

function StateIcon({ chip }: { chip: Chip }) {
  if (chip.state === "complete") return <Check size={16} aria-hidden="true" />;
  if (chip.state === "invalid")
    return <TriangleAlert size={16} aria-hidden="true" />;
  return chip.live?.status === "running" ? (
    <LoaderCircle size={16} className="spin" aria-hidden="true" />
  ) : (
    <Hourglass size={16} aria-hidden="true" />
  );
}

interface ChipProps {
  chip: Chip;
  chosen: boolean;
  now: number;
  buttonRef: Ref<HTMLButtonElement>;
  onSelect: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

function PickChip({
  chip,
  chosen,
  now,
  buttonRef,
  onSelect,
  onKeyDown,
}: ChipProps) {
  const detail = useId();
  const lines = describe(chip, now);
  return (
    <Tip
      text={lines.map((line) => (
        <span key={line} className="tip-line">
          {line}
        </span>
      ))}
    >
      <button
        ref={buttonRef}
        type="button"
        role="radio"
        aria-checked={chosen}
        aria-describedby={detail}
        tabIndex={chosen ? 0 : -1}
        className="lab-chip"
        data-state={chip.state}
        data-live={chip.live !== null}
        data-selected={chosen}
        onClick={onSelect}
        onKeyDown={onKeyDown}
      >
        <span className="chip-icon">
          <StateIcon chip={chip} />
        </span>
        <span className="chip-tag">{chip.tag ?? "?"}</span>
        <span className="chip-model">
          {chip.model ?? chip.id.replace(/^groq-/, "").slice(0, 8)}
        </span>
        <StateBadge
          state={chip.state}
          pairs={chip.pairs}
          target={chip.target}
          live={chip.live !== null}
        />
      </button>
      <span id={detail} className="sr-only">
        {lines.join(" ")}
      </span>
    </Tip>
  );
}

// One chip per benchmark, newest first. They are one radio group: a single tab stop, arrow keys
// move the choice, and the choice drives everything below.
export function Picker({
  chips,
  selected,
  now,
  onSelect,
}: {
  chips: Chip[];
  selected: string | null;
  now: number;
  onSelect: (id: string) => void;
}) {
  const nodes = useRef<Record<string, HTMLButtonElement | null>>({});

  function move(event: KeyboardEvent, index: number) {
    const target: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      Home: 0,
      End: chips.length - 1,
    };
    if (!(event.key in target)) return;
    event.preventDefault();
    const next = chips[(target[event.key] + chips.length) % chips.length];
    onSelect(next.id);
    nodes.current[next.id]?.focus();
  }

  return (
    <div className="lab-picker" role="radiogroup" aria-label="Benchmark">
      {chips.map((chip, index) => (
        <PickChip
          key={chip.id}
          chip={chip}
          chosen={chip.id === selected}
          now={now}
          buttonRef={(node) => {
            nodes.current[chip.id] = node;
          }}
          onSelect={() => onSelect(chip.id)}
          onKeyDown={(event) => move(event, index)}
        />
      ))}
    </div>
  );
}
