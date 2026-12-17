import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveRun } from "../lib/runView";
import { recordedRun } from "../testing/legacy";
import {
  baselineRecord,
  withConvergence,
  withNotes,
  withoutSwarm,
  withResume,
} from "../testing/records";
import type { RunRecord } from "../types";
import type { RunSession } from "../session/useRunSession";
import { Battle } from "./Battle";

// Reduced motion: numerals settle at once and nothing animates.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => vi.unstubAllGlobals());

function renderBattle(record: RunRecord, shown = record.events.length) {
  const view = deriveRun(record, shown);
  const run = {
    view,
    chapter: null,
    session: { origin: "recorded" },
    startRecorded: vi.fn(),
  } as unknown as RunSession;
  return render(<Battle run={run} onStudio={() => undefined} />);
}

const round = (number: number) =>
  screen.getByRole("heading", { name: `Round ${number}` }).closest("section")!;

describe("Battle log plans", () => {
  it("labels the first plan as the baseline and shows what the revision added", () => {
    renderBattle(baselineRecord("ticketing"));
    const first = within(round(1));
    expect(first.getByText("Baseline")).toHaveAttribute(
      "title",
      expect.stringContaining("no model call"),
    );
    const added = round(1).querySelectorAll(
      '.chip.protection[data-added="true"]',
    );
    expect(added.length).toBeGreaterThan(0);
    expect(
      round(2).querySelectorAll('[data-added="true"]').length,
    ).toBeGreaterThan(0);
  });

  it("calls a Strategist-drafted first plan the Strategist's, not a baseline", () => {
    renderBattle(recordedRun("ticketing"));
    expect(screen.queryByText("Baseline")).toBeNull();
  });

  it("keeps deterministic clean-ups under the step they changed, behind the info icon", () => {
    renderBattle(
      withNotes(baselineRecord("ticketing"), [
        "ignored unsupported tests: ['EC-NOPE']",
      ]),
    );
    const notes = screen.getAllByText(/ignored unsupported tests/);
    expect(notes.length).toBeGreaterThanOrEqual(2);
    for (const note of notes)
      expect(note.closest("details.note")).not.toBeNull();
    expect(screen.getAllByText("Automatic clean-up:")[0]).toBeInTheDocument();
  });
});

describe("Battle log evidence", () => {
  it("shows a failed-then-fixed test as marks and numbers, with the clauses behind Details", () => {
    renderBattle(recordedRun("ecommerce"));
    const card = screen
      .getByRole("heading", { name: /EC-LOAD-TIMEOUT/ })
      .closest("article")!;
    expect(card).toHaveAttribute("data-state", "fixed");
    expect(within(card).getByText(/Failed, then fixed/)).toBeInTheDocument();
    const tile = within(card)
      .getByText("Payments that timed out")
      .closest(".tile")!;
    expect(tile).toHaveTextContent("90%");
    const details = card.querySelector("details.fold") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(
      within(details).getByText(
        "90.0% of 10,000 payments timed out (limit 1%)",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(card).getByText("Details"));
    expect(details.open).toBe(true);
  });

  it("shows a test the Verifier has not finished as running, with no verdict", () => {
    const record = recordedRun("ecommerce");
    const firstVerdict = record.events.findIndex(
      (item) => item.kind === "test_result",
    );
    renderBattle(record, firstVerdict);
    const card = screen
      .getAllByRole("heading", { level: 3 })
      .find((heading) => /EC-/.test(heading.textContent ?? ""))!
      .closest("article")!;
    expect(card).toHaveAttribute("data-state", "running");
    expect(card.querySelector(".tiles")).toBeNull();
  });

  it("shows the Swarm's stakeholders as hypothetical when it ran", () => {
    renderBattle(baselineRecord("ticketing"));
    const swarm = document.querySelector("details.swarm")!;
    expect(swarm).toHaveTextContent("Swarm");
    expect(swarm).toHaveTextContent("hypothetical, not measured");
    expect(swarm).toHaveTextContent("Customer:");
  });

  it("says narration was off with a chip instead of leaving a gap", () => {
    renderBattle(withoutSwarm(baselineRecord("ticketing")));
    expect(document.querySelector("details.swarm")).toBeNull();
    const chips = screen.getAllByText("Swarm off");
    expect(chips).toHaveLength(2);
    expect(chips[0].closest(".chip")).toHaveAttribute(
      "title",
      expect.stringContaining("Swarm narration was off"),
    );
  });
});

describe("Battle log lifecycle", () => {
  it("marks where a run resumed, in the round it continued with", () => {
    renderBattle(withResume(baselineRecord("ticketing"), 1));
    expect(within(round(2)).getByText("Resumed")).toBeInTheDocument();
    expect(screen.getAllByText("Resumed")).toHaveLength(1);
  });

  it("marks the round a run converged in, and says when rounds were not needed", () => {
    const record = withConvergence(baselineRecord("ecommerce"));
    renderBattle({
      ...record,
      request: { ...record.request, max_rounds: 4 },
    });
    expect(screen.getByText("Converged")).toHaveAttribute(
      "title",
      expect.stringContaining("rounds 4 to 4 were not needed"),
    );
  });
});

describe("Battle scoreboard", () => {
  it("counts what the run proved from the records, not from the screen", () => {
    const record = recordedRun("ecommerce");
    const view = deriveRun(record, record.events.length)!;
    renderBattle(record);
    const list = screen.getByRole("list", { name: "Final regression" });
    const marks = within(list).getAllByRole("listitem");
    expect(marks).toHaveLength(view.finalRegression.length);
    expect(marks.every((item) => item.dataset.ok === "true")).toBe(true);
    const proved = view.rounds
      .flatMap((entry) => entry.tests)
      .filter((row) => row.result && !row.result.passed).length;
    expect(screen.getByTitle("Failures the Verifier proved")).toHaveTextContent(
      String(proved),
    );
    expect(screen.getByTitle("Tests passing at the end")).toHaveTextContent(
      `${view.finalRegression.length}/${view.finalRegression.length}`,
    );
  });

  it("keeps the limits of the evidence one glance away", () => {
    renderBattle(recordedRun("ticketing"));
    expect(
      screen.getByText("Not a guarantee").closest(".chip"),
    ).toHaveAttribute("title", expect.stringMatching(/synthetic|production/i));
  });

  it("has nothing to claim before the final regression exists", () => {
    const record = recordedRun("ecommerce");
    const firstVerdict = record.events.findIndex(
      (item) => item.kind === "test_result",
    );
    renderBattle(record, firstVerdict + 1);
    expect(screen.getByTitle("Nothing re-executed yet")).toBeInTheDocument();
  });
});
