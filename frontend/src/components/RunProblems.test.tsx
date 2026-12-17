import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { deriveRun } from "../lib/runView";
import { baselineRecord, withPause } from "../testing/records";
import { RunProblems } from "./RunProblems";

const record = baselineRecord("ticketing");
const paused = deriveRun(withPause(record, 1, 3600), 99)!;
const restarted = deriveRun(
  { ...record, status: "interrupted", events: record.events.slice(0, 6) },
  6,
)!;
const failed = deriveRun(
  { ...record, status: "failed", events: record.events.slice(0, 6) },
  6,
)!;
const running = deriveRun(record, 6)!;

function renderProblems(
  props: Partial<Parameters<typeof RunProblems>[0]> = {},
) {
  const handlers = {
    onReconnect: vi.fn(),
    onResume: vi.fn(() => Promise.resolve<string | null>(null)),
    onRecorded: vi.fn(),
  };
  render(
    <RunProblems
      view={paused}
      lost={false}
      canResume
      {...handlers}
      {...props}
    />,
  );
  return { ...handlers, ...props };
}

describe("RunProblems", () => {
  it("shows a free-tier pause as a calm note with a Resume button, not as an error", () => {
    renderProblems();
    const note = screen
      .getByText("Paused for the Groq free tier")
      .closest(".alert");
    expect(note).toHaveClass("info");
    expect(note).toHaveTextContent("saved");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Resume" })).toBeEnabled();
  });

  it("shows a Gemini request-limit pause the same way, in Gemini's words", () => {
    renderProblems({
      view: deriveRun(withPause({ ...record, source: "gemini" }, 1, 3600), 99)!,
    });
    const note = screen
      .getByText("Paused at the Gemini request limit")
      .closest(".alert");
    expect(note).toHaveClass("info");
    expect(note).not.toHaveTextContent("free tier");
    expect(screen.getByRole("button", { name: "Resume" })).toBeEnabled();
  });

  it("explains a refused Gemini key as the key, with the variable to check", () => {
    const rejected = deriveRun(
      {
        ...record,
        source: "gemini",
        status: "failed",
        errors: [
          "run: Gemini rejected the API key (HTTP 400); check GEMINI_API_KEY and restart the backend",
        ],
        events: [
          ...record.events.slice(0, 1),
          {
            sequence: 1,
            kind: "error",
            timestamp: "2026-12-17T17:00:00Z",
            data: {
              stage: "run",
              message:
                "run: Gemini rejected the API key (HTTP 400); check GEMINI_API_KEY and restart the backend",
            },
          },
        ],
      },
      2,
    )!;
    renderProblems({ view: rejected });
    expect(screen.getByText("Gemini rejected the API key")).toBeInTheDocument();
    expect(
      screen.getByText(/Check GEMINI_API_KEY in .env/),
    ).toBeInTheDocument();
  });

  it("asks the backend once, keeps Resume off while it answers, and shows a refusal in place", async () => {
    let answer: (refusal: string | null) => void = () => {};
    const onResume = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          answer = resolve;
        }),
    );
    renderProblems({ onResume });
    const button = screen.getByRole("button", { name: "Resume" });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onResume).toHaveBeenCalledTimes(1);

    await act(async () => {
      answer("The Groq free tier needs about 3 h before the next request.");
    });
    expect(screen.getByText(/needs about 3 h/)).toBeInTheDocument();
    expect(button).toBeEnabled();
  });

  it("keeps the old wording for a run a restart interrupted, and still lets a live run resume", () => {
    renderProblems({ view: restarted });
    const region = screen.getByRole("alert");
    expect(region).toHaveTextContent("The run was interrupted");
    expect(region).not.toHaveTextContent("free tier");
    expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();
  });

  it("offers no Resume where there is no backend run to continue", () => {
    const { onRecorded } = renderProblems({ canResume: false });
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Watch the recorded demo" }),
    );
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it("does not offer to resume a run that failed", () => {
    renderProblems({ view: failed });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The run failed before it finished",
    );
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("offers to reconnect when only the live stream was lost", () => {
    const { onReconnect } = renderProblems({ view: running, lost: true });
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });
});
