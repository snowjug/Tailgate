import { describe, expect, it } from "vitest";
import { memoryLine, privacyLine } from "./memoryModes";
import type { Health } from "../types";

const base: Health = {
  status: "ok",
  real_model_configured: true,
  memory_configured: true,
};

describe("memoryLine", () => {
  it("says which memory a visitor reads, and that the curated one is read-only", () => {
    expect(memoryLine("per-visitor", 12)).toBe(
      "Recalls the curated lessons (read-only) and your own bank, which is deleted after 12 hours without use.",
    );
    expect(memoryLine("curated-readonly")).toMatch(/Nothing you run is stored/);
    expect(memoryLine("curated-write")).toMatch(
      /stores the ones the Verifier proves/,
    );
    expect(memoryLine("off")).toBe("");
    expect(memoryLine(undefined)).toBe("");
  });
});

describe("privacyLine", () => {
  const publicServer: Health = {
    ...base,
    public_mode: true,
    limits: { retention_days: 14 } as Health["limits"],
  };

  it("names what receives the text, and how long it is kept", () => {
    expect(privacyLine(publicServer, { real: true, memory: false })).toBe(
      "Your text is sent to Google Gemini and kept 14 days.",
    );
    expect(privacyLine(publicServer, { real: true, memory: true })).toBe(
      "Your text is sent to Google Gemini and Hindsight and kept 14 days.",
    );
    expect(privacyLine(publicServer, { real: false, memory: true })).toBe(
      "Your text is sent to Hindsight and kept 14 days.",
    );
    expect(privacyLine(publicServer, { real: false, memory: false })).toBe(
      "Your text stays on this server and is kept 14 days.",
    );
  });

  it("says nothing on a server that is not public, and does not invent a retention", () => {
    expect(privacyLine(base, { real: true, memory: true })).toBe("");
    expect(privacyLine(null, { real: true, memory: true })).toBe("");
    expect(
      privacyLine(
        { ...base, public_mode: true },
        { real: false, memory: false },
      ),
    ).toBe("Your text stays on this server and is kept for a while.");
  });
});
