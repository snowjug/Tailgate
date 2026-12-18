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
  withStillFailing,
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
    views: [view],
    chapter: null,
    session: { origin: "recorded" },
    startRecorded: vi.fn(),
  } as unknown as RunSession;
  return render(
    <Battle run={run} onStudio={() => undefined} onLab={() => undefined} />,
  );
}

const round = (number: number) =>
  screen.getByRole("heading", { name: `Round ${number}` }).closest("section")!;

// The whole account of a round is in a sheet: it opens from the round's card.
const openRound = (number: number) => {
  fireEvent.click(
    within(round(number)).getByRole("button", {
      name: `Details of round ${number}`,
    }),
  );
  return screen.getByRole("dialog", { name: `Round ${number} in full` });
};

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
    const sheet = openRound(1);
    const card = within(sheet)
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
    expect(within(round(1)).getByText("Judging")).toBeInTheDocument();
    const sheet = openRound(1);
    const card = within(sheet)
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

describe("Battle booth", () => {
  it("remembers each round by one number from the evidence, before and after the fix", () => {
    renderBattle(recordedRun("ecommerce"));
    const first = within(round(1).querySelector<HTMLElement>(".headline")!);
    expect(first.getByText("90%")).toHaveClass("num");
    expect(first.getByText("0%")).toHaveClass("after");
    expect(first.getByText("0%")).not.toHaveAttribute("data-held");
    expect(first.getByText("Payments that timed out")).toBeInTheDocument();
    expect(first.getByText(/Measured:/)).toBeInTheDocument();
    expect(first.getByText(/After the fix:/)).toBeInTheDocument();
  });

  it("keeps the failure's colour and says so while the test still fails after the revision", () => {
    renderBattle(withStillFailing(recordedRun("ecommerce"), "EC-LOAD-TIMEOUT"));
    const first = within(round(1).querySelector<HTMLElement>(".headline")!);
    expect(first.getByText("0%")).toHaveAttribute("data-held", "false");
    expect(
      first.getByText(/After the fix, still failing:/),
    ).toBeInTheDocument();
    expect(first.queryByText(/^After the fix: $/)).toBeNull();
  });

  it("counts the tests that held when a round proved nothing", () => {
    renderBattle(recordedRun("ticketing"));
    const last = within(round(3));
    expect(last.getByText("1/1")).toBeInTheDocument();
    expect(last.getByText("tests held")).toBeInTheDocument();
    expect(last.queryByText("0%")).toBeNull();
  });

  it("lists the tests of each round with their verdicts, and cracks the still only where a test failed", () => {
    renderBattle(recordedRun("ticketing"));
    const failed = within(round(1)).getByRole("list", {
      name: "Tests in round 1",
    });
    const rows = within(failed).getAllByRole("listitem");
    expect(rows.map((row) => row.dataset.state)).toEqual(["fixed", "fixed"]);
    expect(round(1).querySelectorAll(".thumb-crack")).toHaveLength(2);
    const held = within(round(3)).getByRole("list", {
      name: "Tests in round 3",
    });
    expect(
      within(held)
        .getAllByRole("listitem")
        .map((row) => row.dataset.state),
    ).toEqual(["held"]);
    expect(round(3).querySelectorAll(".thumb-crack")).toHaveLength(0);
  });

  it("opens the whole account of a round in a sheet and closes it again", () => {
    renderBattle(recordedRun("ecommerce"));
    const sheet = screen.getByLabelText("Round 2 in full", {
      selector: "dialog",
    });
    expect(sheet).not.toHaveAttribute("open");
    openRound(2);
    expect(sheet).toHaveAttribute("open");
    for (const agent of [/Strategist:/, /Nemesis:/, /Verifier:/])
      expect(within(sheet).getAllByText(agent).length).toBeGreaterThan(0);
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(sheet).not.toHaveAttribute("open");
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

const sentencesOf = (container: Element) =>
  Array.from(container.querySelectorAll(".change-lines li")).map(
    (item) => item.textContent,
  );

describe("Battle: what changed in each round", () => {
  it("says on every round's card what was attacked, what failed at which number, and what the plan added", () => {
    renderBattle(baselineRecord("ticketing"));
    expect(sentencesOf(round(1))).toEqual([
      "Attack: Attacked TK-PAY-AFTER-EXPIRY and TK-DUP-ALLOCATION.",
      "Verdict: TK-PAY-AFTER-EXPIRY failed (customers holding the same seat: 2) and now passes (1).",
      "Verdict: TK-DUP-ALLOCATION failed (bookings committed for one seat: 4) and now passes (1).",
      "Plan: Added atomic_seat_updates, payment_reconciliation, reservation_validation and state_transition_rules.",
    ]);
    expect(sentencesOf(round(3))).toContain(
      "Verdict: Nothing broke: every attacked test held.",
    );
  });

  it("says that a failure is not re-run yet while the verdict is still arriving", () => {
    const record = baselineRecord("ticketing");
    const firstVerdict = record.events.findIndex(
      (item) => item.kind === "test_result",
    );
    renderBattle(record, firstVerdict + 1);
    expect(sentencesOf(round(1)).join(" ")).toMatch(
      /the Verifier has not re-run it yet/,
    );
  });
});

describe("Battle: what memory did", () => {
  it("says it in words on the scoreboard, and lists what was recalled and what was stored", async () => {
    renderBattle(baselineRecord("ticketing"));
    expect(screen.getAllByTestId("memory-state")[0]).toHaveTextContent(
      "Recorded with Memory ON, recalled 3, stored 4",
    );
    const block = await screen.findByTestId("memory-block");
    expect(
      within(block).getByText(/Recalled before round 1/),
    ).toHaveTextContent("· 3");
    expect(
      within(block).getByText(
        "Bound demand admission to sustainable processing capacity.",
      ),
    ).toBeInTheDocument();
    const matches = Array.from(block.querySelectorAll(".lesson-match")).map(
      (item) => [item.getAttribute("data-match"), item.textContent],
    );
    expect(matches).toEqual([
      ["none", "No test of this failure class ran in this run."],
      [
        "class",
        "The Verifier ran TK-PAY-AFTER-EXPIRY, a test of the same failure class.",
      ],
      [
        "class",
        "The Verifier ran TK-REPEATED-CALLBACK, a test of the same failure class.",
      ],
    ]);
    expect(within(block).getByText(/Stored by this run/)).toHaveTextContent(
      "· 4",
    );
    expect(
      within(block).getByText("Concurrent allocation"),
    ).toBeInTheDocument();
  });

  it("says Memory OFF recalled nothing and stored nothing", async () => {
    const record = baselineRecord("ticketing");
    const events = record.events.filter(
      (item) => !["recalled", "retained", "memory_op"].includes(item.kind),
    );
    renderBattle({
      ...record,
      request: { ...record.request, memory: false },
      events,
    });
    expect(screen.getAllByTestId("memory-state")[0]).toHaveTextContent(
      "Recorded with Memory OFF, nothing recalled",
    );
    expect(await screen.findByTestId("memory-block")).toHaveTextContent(
      "Memory was off for this run: nothing recalled, nothing stored.",
    );
  });
});
