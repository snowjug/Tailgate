import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ticketing from "../../../results/story-real/ticketing.json";
import { buildGraph } from "../lib/graph";
import { deriveRun } from "../lib/runView";
import type { RunRecord } from "../types";
import { Inspector } from "./Inspector";

afterEach(() => vi.restoreAllMocks());

describe("Inspector on a real model's run", () => {
  it("lists a test that was attacked again in every round it was attacked, without a duplicate key", () => {
    // The committed real-model recording: the model attacked TK-PAY-AFTER-EXPIRY in all three rounds.
    const view = deriveRun(ticketing as unknown as RunRecord, 999)!;
    const graph = buildGraph(view);
    const node = graph.nodes.find((entry) => entry.id === "memory")!;
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    render(
      <Inspector
        view={view}
        graph={graph}
        node={node}
        pinned={false}
        onClose={() => undefined}
        onSelect={() => undefined}
        onBattle={() => undefined}
      />,
    );

    const repeats = screen.getAllByText(/^TK-PAY-AFTER-EXPIRY \(round \d\)/);
    expect(repeats.length).toBeGreaterThan(1);
    expect(error).not.toHaveBeenCalled();
  });
});
