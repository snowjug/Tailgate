import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveRun } from "../lib/runView";
import { recordedStory } from "../replay";
import { Vault } from "./Vault";

afterEach(() => vi.unstubAllGlobals());

const story = recordedStory().map((record) =>
  deriveRun(record, record.events.length),
);
const noop = () => undefined;

function renderVault(props: Partial<Parameters<typeof Vault>[0]> = {}) {
  return render(
    <Vault
      replay={false}
      online
      view={story[1]}
      views={story}
      onRecorded={noop}
      onStudio={noop}
      {...props}
    />,
  );
}

function stubMemory(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: status < 400,
      status,
      json: async () => body,
    }),
  );
}

describe("recorded Vault", () => {
  it("links only failure classes the Verifier ran again, not every historical lesson", () => {
    const { container } = renderVault({ replay: true });
    expect(container.querySelectorAll(".memory-card")).toHaveLength(3);
    expect(container.querySelectorAll(".transfer-link")).toHaveLength(2);
    const capacity = screen
      .getByRole("heading", {
        name: "Bound demand admission to sustainable processing capacity.",
      })
      .closest("article");
    expect(capacity?.querySelector(".transfer-link")).toBeNull();
    expect(
      screen.getByText(/scripted memory fixture, not a live Hindsight query/),
    ).toBeInTheDocument();
  });

  it("says nothing was recalled yet while the first chapter is still playing", () => {
    renderVault({ replay: true, view: story[0], views: [story[0], null] });
    expect(
      screen.getByText("No lesson has been recalled yet in this recording"),
    ).toBeInTheDocument();
  });
});

describe("live Vault states", () => {
  it("does not invent lessons while the backend is offline", () => {
    const { container } = renderVault({ online: false });
    expect(screen.getByText("The backend is offline")).toBeInTheDocument();
    expect(container.querySelectorAll(".memory-card")).toHaveLength(0);
    expect(screen.getByLabelText("Search verified memories")).toBeDisabled();
  });

  it("explains an unreachable Hindsight and offers a retry", async () => {
    stubMemory(503, { detail: "Hindsight recall unavailable" });
    renderVault();
    expect(
      await screen.findByText("Hindsight did not answer"),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Nothing was invented/);
    expect(screen.getByRole("button", { name: /Try again/ })).toBeEnabled();
  });

  it("explains missing configuration instead of showing an empty list", async () => {
    stubMemory(200, {
      available: false,
      experiences: [],
      reason: "HINDSIGHT_API_KEY is absent.",
    });
    renderVault();
    expect(
      await screen.findByText("Memory is not configured"),
    ).toBeInTheDocument();
    expect(screen.getByText("HINDSIGHT_API_KEY is absent.")).toBeVisible();
  });

  it("shows an honest empty bank, then real lessons grouped by failure class", async () => {
    stubMemory(200, { available: true, experiences: [] });
    const first = renderVault();
    expect(
      await screen.findByText("Nothing recalled. Nothing invented."),
    ).toBeInTheDocument();
    first.unmount();

    const [lesson] = story[1]!.recalled!.lessons;
    stubMemory(200, {
      available: true,
      experiences: [lesson, { ...lesson, text: "a second fact, same lesson" }],
    });
    const { container } = renderVault({ view: null });
    await waitFor(() =>
      expect(container.querySelectorAll(".memory-card")).toHaveLength(1),
    );
    fireEvent.click(screen.getByRole("button", { name: "Recall lessons" }));
    expect(container.querySelectorAll(".transfer-link")).toHaveLength(0);
  });
});
