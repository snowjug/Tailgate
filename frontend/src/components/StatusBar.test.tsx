import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { nowStatus } from "../lib/narrative";
import { deriveRun } from "../lib/runView";
import { recordedStory } from "../testing/legacy";
import { baselineRecord, withConvergence } from "../testing/records";
import { StatusBar } from "./StatusBar";

const [, ticketing] = recordedStory();
const view = deriveRun(ticketing, 4);

function renderBar(props: Partial<Parameters<typeof StatusBar>[0]> = {}) {
  const handlers = {
    onPause: vi.fn(),
    onSkip: vi.fn(),
    onReplay: vi.fn(),
    onStart: vi.fn(),
  };
  render(
    <StatusBar
      status={nowStatus(view)}
      chapter={{ index: 1, total: 2, label: "Ticket booking" }}
      idle={false}
      modelWait={false}
      paused={false}
      pacing
      finished={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("StatusBar", () => {
  it("names who is acting right now in a polite live region", () => {
    renderBar();
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent(
      "Verifier is executing TK-PAY-AFTER-EXPIRY (seed 42)",
    );
    expect(region).toHaveTextContent("Chapter 2 of 2");
    expect(region).toHaveTextContent("Round 1 of 3");
  });

  it("carries one short line and no story ribbon or explanatory sentence", () => {
    renderBar();
    expect(screen.queryByLabelText("Story progress")).toBeNull();
    const text = screen.getByRole("status").querySelector("strong");
    expect(text?.textContent?.length ?? 0).toBeLessThan(80);
  });

  it("says it is waiting for the model, muted and never as an alert", () => {
    renderBar({ modelWait: true });
    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("Waiting for the model");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays quiet about waiting while paused or when nothing is being awaited", () => {
    renderBar({ paused: true, modelWait: true });
    expect(screen.queryByText(/Waiting for the model/)).toBeNull();
  });

  it("states convergence instead of a round counter once the run converged", () => {
    const record = withConvergence(baselineRecord("ticketing"));
    const at = record.events.findIndex((item) => item.kind === "converged") + 2;
    const converged = deriveRun(record, at);
    renderBar({ status: nowStatus(converged) });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Converged in round 3",
    );
    expect(screen.getByRole("status")).not.toHaveTextContent("Round 3 of 3");
  });

  it("lets a viewer pause and skip the paced reveal with real buttons", () => {
    const { onPause, onSkip } = renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(onPause).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Skip to result" }));
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it("announces a pause and offers resume", () => {
    renderBar({ paused: true });
    expect(screen.getByRole("status")).toHaveTextContent(/^Paused:/);
    expect(screen.getByRole("button", { name: "Resume" })).toBeVisible();
  });

  it("hides pacing controls once everything is shown and offers a replay", () => {
    const { onReplay } = renderBar({ pacing: false, finished: true });
    expect(screen.queryByRole("button", { name: "Skip to result" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    expect(onReplay).toHaveBeenCalledOnce();
  });

  it("shows a calm call to action when nothing is running", () => {
    const { onStart } = renderBar({
      status: nowStatus(null),
      chapter: null,
      idle: true,
      pacing: false,
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "No simulation running",
    );
    fireEvent.click(screen.getByRole("button", { name: "Recorded demo" }));
    expect(onStart).toHaveBeenCalledOnce();
  });
});
