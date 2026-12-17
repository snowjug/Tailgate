import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { recordedStory } from "../replay";
import { buildGraph } from "../lib/graph";
import { deriveRun } from "../lib/runView";
import { BranchList } from "./GraphView";

const [, ticketing] = recordedStory();
const none = {
  nodes: new Map<string, number>(),
  edges: new Map<string, number>(),
};

function list(count: number, onSelect = vi.fn()) {
  const graph = buildGraph(deriveRun(ticketing, count));
  render(
    <BranchList
      graph={graph}
      selectedId={null}
      fresh={none}
      motion={false}
      onSelect={onSelect}
    />,
  );
  return onSelect;
}

describe("graph cards", () => {
  it("shows the rounds that can still happen as dashed placeholders, not as buttons", () => {
    list(3);
    for (const round of [1, 2, 3]) {
      const placeholder = screen.getByRole("group", {
        name: `Round ${round}: not run yet.`,
      });
      expect(placeholder).toHaveClass("k-pending");
      expect(placeholder.tagName).not.toBe("BUTTON");
    }
    expect(
      screen.queryByRole("button", { name: /^Round \d/ }),
    ).not.toBeInTheDocument();
  });

  it("never shows a placeholder once the run is complete", () => {
    list(ticketing.events.length);
    expect(screen.queryByRole("group", { name: /not run yet/ })).toBeNull();
    expect(document.querySelector(".k-pending")).toBeNull();
  });

  it("prints a failed test as its band, id, verdict word and clause, and opens on click", () => {
    const onSelect = list(6);
    const card = screen.getByRole("button", {
      name: /^Test TK-PAY-AFTER-EXPIRY\. Failed/,
    });
    expect(card).toHaveTextContent("Round 1");
    expect(card).toHaveTextContent("TK-PAY-AFTER-EXPIRY");
    expect(card).toHaveTextContent("Failed");
    expect(card).toHaveTextContent("2 customers hold the same seat (limit 1)");
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledWith("test-1-TK-PAY-AFTER-EXPIRY");
  });

  it("prints a plan with every protection it added and one state word", () => {
    list(ticketing.events.length);
    const plan = screen.getByRole("button", { name: /^Plan Plan v2\./ });
    expect(plan).toHaveTextContent("Verified");
    for (const added of [
      "atomic seat updates",
      "payment reconciliation",
      "reservation validation",
      "state transition rules",
    ])
      expect(plan).toHaveTextContent(added);
  });

  it("marks the Historian's cards: recalled lessons with their origin, stored lessons by test", () => {
    list(ticketing.events.length);
    const memory = screen.getByRole("button", {
      name: /^Memory Recalled lessons/,
    });
    expect(memory).toHaveTextContent("E-commerce");
    const stored = screen.getAllByRole("button", {
      name: /^Lesson Lesson stored/,
    });
    expect(stored).toHaveLength(4);
    expect(stored[0]).toHaveTextContent("Ticket booking");
  });
});
