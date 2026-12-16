import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { deriveRun } from "../lib/runView";
import { recordedRun } from "../replay";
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

function renderBattle(record: RunRecord, shown = record.events.length) {
  const view = deriveRun(record, shown);
  const run = {
    view,
    chapter: null,
    startRecorded: vi.fn(),
  } as unknown as RunSession;
  return render(<Battle run={run} onStudio={() => undefined} />);
}

describe("Battle Room plans", () => {
  it("labels the first plan as the baseline, with no model call", () => {
    renderBattle(baselineRecord("ticketing"));
    expect(screen.getByText(/Baseline plan · plan v1/)).toBeVisible();
    expect(
      screen.getByRole("heading", {
        name: "The decision as submitted: no model call",
      }),
    ).toBeVisible();
    expect(
      screen.getByText(/Strategist · countermeasures for plan v2/),
    ).toBeVisible();
  });

  it("keeps calling a Strategist-drafted first plan the Strategist's", () => {
    renderBattle(recordedRun("ticketing"));
    expect(screen.getByText(/Strategist · plan v1/)).toBeVisible();
    expect(screen.queryByText(/Baseline plan/)).toBeNull();
  });

  it("shows deterministic clean-ups under the step they changed", () => {
    renderBattle(
      withNotes(baselineRecord("ticketing"), [
        "ignored unsupported tests: ['EC-NOPE']",
      ]),
    );
    const notes = screen.getAllByText(/ignored unsupported tests/);
    expect(notes.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Automatic clean-up:")[0]).toBeVisible();
  });
});

describe("Battle Room hypothetical consequences", () => {
  it("shows the Swarm's stakeholders as hypothetical when it ran", () => {
    renderBattle(baselineRecord("ticketing"));
    const panels = screen.getAllByLabelText("Hypothetical consequences");
    expect(panels[0]).toHaveTextContent("Swarm · hypothetical, not measured");
    expect(panels[0]).toHaveTextContent("Customer:");
  });

  it("says narration was off rather than leaving the panel blank", () => {
    renderBattle(withoutSwarm(baselineRecord("ticketing")));
    const panels = screen.getAllByLabelText("Hypothetical consequences");
    expect(panels).toHaveLength(2);
    expect(
      within(panels[0]).getByText(/Swarm narration was off for this run/),
    ).toBeVisible();
    expect(panels[0]).not.toHaveTextContent("Customer:");
  });
});

describe("Battle Room lifecycle markers", () => {
  it("marks where a run was resumed, at the start of the round it continued with", () => {
    renderBattle(withResume(baselineRecord("ticketing"), 1));
    const marker = screen.getByText("Run resumed after round 1.").closest("p")!;
    const round = marker.closest("section")!;
    expect(
      within(round).getByRole("heading", { name: /Round 2/ }),
    ).toBeVisible();
    expect(screen.getAllByText(/Run resumed/)).toHaveLength(1);
  });

  it("finishes a converged run with what happened, not just a final pass count", () => {
    renderBattle(withConvergence(baselineRecord("ticketing")));
    const banner = screen
      .getByText("Converged in round 3: all 5 catalog tests ran and pass")
      .closest(".converged")!;
    expect(banner).toHaveTextContent(
      "Every catalog test of this domain has now been executed and passes.",
    );
  });

  it("explains an early stop when rounds were left unused", () => {
    const record = withConvergence(baselineRecord("ecommerce"));
    const early = {
      ...record,
      request: { ...record.request, max_rounds: 4 },
    };
    renderBattle(early);
    expect(screen.getByText(/rounds 4 to 4 were not needed/)).toBeVisible();
  });
});
