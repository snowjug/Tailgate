import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ticketing from "../../../results/story-real/ticketing.json";
import { buildGraph } from "../lib/graph";
import { deriveRun } from "../lib/runView";
import { caseContext } from "../testing/cases";
import type { RunRecord } from "../types";
import { Inspector } from "./Inspector";

afterEach(() => vi.restoreAllMocks());

describe("Inspector on a run of the visitor's own numbers", () => {
  const original = deriveRun(ticketing as unknown as RunRecord, 999)!;
  const stated = (withNumber: boolean) => {
    const view = structuredClone(original);
    for (const round of view.rounds)
      for (const row of round.tests)
        if (withNumber && row.result?.test_id === "TK-PAY-AFTER-EXPIRY")
          row.result = {
            ...row.result,
            assumptions: { confirmation_ratio: 1.5 },
          };
    return {
      ...view,
      case: caseContext({
        assumptions: [
          {
            knob: "confirmation_ratio",
            label: "Confirmation time",
            value: 1.5,
            phrase: "confirmation 1.5x the hold",
            source: "visitor",
          },
        ],
      }),
    };
  };
  const show = (view: ReturnType<typeof stated>, testId: string) => {
    const graph = buildGraph(view);
    const node = graph.nodes.find(
      (entry) => entry.ref.kind === "test" && entry.ref.testId === testId,
    )!;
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
  };

  it("says under what number the test it shows was executed, in the server's words", () => {
    show(stated(true), "TK-PAY-AFTER-EXPIRY");
    expect(
      screen.getByText("Run at confirmation 1.5x the hold."),
    ).toBeInTheDocument();
  });

  it("says nothing for a test that ran at the defaults", () => {
    show(stated(false), "TK-PAY-AFTER-EXPIRY");
    expect(screen.queryByText(/^Run at /)).toBeNull();
  });
});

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
