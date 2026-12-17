import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRunSession } from "../session/useRunSession";
import { Arena } from "./Arena";

function Harness() {
  const run = useRunSession();
  const { startRecorded, skip } = run;
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    startRecorded();
    skip();
  }, [startRecorded, skip]);
  return (
    <Arena run={run} onStudio={() => undefined} onBattle={() => undefined} />
  );
}

// Phone width and reduced motion: the arena renders its accessible list and reveals instantly.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => vi.unstubAllGlobals());

describe("Arena inspector", () => {
  it("explains why a test failed, what fixed it, and closes with Escape", async () => {
    render(<Harness />);
    const inspector = await screen.findByRole("complementary", {
      name: "Inspector",
    });
    expect(
      within(inspector).getByRole("heading", { name: "Recalled lessons" }),
    ).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Round 1\s*TK-PAY-AFTER-EXPIRY\s*Fixed/,
      }),
    );
    expect(
      within(inspector).getByRole("heading", { name: "TK-PAY-AFTER-EXPIRY" }),
    ).toBeVisible();
    expect(
      within(inspector).getByText("2 customers hold the same seat (limit 1)"),
    ).toBeVisible();
    expect(
      within(inspector).getByText(
        "The payment for an expired seat hold was never refunded",
      ),
    ).toBeVisible();
    expect(
      within(inspector).getByText("Customers holding the same seat"),
    ).toBeVisible();
    expect(within(inspector).getByText(/Before · plan v1/)).toBeVisible();
    expect(within(inspector).getByText(/After · plan v2/)).toBeVisible();
    expect(within(inspector).getByText("atomic seat updates")).toBeVisible();
    expect(
      within(inspector).getByText(/Swarm · hypothetical, not measured/),
    ).toBeVisible();

    await act(async () => {
      fireEvent.keyDown(inspector, { key: "Escape" });
    });
    expect(
      within(inspector).queryByRole("button", { name: /Close inspector/ }),
    ).toBeNull();
    expect(
      within(inspector).getByRole("heading", { name: "Recalled lessons" }),
    ).toBeVisible();
  });
});
