import {
  BookOpen,
  CircleCheck,
  Clock,
  Compass,
  Flag,
  Loader,
  Plus,
  ShieldCheck,
  ShieldX,
  Swords,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { type Block, type Glyph, faceOf, NODE } from "../lib/face";
import { describeNode, type GraphNode } from "../lib/graph";
import { glow, popIn, shake } from "../motion/graphMotion";

// One stroke weight for every icon of the graph, so the four agents read as one family.
export const ICON_STROKE = 1.75;

const GLYPH: Record<Glyph, LucideIcon> = {
  compass: Compass,
  swords: Swords,
  book: BookOpen,
  "shield-check": ShieldCheck,
  "shield-x": ShieldX,
  check: CircleCheck,
  spinner: Loader,
  clock: Clock,
  plus: Plus,
  flag: Flag,
};

export function GlyphIcon({
  name,
  size = NODE.glyph,
}: {
  name: Glyph;
  size?: number;
}) {
  const Icon = GLYPH[name];
  return (
    <Icon
      size={size}
      strokeWidth={ICON_STROKE}
      aria-hidden="true"
      className={name === "spinner" ? "spin" : undefined}
    />
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "head":
      return (
        <span className="gn-head">
          <span className="gn-badge">
            <GlyphIcon name={block.glyph} size={16} />
          </span>
          <span className="gn-title">{block.text}</span>
        </span>
      );
    case "id":
      return <span className="gn-id">{block.text}</span>;
    case "state":
      return (
        <span className="gn-state">
          <GlyphIcon name={block.glyph} />
          <b>{block.word}</b>
          {block.detail && <span className="gn-detail">{block.detail}</span>}
        </span>
      );
    case "items":
      return (
        <span className="gn-items">
          {block.items.map((item) => (
            <span className="gn-item" key={item}>
              <GlyphIcon name="plus" size={NODE.itemGlyph} />
              <span>{item}</span>
            </span>
          ))}
        </span>
      );
    case "clause":
      return (
        <span
          className="gn-clause"
          title={block.text === block.full ? undefined : block.full}
        >
          {block.text}
        </span>
      );
    case "chips":
      return (
        <span className="gn-chips">
          {block.chips.map((chip) => (
            <span className="gn-chip" key={chip.text}>
              {chip.glyph && <GlyphIcon name={chip.glyph} />}
              {chip.text}
            </span>
          ))}
        </span>
      );
  }
}

const HELD = ["passed", "fixed", "verified"];
const WORKING = ["running", "verifying", "drafting"];

export interface CardProps {
  node: GraphNode;
  selected: boolean;
  // Milliseconds until the node pops in, or null when it was already on screen.
  enter: number | null;
  // Whether a change of verdict is worth a gesture (off for reduced motion and skipped replays).
  live: boolean;
  onSelect: (id: string) => void;
}

export function NodeCard({ node, selected, enter, live, onSelect }: CardProps) {
  const face = faceOf(node);
  const card = useRef<HTMLElement | null>(null);
  const setCard = useCallback((element: HTMLElement | null) => {
    card.current = element;
  }, []);
  const ring = useRef<HTMLSpanElement>(null);
  const entry = useRef(enter);
  const before = useRef(node.state);

  useEffect(() => {
    if (entry.current === null || !card.current) return;
    return popIn(card.current, entry.current);
  }, []);

  useEffect(() => {
    const was = before.current;
    before.current = node.state;
    if (!live || was === node.state) return;
    if (WORKING.includes(was) && node.state === "failed" && card.current)
      return shake(card.current);
    if (
      (WORKING.includes(was) || was === "failed") &&
      HELD.includes(node.state) &&
      ring.current
    )
      return glow(ring.current);
  }, [node.state, live]);

  const className = `gnode k-${node.kind} t-${face.tone} s-${node.state}${selected ? " selected" : ""}`;
  const content = (
    <>
      <span className="gn-ring" ref={ring} aria-hidden="true" />
      {face.band && (
        <span className="gn-band">
          <GlyphIcon name={face.band.glyph} />
          {face.band.text}
        </span>
      )}
      <span className="gn-body">
        {face.blocks.map((block, index) => (
          <BlockView block={block} key={index} />
        ))}
      </span>
    </>
  );
  if (node.kind === "pending")
    return (
      <div
        className={className}
        ref={setCard}
        role="group"
        aria-label={describeNode(node)}
        title="This round can still happen in this run"
      >
        {content}
      </div>
    );
  return (
    <button
      type="button"
      id={`node-${node.id}`}
      className={className}
      ref={setCard}
      aria-pressed={selected}
      aria-label={describeNode(node)}
      onClick={() => onSelect(node.id)}
    >
      {content}
    </button>
  );
}
