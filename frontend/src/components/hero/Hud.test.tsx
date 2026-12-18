import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import realRun from "../../../../results/real-test/phase5/ui-smoke/run.json";
import { recordedRun } from "../../replay";
import { deriveRun } from "../../lib/runView";
import { sceneOf } from "../../lib/scene";
import type { RunRecord } from "../../types";
import { WIDE } from "./geometry";
import { Hud } from "./Hud";

// Reduced motion: numerals settle at once.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => vi.unstubAllGlobals());

function strip(record: RunRecord) {
  const view = deriveRun(record, record.events.length);
  if (!view) throw new Error("no view");
  render(<Hud scene={sceneOf(view)} layout={WIDE} freshTest={null} />);
  return within(screen.getByTestId("scene-result"));
}

describe("the finished Arena's numerals", () => {
  it("count passing tests out of the final regression, as the Battle Room does", () => {
    // A real Gemini run in which the Nemesis picked two tests again in round 3: five rows, but
    // three tests, two of them passing at the end.
    const result = strip(structuredClone(realRun) as unknown as RunRecord);
    expect(result.getByTitle("Tests passing at the end")).toHaveTextContent(
      "2/3",
    );
    expect(result.queryByText("/5")).toBeNull();
    // Five failures were proved over the rounds, one more than there are tests.
    expect(result.getByTitle("Failures the Verifier proved")).toHaveTextContent(
      "5",
    );
  });

  it("agree with the recording, where every test is picked once", () => {
    const result = strip(recordedRun("ecommerce"));
    expect(result.getByTitle("Tests passing at the end")).toHaveTextContent(
      "3/3",
    );
    expect(result.getByTitle("Failures the Verifier proved")).toHaveTextContent(
      "3",
    );
  });
});
