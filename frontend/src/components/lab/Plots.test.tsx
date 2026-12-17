import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reducedMotion } from "../../testing/labApi";
import { analysis } from "../../testing/manifests";
import { Plots } from "./Plots";

beforeEach(() => reducedMotion(true));
afterEach(() => vi.unstubAllGlobals());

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

  it("puts a missing value in the gutter as a hollow amber dot and never invents a mean or a line", () => {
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
    ).toEqual(["TBD", "TBD"]);
    expect(within(rounds).getAllByText("TBD")).toHaveLength(3);
    expect(
      within(rounds).getByRole("img", { name: "Not measurable" }),
    ).toBeVisible();
    expect(rounds.querySelector(".axis")).not.toBeNull();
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
    fireEvent.mouseLeave(group);
    expect(document.querySelector(".tip")).toBeNull();

    const flat = screen.getByRole("group", { name: "Repeats" });
    expect(flat).toHaveAccessibleDescription(
      expect.stringContaining("Lower is better."),
    );
    expect(flat).toHaveAccessibleDescription(
      expect.stringContaining("p = TBD, smallest possible p = TBD."),
    );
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

  it("shows only TBD, no outcome and no dots, for a benchmark with nothing measured", () => {
    const { container } = render(<Plots analysis={null} />);
    expect(rows(container)).toHaveLength(7);
    expect(screen.getAllByText("TBD", { exact: true })).toHaveLength(14);
    expect(container.querySelectorAll(".lab-outcome")).toHaveLength(0);
    expect(container.querySelectorAll(".pt, .pair, .mean")).toHaveLength(0);
    expect(screen.queryByText("Exploratory")).toBeNull();
  });
});
