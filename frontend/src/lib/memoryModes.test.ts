import { describe, expect, it } from "vitest";
import {
  bankKeptLine,
  memoryCaption,
  memoryLamp,
  memoryLine,
  pairBlock,
  privacyLine,
  vaultScopeLine,
} from "./memoryModes";
import type { Health } from "../types";

const base: Health = {
  status: "ok",
  real_model_configured: true,
  memory_configured: true,
};

describe("memoryLine", () => {
  it("says which memory a visitor reads, and that the curated one is read-only", () => {
    expect(memoryLine("per-visitor")).toBe(
      "Recalls verified lessons before round 1 (curated, read-only, plus your own) and stores new ones the Verifier proved in your own bank.",
    );
    expect(memoryLine("curated-readonly")).toMatch(/Nothing you run is stored/);
    expect(memoryLine("curated-write")).toBe(
      "Recalls verified lessons before round 1 and stores new ones the Verifier proved.",
    );
    expect(memoryLine("off")).toBe("");
    // A server that predates `memory_mode` speaks of its own memory.
    expect(memoryLine(undefined)).toBe(memoryLine("curated-write"));
  });

  it("keeps every line short enough to read at a glance", () => {
    for (const mode of [
      "per-visitor",
      "curated-readonly",
      "curated-write",
    ] as const)
      expect(memoryLine(mode).split(" ").length).toBeLessThan(25);
    expect(bankKeptLine(12)).toBe(
      "Your own bank is deleted after 12 hours without use.",
    );
  });
});

describe("memoryCaption", () => {
  it("changes with the choice", () => {
    expect(memoryCaption("off", base)).toBe(
      "Starts blank. Nothing is recalled and nothing is stored.",
    );
    expect(memoryCaption("on", base)).toMatch(
      /^Recalls verified lessons before round 1/,
    );
    expect(memoryCaption("both", base)).toBe(
      "The same decision twice, Memory OFF and ON, side by side. One pair of runs, not a benchmark.",
    );
    expect(memoryCaption("both", base).split(" ").length).toBeLessThan(25);
  });
});

describe("vaultScopeLine and memoryLamp", () => {
  const own = (has_bank: boolean, lessons = 0) => ({
    mode: "per-visitor" as const,
    has_bank,
    lessons,
  });

  it("says which bank the Vault shows and what the visitor has of their own", () => {
    expect(vaultScopeLine("curated", own(true, 3))).toBe(
      "Showing the curated bank, read-only. Your own bank holds 3 lessons and is not drawn here.",
    );
    expect(vaultScopeLine("curated", own(false))).toBe(
      "Showing the curated bank, read-only. You have no bank of your own yet.",
    );
    expect(
      vaultScopeLine("curated", { ...own(false), mode: "curated-readonly" }),
    ).toBe(
      "Showing the curated bank, read-only. Nothing you run is stored here.",
    );
    expect(vaultScopeLine("owner", null)).toBe(
      "Showing this server's bank. Your runs write to it.",
    );
    expect(vaultScopeLine(null, null)).toBe("Showing this server's bank.");
  });

  it("puts the memory a run reads on the Memory lamp", () => {
    const up = { ...base, memory_configured: true } as Health;
    expect(memoryLamp({ ...up, memory_mode: "per-visitor" })).toBe(
      "Hindsight is ready: the curated bank (read-only) and your own",
    );
    expect(memoryLamp({ ...up, memory_mode: "curated-readonly" })).toBe(
      "Hindsight is ready: the curated bank, read-only",
    );
    expect(memoryLamp({ ...up, memory_mode: "curated-write" })).toBe(
      "Hindsight is ready",
    );
    expect(memoryLamp({ ...up, memory_configured: false })).toBe(
      "no Hindsight key",
    );
    expect(memoryLamp(null)).toBe("no Hindsight key");
  });
});

describe("pairBlock", () => {
  const visitor = (hour: number, day = 8): Health => ({
    ...base,
    public_mode: true,
    visitor: {
      real: {
        hour_left: hour,
        hour_next: hour ? null : 600,
        day_left: day,
        day_next: day ? null : 7200,
      },
      scripted: { hour_left: 30, hour_next: null },
    },
    limits: {
      real_run_requests: 10,
      real_reserve_requests: 100,
    } as Health["limits"],
  });

  it("is open when there are two runs and the budget covers them and the owner's reserve", () => {
    expect(pairBlock(visitor(3), { real: true, remaining: 120 })).toBeNull();
    expect(pairBlock(visitor(3), { real: true, remaining: 119 })).toMatch(
      /119 requests are left .* with 100 kept for the owner/,
    );
    expect(pairBlock(null, { real: true, remaining: 0 })).toBeNull();
  });

  it("counts the visitor's runs by the hour and by the day, and says when a slot opens", () => {
    expect(pairBlock(visitor(1), { real: true, remaining: 400 })).toBe(
      "Both needs two runs and you have 1 left this hour.",
    );
    expect(pairBlock(visitor(0), { real: true, remaining: 400 })).toBe(
      "Both needs two runs and you have 0 left this hour. The next slot opens in about 10 minutes.",
    );
    expect(pairBlock(visitor(3, 1), { real: true, remaining: 400 })).toBe(
      "Both needs two runs and you have 1 left in 24 hours.",
    );
    // Scripted runs have their own, larger allowance and no model budget.
    expect(pairBlock(visitor(0), { real: false, remaining: null })).toBeNull();
  });

  it("does not limit the owner by visitor, or hold back the reserve from them", () => {
    const owner: Health = {
      ...visitor(0),
      access: { enabled: true, valid: true },
    };
    expect(pairBlock(owner, { real: true, remaining: 20 })).toBeNull();
    expect(pairBlock(owner, { real: true, remaining: 19 })).toMatch(
      /19 requests are left and a pair needs about 20\.$/,
    );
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
