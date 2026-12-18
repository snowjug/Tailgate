import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveRun, type RunView } from "../../lib/runView";
import type { RunSession } from "../../session/useRunSession";
import { baselineRecord } from "../../testing/records";
import type { RunRecord } from "../../types";
import { ChangesSheet } from "./ChangesSheet";
import { MemoryBlock } from "./MemoryBlock";
import { MemoryState } from "./MemoryState";
import { PairCompare } from "./PairCompare";
import { PairTabs } from "./PairTabs";

// Reduced motion, and no backend: nothing here may depend on either.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => vi.unstubAllGlobals());

const viewOf = (record: RunRecord, memory: boolean): RunView => {
  const view = deriveRun(
    { ...record, request: { ...record.request, memory } },
    record.events.length,
  );
  if (!view) throw new Error("no view");
  return view;
};
const record = () => baselineRecord("ticketing");
const off = () => viewOf(record(), false);
const on = () => viewOf(record(), true);

describe("MemoryState", () => {
  it("says it in words, and says a replay was recorded that way", () => {
    const { rerender } = render(<MemoryState view={on()} origin="live" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Memory ON, recalled 3, stored 4",
    );
    expect(screen.getByTestId("memory-state")).toHaveAttribute(
      "data-memory",
      "on",
    );
    rerender(<MemoryState view={off()} origin="recorded" />);
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Recorded with Memory OFF, nothing recalled",
    );
    expect(screen.getByTestId("memory-state")).toHaveAttribute(
      "data-memory",
      "off",
    );
  });
});

describe("PairCompare", () => {
  it("lays the two runs side by side, says there is no difference, and what it is", () => {
    const onLab = vi.fn();
    render(<PairCompare off={off()} on={on()} onLab={onLab} />);
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Memory OFF", "Memory ON"]);
    const row = (label: string) =>
      within(
        within(table).getByRole("rowheader", { name: label }).closest("tr")!,
      )
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(row("Failures proven")).toEqual(["4", "4"]);
    expect(row("Final checks passed")).toEqual(["5 of 5", "5 of 5"]);
    expect(row("Lessons recalled")).toEqual(["0", "3"]);
    expect(row("Lessons stored")).toEqual(["0", "4"]);
    expect(row("Countermeasures only in this plan")).toEqual(["none", "none"]);
    expect(screen.getByRole("status")).toHaveTextContent(/^No difference: /);
    expect(
      screen.getByText("One pair of runs, not a benchmark"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "The benchmarks are in the Lab" }),
    );
    expect(onLab).toHaveBeenCalledTimes(1);
  });

  it("says when Memory ON did worse, with both numbers", () => {
    const worse: RunView = {
      ...on(),
      finalRegression: on().finalRegression.map((result, index) =>
        index === 0 ? { ...result, passed: false } : result,
      ),
    };
    render(<PairCompare off={off()} on={worse} onLab={() => undefined} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Memory ON did worse here: 1 check still failing against 0 without memory.",
    );
    const checks = screen
      .getByRole("rowheader", { name: "Final checks passed" })
      .closest("tr")!;
    expect(checks).toHaveAttribute("data-same", "false");
  });

  it("waits for the run that is still going, and says where each one is", () => {
    render(
      <PairCompare
        off={off()}
        on={{ ...on(), phase: "running" }}
        onLab={() => undefined}
      />,
    );
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Both runs have to finish to be compared.",
    );
    expect(
      screen.getByText("Memory OFF: finished. Memory ON: running."),
    ).toBeInTheDocument();
  });
});

function fakeRun(views: (RunView | null)[], active: number, pair: boolean) {
  const select = vi.fn();
  const run = {
    view: views[active],
    views,
    session: {
      origin: "live",
      pair,
      active,
      chapters: views.map((view, index) => ({
        key: index === 0 ? "off" : "on",
        label: index === 0 ? "Memory OFF" : "Memory ON",
        record: view ? record() : null,
      })),
    },
    select,
  } as unknown as RunSession;
  return { run, select };
}

describe("PairTabs", () => {
  it("switches between the two runs", () => {
    const { run, select } = fakeRun([off(), on()], 1, true);
    render(<PairTabs run={run} />);
    const [first, second] = screen.getAllByRole("button");
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(second).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(first);
    expect(select).toHaveBeenCalledWith(0);
  });
});

describe("MemoryBlock", () => {
  it("shows a lesson that came back from several observations once, with how many", () => {
    const base = record();
    const lesson = (id: string, text: string) => ({
      id,
      domain: "ecommerce",
      failure_class: "capacity-overload",
      lesson: text,
      text: "",
      run_id: "r",
      test_id: "EC-LOAD-TIMEOUT",
    });
    const events = base.events.map((event) =>
      event.kind === "recalled"
        ? {
            ...event,
            data: {
              ...event.data,
              lessons: [
                lesson("a", "Bound demand before it reaches the database."),
                lesson("b", "Bound demand before it reaches the database."),
                lesson("c", "Bound demand before it reaches the database."),
                lesson("d", "Queue the overflow."),
              ],
            },
          }
        : event,
    );
    render(
      <MemoryBlock view={viewOf({ ...base, events }, true)} origin="live" />,
    );
    expect(
      screen.getByRole("heading", { name: /Recalled before round 1/ }),
    ).toHaveTextContent("Recalled before round 1 · 4 · 2 different");
    expect(
      screen.getAllByText("Bound demand before it reaches the database."),
    ).toHaveLength(1);
    expect(
      screen.getByTitle("3 stored observations of this lesson"),
    ).toHaveTextContent("×3");
    expect(
      screen.queryByTitle("1 stored observations of this lesson"),
    ).toBeNull();
    expect(screen.getByText("Queue the overflow.")).toBeInTheDocument();
  });
});

describe("ChangesSheet", () => {
  it("shows nothing until it is opened, then the pair, the memory block and every round", () => {
    const { run } = fakeRun([off(), on()], 1, true);
    const { rerender } = render(
      <ChangesSheet
        run={run}
        open={false}
        onClose={() => undefined}
        onLab={() => undefined}
      />,
    );
    expect(screen.queryByTestId("pair-compare")).toBeNull();
    expect(screen.queryByTestId("memory-block")).toBeNull();
    rerender(
      <ChangesSheet
        run={run}
        open
        onClose={() => undefined}
        onLab={() => undefined}
      />,
    );
    const sheet = screen.getByRole("dialog", { name: "What changed" });
    expect(within(sheet).getByTestId("pair-compare")).toBeInTheDocument();
    expect(within(sheet).getByTestId("memory-block")).toBeInTheDocument();
    expect(
      within(sheet)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent)
        .filter((text) => text?.startsWith("Round")),
    ).toEqual(["Round 1", "Round 2", "Round 3"]);
  });

  it("has no pair comparison for a single run, and closes", () => {
    const onClose = vi.fn();
    const { run } = fakeRun([on()], 0, false);
    render(
      <ChangesSheet run={run} open onClose={onClose} onLab={() => undefined} />,
    );
    expect(screen.queryByTestId("pair-compare")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
