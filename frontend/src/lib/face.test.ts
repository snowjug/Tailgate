import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { recordedStory } from "../replay";
import { FONT, NODE, faceHeight, faceOf, nodeHeight } from "./face";
import { buildGraph } from "./graph";
import { deriveRun } from "./runView";

const [, ticketing] = recordedStory();
const graph = buildGraph(deriveRun(ticketing, ticketing.events.length));
const node = (id: string) => {
  const found = graph.nodes.find((entry) => entry.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};

describe("faceOf", () => {
  it("prints a test as the Nemesis band, the id, one verdict word and the failing clause", () => {
    const face = faceOf(node("test-1-TK-PAY-AFTER-EXPIRY"));
    expect(face.band).toEqual({ glyph: "swords", text: "Round 1" });
    expect(face.tone).toBe("emerald");
    expect(face.blocks.map((block) => block.type)).toEqual([
      "id",
      "state",
      "clause",
      "chips",
    ]);
    expect(face.blocks[1]).toMatchObject({
      glyph: "shield-check",
      word: "Fixed",
      detail: "plan v2",
    });
  });

  it("lists every protection a plan added, and only those", () => {
    const face = faceOf(node("plan-2"));
    expect(face.tone).toBe("cyan");
    expect(face.blocks.at(-1)).toEqual({
      type: "items",
      items: [
        "atomic seat updates",
        "payment reconciliation",
        "reservation validation",
        "state transition rules",
      ],
    });
  });

  it("keeps card heights on the 4px grid and grows them with the content", () => {
    for (const entry of graph.nodes)
      expect(nodeHeight(entry) % 4, entry.id).toBe(0);
    expect(nodeHeight(node("plan-2"))).toBeGreaterThan(
      nodeHeight(node("plan-1")),
    );
    expect(faceHeight({ tone: "muted", band: null, blocks: [] })).toBe(
      Math.ceil((2 * (NODE.border + NODE.padY)) / 4) * 4,
    );
  });
});

// The layout measures text with these numbers; the stylesheet draws with its own copy.
describe("card metrics", () => {
  const css = readFileSync(
    resolve(process.cwd(), "src/styles/arena.css"),
    "utf8",
  );
  const declared = (name: string) => {
    const match = new RegExp(`--gn-${name}:\\s*(\\d+)px`).exec(css);
    if (!match) throw new Error(`--gn-${name} is missing from arena.css`);
    return Number(match[1]);
  };
  const kebab = (key: string) =>
    key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

  it.each(Object.entries(NODE).filter(([key]) => key !== "clauseLines"))(
    "--gn-%s matches the layout",
    (key, value) => {
      expect(declared(kebab(key))).toBe(value);
    },
  );

  it("draws text at the sizes the layout measured", () => {
    expect(declared("font-title")).toBe(FONT.title.size);
    expect(declared("font-id")).toBe(FONT.id.size);
    for (const font of [FONT.item, FONT.clause, FONT.chip])
      expect(declared("font-body")).toBe(font.size);
  });
});
