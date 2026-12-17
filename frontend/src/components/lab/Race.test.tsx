import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOLD_MS, START_MS, STEP_MS } from "../../lib/lab/race";
import { reducedMotion } from "../../testing/labApi";
import { analysis } from "../../testing/manifests";
import { Race } from "./Race";

const { sequences } = analysis();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const lane = (container: HTMLElement, arm: "off" | "on") =>
  container.querySelector(`[data-lane="${arm}"]`) as HTMLElement;
const numerals = (element: HTMLElement) =>
  ["attacks", "failures", "transferred"].map((stat) =>
    Number(
      element
        .querySelector(`[data-stat="${stat}"] .lane-stat-value`)
        ?.getAttribute("data-value"),
    ),
  );
const revealed = (element: HTMLElement) =>
  Array.from(element.querySelectorAll(".cell")).map(
    (cell) => cell.getAttribute("data-revealed") === "true",
  );
const stage = (container: HTMLElement) =>
  container.querySelector(".race-scroll") as HTMLElement;

describe("the race with reduced motion", () => {
  beforeEach(() => reducedMotion(true));

  it("shows the finished race at once, with no controls to play, and each lane's numerals computed from the sequence", () => {
    const { container } = render(<Race sequences={sequences} />);
    expect(stage(container)).toHaveAttribute("data-shown", "3");
    expect(stage(container)).toHaveAttribute("data-total", "3");
    expect(revealed(lane(container, "off"))).toEqual([true, true, true]);
    expect(revealed(lane(container, "on"))).toEqual([true, true, true]);
    expect(numerals(lane(container, "off"))).toEqual([4, 4, 1]);
    expect(numerals(lane(container, "on"))).toEqual([5, 3, 2]);
    expect(
      screen.queryByRole("button", { name: /pause|play|replay/i }),
    ).toBeNull();
    expect(container.querySelector(".race-controls")).toBeNull();
  });

  it("marks every transferred attack with a ring and an arrow, and the first one in each lane as the measured transfer", () => {
    const { container } = render(<Race sequences={sequences} />);
    const off = lane(container, "off");
    const on = lane(container, "on");
    expect(off.querySelectorAll('.atk[data-transferred="true"]')).toHaveLength(
      1,
    );
    expect(on.querySelectorAll('.atk[data-transferred="true"]')).toHaveLength(
      2,
    );
    expect(on.querySelectorAll(".atk-arrow")).toHaveLength(2);
    expect(off.querySelectorAll(".flag")).toHaveLength(1);
    expect(off.querySelector('[data-column="1"] .flag')).toHaveAccessibleName(
      "First transfer",
    );
    expect(on.querySelectorAll(".flag")).toHaveLength(1);
    expect(on.querySelector('[data-column="0"] .flag')).not.toBeNull();
  });

  it("names each attack for readers by its test id and what happened to it", () => {
    const { container } = render(<Race sequences={sequences} />);
    const first = lane(container, "on").querySelector(".atk") as HTMLElement;
    expect(first).toHaveAccessibleName(
      "TK-PAY-AFTER-EXPIRY: failure proved, transferred class",
    );
    expect(first).toHaveTextContent("TK-PAY-AFTER-EXPIRY");
    const held = lane(container, "on").querySelector(
      '.atk[data-passed="true"]',
    ) as HTMLElement;
    expect(held).toHaveAccessibleName("TK-DUP-ALLOCATION: held");
  });

  it("says no more than ids and numerals: no captions on the numerals, no seed or round readout", () => {
    const { container } = render(<Race sequences={sequences} />);
    const words = (container.textContent ?? "").split(/\s+/).filter(Boolean);
    expect(words.join(" ")).not.toMatch(/seed|round|attacks|failures|held/i);
    expect(
      screen.getByRole("img", { name: "4 failures proved", hidden: true }),
    ).toBeDefined();
  });

  it("switches repetition from the pager and redraws both lanes from that repetition's sequence", () => {
    const { container } = render(<Race sequences={sequences} />);
    expect(
      screen.getByRole("button", { name: "Repetition 1, seed 42" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /^Repetition 2/ }));
    expect(
      screen.getByRole("button", { name: "Repetition 2, seed 43" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(numerals(lane(container, "off"))).toEqual([6, 4, 0]);
    expect(numerals(lane(container, "on"))).toEqual([4, 3, 2]);
    expect(lane(container, "off").querySelectorAll(".flag")).toHaveLength(0);
  });

  it("shows an empty lane for a round one arm did not play", () => {
    const { container } = render(<Race sequences={sequences} />);
    fireEvent.click(screen.getByRole("button", { name: /^Repetition 3/ }));
    const off = lane(container, "off");
    expect(off.querySelectorAll(".cell")).toHaveLength(3);
    expect(off.querySelectorAll('[data-column="2"] .atk')).toHaveLength(0);
    expect(
      lane(container, "on").querySelectorAll('[data-column="2"] .atk'),
    ).toHaveLength(1);
  });

  it("draws empty lanes, with no numerals at all, when there is nothing to race", () => {
    const { container } = render(<Race sequences={[]} />);
    expect(container.querySelectorAll(".lane")).toHaveLength(2);
    expect(container.querySelectorAll(".lane-stat")).toHaveLength(0);
    expect(container.querySelectorAll(".atk")).toHaveLength(0);
    expect(screen.queryByRole("group", { name: "Repetition" })).toBeNull();
  });
});

describe("the race with motion", () => {
  beforeEach(() => {
    reducedMotion(false);
    vi.useFakeTimers();
  });

  const tick = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  // One tick per round, as real timers fire: each reveal schedules the next after React renders.
  const play = async (count: number) => {
    await tick(START_MS);
    for (let round = 1; round < count; round++) await tick(STEP_MS);
  };

  it("starts empty, then reveals both lanes one round at a time in lockstep", async () => {
    const { container } = render(<Race sequences={sequences} />);
    const off = lane(container, "off");
    const on = lane(container, "on");
    expect(revealed(off)).toEqual([false, false, false]);
    expect(numerals(off)).toEqual([0, 0, 0]);

    await tick(START_MS);
    expect(revealed(off)).toEqual([true, false, false]);
    expect(revealed(on)).toEqual([true, false, false]);
    expect(numerals(off)).toEqual([2, 2, 0]);
    expect(numerals(on)).toEqual([2, 2, 1]);

    await tick(STEP_MS);
    expect(revealed(off)).toEqual([true, true, false]);
    expect(revealed(on)).toEqual([true, true, false]);
    expect(numerals(off)).toEqual([3, 3, 1]);
    expect(lane(container, "off").querySelectorAll(".flag")).toHaveLength(1);

    await tick(STEP_MS);
    expect(stage(container)).toHaveAttribute("data-shown", "3");
    expect(numerals(on)).toEqual([5, 3, 2]);
  });

  it("pauses where it is and resumes from there", async () => {
    const { container } = render(<Race sequences={sequences} />);
    await tick(START_MS);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await tick(STEP_MS * 3);
    expect(stage(container)).toHaveAttribute("data-shown", "1");

    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await tick(STEP_MS);
    await tick(STEP_MS);
    expect(stage(container)).toHaveAttribute("data-shown", "3");
    expect(screen.getByRole("button", { name: "Pause" })).toBeVisible();
  });

  it("holds the finished race, then runs it again, and keeps doing so until it is paused", async () => {
    const { container } = render(<Race sequences={sequences} />);
    await play(3);
    expect(stage(container)).toHaveAttribute("data-shown", "3");
    await tick(HOLD_MS - 1);
    expect(stage(container)).toHaveAttribute("data-shown", "3");
    await tick(1);
    expect(stage(container)).toHaveAttribute("data-shown", "0");
    expect(numerals(lane(container, "on"))).toEqual([0, 0, 0]);
    await play(3);
    expect(stage(container)).toHaveAttribute("data-shown", "3");

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await tick(HOLD_MS * 2);
    expect(stage(container)).toHaveAttribute("data-shown", "3");
  });

  it("replays from the first round, and starts a new repetition from the first round too", async () => {
    const { container } = render(<Race sequences={sequences} />);
    await play(3);
    expect(stage(container)).toHaveAttribute("data-shown", "3");

    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    expect(stage(container)).toHaveAttribute("data-shown", "0");
    expect(numerals(lane(container, "on"))).toEqual([0, 0, 0]);
    await tick(START_MS);
    expect(stage(container)).toHaveAttribute("data-shown", "1");

    fireEvent.click(screen.getByRole("button", { name: /^Repetition 2/ }));
    expect(stage(container)).toHaveAttribute("data-shown", "0");
    expect(screen.getByRole("button", { name: "Pause" })).toBeVisible();
    await tick(START_MS);
    expect(stage(container)).toHaveAttribute("data-shown", "1");
  });

  it("does not restart when the server sends the same race again", async () => {
    const { container, rerender } = render(<Race sequences={sequences} />);
    await play(2);
    expect(stage(container)).toHaveAttribute("data-shown", "2");
    rerender(<Race sequences={structuredClone(sequences)} />);
    expect(stage(container)).toHaveAttribute("data-shown", "2");
    await tick(STEP_MS);
    expect(stage(container)).toHaveAttribute("data-shown", "3");
  });
});
