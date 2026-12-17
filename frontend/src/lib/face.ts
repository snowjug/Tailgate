import { STATE_SHORT, type GraphNode, type NodeState } from "./graph";
import { clampText, measureText, wrapText, type Font } from "./textMetrics";

// Every number here has a twin in arena.css (--gn-*). A test compares the two, so a card can
// never be taller or wider than the box the layout reserved for it.
export const NODE = {
  width: 196,
  border: 1,
  padX: 10,
  padY: 10,
  gap: 6,
  band: 28,
  head: 24,
  id: 22,
  state: 18,
  line: 18,
  chip: 24,
  chipGap: 4,
  itemGap: 4,
  glyph: 14,
  glyphGap: 6,
  itemGlyph: 12,
  itemGlyphGap: 4,
  chipPadX: 8,
  clauseLines: 3,
} as const;

export const FONT = {
  title: { family: "sans", weight: 700, size: 15 },
  id: { family: "mono", weight: 700, size: 14, tracking: -0.02 },
  item: { family: "sans", weight: 500, size: 14 },
  clause: { family: "sans", weight: 400, size: 14 },
  chip: { family: "sans", weight: 600, size: 14 },
} as const satisfies Record<string, Font>;

export type Tone = "cyan" | "rose" | "emerald" | "violet" | "muted";

export type Glyph =
  | "compass"
  | "swords"
  | "book"
  | "shield-check"
  | "shield-x"
  | "check"
  | "spinner"
  | "clock"
  | "plus"
  | "flag";

export interface Chip {
  glyph: Glyph | null;
  text: string;
}

export type Block =
  | { type: "head"; glyph: Glyph; text: string }
  | { type: "id"; text: string }
  | { type: "state"; glyph: Glyph; word: string; detail: string }
  | { type: "items"; items: string[] }
  | { type: "clause"; text: string; full: string }
  | { type: "chips"; chips: Chip[] };

export interface Face {
  tone: Tone;
  band: { glyph: Glyph; text: string } | null;
  blocks: Block[];
}

export const innerWidth = NODE.width - 2 * (NODE.border + NODE.padX);

export const STATE_GLYPH: Partial<Record<NodeState, Glyph>> = {
  failed: "shield-x",
  unresolved: "shield-x",
  fixed: "shield-check",
  passed: "shield-check",
  verified: "shield-check",
  converged: "check",
  stored: "check",
  running: "spinner",
  verifying: "spinner",
  drafting: "spinner",
  pending: "clock",
};

export const STATE_TONE: Record<NodeState, Tone> = {
  drafting: "cyan",
  open: "cyan",
  superseded: "muted",
  verifying: "cyan",
  verified: "emerald",
  unresolved: "rose",
  running: "cyan",
  failed: "rose",
  fixed: "emerald",
  passed: "emerald",
  recalled: "violet",
  empty: "violet",
  stored: "violet",
  converged: "emerald",
  pending: "muted",
};

function stateBlock(node: GraphNode, detail = ""): Block {
  return {
    type: "state",
    glyph: STATE_GLYPH[node.state] ?? "flag",
    word: STATE_SHORT[node.state],
    detail,
  };
}

export function faceOf(node: GraphNode): Face {
  switch (node.kind) {
    case "plan":
      return {
        tone: "cyan",
        band: null,
        blocks: [
          { type: "head", glyph: "compass", text: node.title },
          stateBlock(node),
          ...(node.items.length
            ? [{ type: "items", items: node.items } satisfies Block]
            : []),
        ],
      };
    case "test": {
      const blocks: Block[] = [
        { type: "id", text: node.title },
        stateBlock(node, node.detail),
      ];
      if (node.clause) {
        const clause = clampText(
          node.clause,
          FONT.clause,
          innerWidth,
          NODE.clauseLines,
        );
        blocks.push({ type: "clause", text: clause.text, full: node.clause });
      }
      if (node.reused)
        blocks.push({
          type: "chips",
          chips: [{ glyph: "book", text: node.reused }],
        });
      return {
        tone: STATE_TONE[node.state],
        band: { glyph: "swords", text: `Round ${node.round}` },
        blocks,
      };
    }
    case "memory":
      return {
        tone: "violet",
        band: null,
        blocks: [
          { type: "head", glyph: "book", text: node.title },
          ...(node.facts.length
            ? [
                {
                  type: "chips",
                  chips: node.facts.map((text) => ({ glyph: null, text })),
                } satisfies Block,
              ]
            : []),
        ],
      };
    case "lesson":
      return {
        tone: "violet",
        band: null,
        blocks: [
          { type: "head", glyph: "book", text: node.title },
          { type: "id", text: node.ref.testId ?? "" },
          {
            type: "chips",
            chips: node.facts.map((text) => ({ glyph: null, text })),
          },
        ],
      };
    case "outcome":
      return {
        tone: "emerald",
        band: null,
        blocks: [
          { type: "head", glyph: "check", text: node.title },
          {
            type: "chips",
            chips: node.facts.map((text) => ({ glyph: null, text })),
          },
        ],
      };
    case "pending":
      return {
        tone: "muted",
        band: null,
        blocks: [
          { type: "head", glyph: "clock", text: node.title },
          stateBlock(node),
        ],
      };
  }
}

export function chipWidth(chip: Chip): number {
  const glyph = chip.glyph ? NODE.glyph + NODE.glyphGap : 0;
  return 2 + 2 * NODE.chipPadX + glyph + measureText(chip.text, FONT.chip);
}

// Chips sit side by side and wrap like words.
export function chipRows(chips: Chip[]): number {
  let rows = 0;
  let used = 0;
  for (const chip of chips) {
    const width = chipWidth(chip);
    if (rows === 0 || used + NODE.chipGap + width > innerWidth) {
      rows += 1;
      used = width;
    } else used += NODE.chipGap + width;
  }
  return rows;
}

const ITEM_TEXT = innerWidth - NODE.itemGlyph - NODE.itemGlyphGap;

export function itemLines(item: string): number {
  return Math.max(1, wrapText(item, FONT.item, ITEM_TEXT).length);
}

function blockHeight(block: Block): number {
  switch (block.type) {
    case "head":
      return NODE.head;
    case "id":
      return wrapText(block.text, FONT.id, innerWidth).length * NODE.id;
    case "state":
      return NODE.state;
    case "items":
      return (
        block.items.reduce(
          (sum, item) => sum + itemLines(item) * NODE.line,
          0,
        ) +
        (block.items.length - 1) * NODE.itemGap
      );
    case "clause":
      return wrapText(block.text, FONT.clause, innerWidth).length * NODE.line;
    case "chips": {
      const rows = chipRows(block.chips);
      return rows * NODE.chip + Math.max(0, rows - 1) * NODE.chipGap;
    }
  }
}

const up4 = (value: number) => Math.ceil(value / 4) * 4;

// The exact height of the card for this face, in px.
export function faceHeight(face: Face): number {
  const body = face.blocks
    .map(blockHeight)
    .reduce((sum, height, index) => sum + height + (index ? NODE.gap : 0), 0);
  return up4(
    2 * NODE.border + (face.band ? NODE.band : 0) + 2 * NODE.padY + body,
  );
}

export function nodeHeight(node: GraphNode): number {
  return faceHeight(faceOf(node));
}
