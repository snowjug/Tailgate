import { Check, Hourglass, LoaderCircle, TriangleAlert } from "lucide-react";
import { useId, useRef, type KeyboardEvent, type Ref } from "react";
import { LAB } from "../../copy/lab";
import { fill } from "../../copy/template";
import { useView, type ViewMode } from "../../copy/view";
import type { Chip } from "../../lib/evidence";
import { capitalised } from "../../lib/lab/names";
import { formatAgo } from "../../lib/quota";
import { StateBadge } from "./StateBadge";
import { Tip } from "./Tip";

// A line of a chip's tooltip. What only an expert needs (the tag, the model, the server's own words)
// is marked, and the hidden description a screen reader gets leaves it out in the Plain view.
interface Line {
  text: string;
  technical?: boolean;
}

function describe(chip: Chip, now: number, view: ViewMode): Line[] {
  const words = LAB[view].picker;
  const plain = view === "plain";
  const detail: Line[] = plain
    ? [
        {
          text: [chip.tag, chip.model].filter(Boolean).join(" · "),
          technical: true,
        },
      ].filter((line) => line.text)
    : [];
  if (chip.state === "invalid")
    return plain
      ? [
          { text: words.invalid },
          ...(chip.reason ? [{ text: chip.reason, technical: true }] : []),
        ]
      : [{ text: chip.reason ?? words.invalid }];
  const of =
    chip.pairs !== null && chip.target
      ? fill(words.of, { pairs: chip.pairs, target: chip.target })
      : words.ofUnknown;
  if (chip.state === "complete")
    return [{ text: fill(words.complete, { of }) }, ...detail];
  const lines: Line[] = [
    {
      text: fill(chip.state === "partial" ? words.partial : words.incomplete, {
        of,
      }),
    },
  ];
  if (chip.live) {
    lines.push({
      text: chip.live.status === "paused" ? words.paused : words.measuring,
    });
    if (chip.live.waiting) {
      lines.push(plain ? { text: words.waiting } : { text: chip.live.waiting });
      if (plain) lines.push({ text: chip.live.waiting, technical: true });
    }
    const saved = formatAgo(chip.live.updated_at, now);
    if (saved) lines.push({ text: fill(words.saved, { ago: saved }) });
  }
  return [...lines, ...detail];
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
  name: string | undefined;
  buttonRef: Ref<HTMLButtonElement>;
  onSelect: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

function PickChip({
  chip,
  chosen,
  now,
  name,
  buttonRef,
  onSelect,
  onKeyDown,
}: ChipProps) {
  const detail = useId();
  const view = useView();
  const plain = view === "plain";
  const words = LAB[view].picker;
  const lines = describe(chip, now, view);
  return (
    <Tip
      text={lines.map((line) => (
        <span
          key={line.text}
          className="tip-line"
          data-technical={line.technical ? "true" : undefined}
        >
          {line.text}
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
        {plain ? (
          <>
            <span className="chip-name">
              {name ? capitalised(name) : words.record}
            </span>
            {chip.state === "complete" ? (
              <span className="chip-state">{words.stateComplete}</span>
            ) : (
              <StateBadge
                state={chip.state}
                pairs={chip.pairs}
                target={chip.target}
                live={chip.live !== null}
                liveStatus={chip.live?.status ?? null}
                word
              />
            )}
          </>
        ) : (
          <>
            <span className="chip-tag">{chip.tag ?? "?"}</span>
            <span className="chip-model">
              {chip.model ?? chip.id.replace(/^[a-z]+-/, "").slice(0, 8)}
            </span>
            <StateBadge
              state={chip.state}
              pairs={chip.pairs}
              target={chip.target}
              live={chip.live !== null}
            />
          </>
        )}
      </button>
      <span id={detail} hidden>
        {lines
          .filter((line) => !line.technical)
          .map((line) => line.text)
          .join(" ")}
      </span>
    </Tip>
  );
}

// One chip per benchmark, newest first. They are one radio group: a single tab stop, arrow keys
// move the choice, and the choice drives everything below. In the Plain view a chip is named for its
// place in time ("Third round of tests"); the version tag and the model are in its tooltip.
export function Picker({
  chips,
  selected,
  now,
  onSelect,
  names,
}: {
  chips: Chip[];
  selected: string | null;
  now: number;
  onSelect: (id: string) => void;
  names?: Map<string, string>;
}) {
  const nodes = useRef<Record<string, HTMLButtonElement | null>>({});
  const group = LAB[useView()].picker.group;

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
    <div className="lab-picker" role="radiogroup" aria-label={group}>
      {chips.map((chip, index) => (
        <PickChip
          key={chip.id}
          chip={chip}
          chosen={chip.id === selected}
          now={now}
          name={names?.get(chip.id)}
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
