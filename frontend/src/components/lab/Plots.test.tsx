import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CENSORING_KEY } from "../../lib/lab/censoring";
import { reducedMotion } from "../../testing/labApi";
import { analysis, gemini } from "../../testing/manifests";
import { Plots } from "./Plots";

beforeEach(() => reducedMotion(true));
afterEach(() => vi.unstubAllGlobals());

const noTbd = () => expect(document.body).not.toHaveTextContent(/\bTBD\b/);

const rows = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>(".plot-row"));
const row = (container: HTMLElement, label: string) =>
  rows(container).find(
    (element) => element.querySelector(".row-name")?.textContent === label,
  ) as HTMLElement;
const signs = (element: HTMLElement) =>
  Array.from(element.querySelectorAll("g[data-sign]")).map((group) =>
    group.getAttribute("data-sign"),
  );

describe("paired dot plots", () => {
  it("draws one row per registered metric, then the exploratory ones under one tag", () => {
    const { container } = render(<Plots analysis={analysis()} />);
    const all = rows(container);
    expect(all).toHaveLength(9);
    expect(
      all.slice(0, 7).every((r) => r.dataset.exploratory === "false"),
    ).toBe(true);
    expect(screen.getAllByText("Exploratory")).toHaveLength(1);
    expect(row(container, "Redundant")).toHaveAttribute(
      "data-exploratory",
      "true",
    );
    expect(
      within(row(container, "Redundant")).getByRole("group", {
        name: "Redundant, exploratory",
      }),
    ).toBeVisible();
    for (const name of container.querySelectorAll(".row-name"))
      expect(name.textContent!.split(" ").length).toBeLessThanOrEqual(2);
  });

  it("shows each arm's mean and the outcome the server computed, as icons rather than words", () => {
    const { container } = render(<Plots analysis={analysis()} />);
    const failures = row(container, "Failures");
    expect(within(failures).getByText("3.8")).toBeVisible();
    expect(within(failures).getByText("2.4")).toBeVisible();
    expect(
      within(failures).getByRole("img", { name: "Memory ON was worse" }),
    ).toBeVisible();
    expect(within(failures).queryByText("Worse")).toBeNull();
    const rate = row(container, "Detection");
    expect(within(rate).getByText("87%")).toBeVisible();
    expect(within(rate).getByText("56%")).toBeVisible();
    expect(
      within(row(container, "Valid tests")).getByRole("img", {
        name: "Memory ON was better",
      }),
    ).toBeVisible();
    expect(
      within(row(container, "Repeats")).getByRole("img", {
        name: "Memory ON was equal",
      }),
    ).toBeVisible();
  });

  it("colours each repetition's line by what Memory ON did to that metric", () => {
    const { container } = render(<Plots analysis={analysis()} />);
    expect(signs(row(container, "Failures"))).toEqual([
      "worse",
      "worse",
      "worse",
      "worse",
      "worse",
    ]);
    expect(signs(row(container, "Valid tests"))).toEqual([
      "better",
      "equal",
      "better",
      "worse",
      "better",
    ]);
    expect(signs(row(container, "Repeats"))).toEqual(Array(5).fill("equal"));
  });

  it("puts a missing value in the gutter as a hollow dot and says each arm in words: no mean, no line, no placeholder", () => {
    const { container } = render(<Plots analysis={analysis()} />);
    const rounds = row(container, "Rounds");
    expect(rounds.querySelectorAll(".pt-missing")).toHaveLength(7);
    expect(rounds.querySelectorAll(".pt")).toHaveLength(3);
    expect(rounds.querySelectorAll(".pair")).toHaveLength(0);
    expect(rounds.querySelectorAll(".mean")).toHaveLength(0);
    expect(
      Array.from(rounds.querySelectorAll(".mean-value")).map(
        (m) => m.textContent,
      ),
    ).toEqual(["0 of 5 finished", "3 of 5 finished, median 3"]);
    expect(
      rounds.querySelectorAll('.mean-value[data-censored="true"]'),
    ).toHaveLength(2);
    // The outcome is a neutral icon, named in words.
    const chip = within(rounds).getByRole("img", { name: "Not compared" });
    expect(chip).toBeVisible();
    expect(chip).toHaveAttribute("data-outcome", "unmeasurable");
    expect(chip.textContent).toBe("");
    expect(chip.querySelector("svg")).not.toBeNull();
    expect(rounds.querySelector(".axis")).not.toBeNull();
    noTbd();
  });

  it("keeps a mean, drawn and counted up to, for an arm in which every repetition finished", () => {
    const { container } = render(<Plots analysis={analysis()} />);
    const failures = row(container, "Failures");
    expect(
      failures.querySelectorAll('.mean-value[data-censored="true"]'),
    ).toHaveLength(0);
    expect(failures.querySelectorAll(".mean")).toHaveLength(2);
  });

  it("says a Gemini benchmark's arms as how many finished and the median of those, with the dots that have no value drawn apart", () => {
    const { container } = render(<Plots analysis={gemini().analysis} />);
    const rounds = row(container, "Rounds");
    expect(
      Array.from(rounds.querySelectorAll(".mean-value")).map(
        (m) => m.textContent,
      ),
    ).toEqual(["4 of 5 finished, median 4.5", "4 of 5 finished, median 3"]);
    expect(rounds.querySelectorAll(".pt-missing")).toHaveLength(2);
    // Repetitions in which both arms finished are joined; the others cannot be.
    expect(rounds.querySelectorAll(".pair")).toHaveLength(3);
    expect(
      within(rounds).getByRole("img", { name: "Not compared" }),
    ).toBeVisible();
    noTbd();
  });

  it("explains the sign test in a tooltip and to screen readers, and says it is descriptive", () => {
    render(<Plots analysis={analysis()} />);
    const group = screen.getByRole("group", { name: "Valid tests" });
    fireEvent.mouseEnter(group);
    const bubble = document.querySelector(".tip") as HTMLElement;
    for (const line of [
      "Higher is better.",
      "Axis from 4 to 6.",
      "Sign test, ties dropped: 4 pairs.",
      "Memory ON higher in 3, lower in 1, tied in 1.",
      "p = 0.625, smallest possible p = 0.125.",
      "Descriptive, small sample.",
    ]) {
      expect(bubble).toHaveTextContent(line);
      expect(group).toHaveAccessibleDescription(expect.stringContaining(line));
    }
    expect(bubble).not.toHaveTextContent("A dash means");
    fireEvent.mouseLeave(group);
    expect(document.querySelector(".tip")).toBeNull();

    // No pair could be compared, so there is no p-value, and that is said in words.
    const flat = screen.getByRole("group", { name: "Repeats" });
    expect(flat).toHaveAccessibleDescription(
      expect.stringContaining("Lower is better."),
    );
    expect(flat).toHaveAccessibleDescription(
      expect.stringContaining("p is undefined: no pair could be compared."),
    );
    expect(flat).not.toHaveAccessibleDescription(
      expect.stringContaining("p ="),
    );
  });

  it("puts the metric key in the tooltip of the metric that has repetitions with no number, and only there", () => {
    render(<Plots analysis={analysis()} />);
    const rounds = screen.getByRole("group", { name: "Rounds" });
    expect(rounds).toHaveAccessibleDescription(
      expect.stringContaining(CENSORING_KEY),
    );
    fireEvent.mouseEnter(rounds);
    expect(document.querySelector(".tip")).toHaveTextContent(CENSORING_KEY);
    fireEvent.mouseLeave(rounds);
    expect(
      screen.getByRole("group", { name: "Failures" }),
    ).not.toHaveAccessibleDescription(expect.stringContaining("A dash means"));
  });

  it("keeps the explanation out of the visible text", () => {
    const { container } = render(<Plots analysis={analysis()} />);
    const hidden = container.querySelectorAll("[hidden]");
    expect(hidden).toHaveLength(9);
    expect(container.querySelectorAll(".sr-only")).toHaveLength(0);
  });

  it("reaches the tooltip from the keyboard and dismisses it with Escape", () => {
    render(<Plots analysis={analysis()} />);
    const group = screen.getByRole("group", { name: "Failures" });
    expect(group).toHaveAttribute("tabindex", "0");
    fireEvent.focus(group);
    expect(document.querySelector(".tip")).not.toBeNull();
    fireEvent.keyDown(group, { key: "Escape" });
    expect(document.querySelector(".tip")).toBeNull();
  });

  it("shows no value, no outcome and no dots for a benchmark with nothing measured, and says so once", () => {
    const { container } = render(<Plots analysis={null} />);
    expect(rows(container)).toHaveLength(7);
    expect(screen.getAllByText("Nothing measured yet.")).toHaveLength(1);
    expect(screen.getByText("Nothing measured yet.")).toBeVisible();
    expect(container.querySelectorAll(".mean-value")).toHaveLength(0);
    expect(container.querySelectorAll(".lab-outcome")).toHaveLength(0);
    expect(container.querySelectorAll(".pt, .pair, .mean")).toHaveLength(0);
    expect(screen.queryByText("Exploratory")).toBeNull();
    noTbd();
    // The rows keep their names for screen readers, and each says it has not been measured.
    expect(
      screen.getByRole("group", { name: "Rounds" }),
    ).toHaveAccessibleDescription("Not measured yet.");
  });

  it("does not say nothing was measured when something was", () => {
    render(<Plots analysis={analysis()} />);
    expect(screen.queryByText("Nothing measured yet.")).toBeNull();
  });
});
