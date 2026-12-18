import { describe, expect, it } from "vitest";
import {
  V1_ID,
  V2_ID,
  V3_ID,
  available,
  entry,
  gemini,
  invalid,
  manifest,
  partial,
  racing,
  running,
  trio,
  unavailable,
} from "../testing/manifests";
import type { Manifest } from "../types";
import {
  chipOf,
  defaultChoice,
  entriesOf,
  isIncomplete,
  isRealEvidence,
  modelsText,
  protocolTag,
  shortModel,
} from "./evidence";

describe("entriesOf", () => {
  it("lists the newest benchmark first, whatever order the server used", () => {
    expect(entriesOf(racing()).map((e) => e.id)).toEqual([V2_ID, V1_ID]);
  });

  it("lists three benchmarks, a Gemini one among them, newest first and all of them real", () => {
    const entries = entriesOf(trio());
    expect(entries.map((e) => e.id)).toEqual([V3_ID, V2_ID, V1_ID]);
    expect(entries.map((e) => e.state)).toEqual([
      "complete",
      "complete",
      "complete",
    ]);
    const reversed = {
      ...trio(),
      benchmarks: [...trio().benchmarks!].reverse(),
    };
    expect(entriesOf(reversed).map((e) => e.id)).toEqual([V3_ID, V2_ID, V1_ID]);
  });

  it("puts a record that failed validation last, with no manifest and no numbers", () => {
    const evidence = {
      ...racing(),
      benchmarks: [invalid(), entry(), partial()],
    };
    const entries = entriesOf(evidence);
    expect(entries.map((e) => e.state)).toEqual([
      "partial",
      "complete",
      "invalid",
    ]);
    expect(entries[2].analysis).toBeNull();
    expect(entries[2].reason).toMatch(/SHA-256 mismatch/);
  });

  it("is empty when nothing was published or the answer predates benchmarks[]", () => {
    expect(entriesOf(null)).toEqual([]);
    expect(entriesOf(unavailable())).toEqual([]);
    expect(entriesOf({ available: false })).toEqual([]);
  });

  it("never turns a scripted or mock record into numbers, whatever state the server gives it", () => {
    for (const evidence of ["mock-transport", "scripted"]) {
      const [only] = entriesOf(available({ evidence }));
      expect(only.state).toBe("invalid");
      expect(only.manifest).toBeNull();
      expect(only.analysis).toBeNull();
      expect(only.reason).toMatch(/not validated real-model evidence/);
    }
    const [scripted] = entriesOf(
      available({ request: { ...manifest().request, provider: "scripted" } }),
    );
    expect(scripted.state).toBe("invalid");
  });
});

describe("defaultChoice", () => {
  it("picks the newest benchmark that finished, not the newest one", () => {
    expect(defaultChoice(entriesOf(racing()))).toBe(V1_ID);
  });

  it("opens on the newest of three when it finished, and on the one before it while it is still being measured", () => {
    expect(defaultChoice(entriesOf(trio()))).toBe(V3_ID);
    const [first, second, third] = trio().benchmarks!;
    const measuring = {
      ...trio(),
      benchmarks: [first, second, { ...third, state: "partial" as const }],
    };
    expect(defaultChoice(entriesOf(measuring))).toBe(V2_ID);
  });

  it("falls back to the first when none finished, and to nothing when there are none", () => {
    expect(defaultChoice([partial()])).toBe(V2_ID);
    expect(defaultChoice([])).toBeNull();
  });
});

describe("chipOf", () => {
  it("tags the protocol, shortens the model and counts the pairs", () => {
    expect(chipOf(entry(), null)).toMatchObject({
      tag: "v1",
      model: "gpt-oss-120b",
      pairs: 5,
      target: 5,
      live: null,
    });
    expect(chipOf(partial(), null)).toMatchObject({
      tag: "v2",
      pairs: 3,
      target: 5,
    });
  });

  it("names a Gemini benchmark by its own protocol and model", () => {
    expect(chipOf(gemini(), null)).toMatchObject({
      id: V3_ID,
      state: "complete",
      tag: "v3",
      model: "gemini-3.5-flash-lite",
      pairs: 5,
      target: 5,
    });
  });

  it("attaches the running benchmark only to its own chip", () => {
    const live = running({ waiting: "waiting 4m for Groq quota" });
    expect(chipOf(partial(), live).live).toBe(live);
    expect(chipOf(entry(), live).live).toBeNull();
  });

  it("knows nothing about an invalid record but its id and why", () => {
    expect(chipOf(invalid(), null)).toMatchObject({
      state: "invalid",
      tag: null,
      model: null,
      pairs: null,
    });
  });

  it("counts a pair-less running benchmark as zero pairs, not as unknown", () => {
    const empty = partial(0);
    expect(chipOf({ ...empty, analysis: null }, null).pairs).toBe(0);
  });
});

describe("small helpers", () => {
  it("calls anything but a finished benchmark incomplete", () => {
    expect(isIncomplete("partial")).toBe(true);
    expect(isIncomplete("incomplete")).toBe(true);
    expect(isIncomplete("complete")).toBe(false);
    expect(isIncomplete("invalid")).toBe(false);
  });

  it("recognises validated real-model evidence only, from either real provider", () => {
    expect(isRealEvidence(manifest())).toBe(true);
    expect(isRealEvidence(gemini().manifest)).toBe(true);
    expect(isRealEvidence(manifest({ evidence: "scripted" }))).toBe(false);
    expect(isRealEvidence(null)).toBe(false);
    // A record whose provider the server did not name is no evidence either.
    const nameless = {
      ...manifest(),
      request: undefined,
    } as unknown as Manifest;
    expect(isRealEvidence(nameless)).toBe(false);
  });

  it("names protocols and models", () => {
    expect(protocolTag(manifest())).toBe("v1");
    expect(protocolTag(partial().manifest!)).toBe("v2");
    expect(protocolTag(gemini().manifest!)).toBe("v3");
    expect(shortModel(["openai/gpt-oss-120b"])).toBe("gpt-oss-120b");
    expect(shortModel(["gemini-3.5-flash-lite"])).toBe("gemini-3.5-flash-lite");
    expect(shortModel([])).toBeNull();
    expect(modelsText(["a"])).toBe("a");
    expect(modelsText(["a", "b", "c"])).toBe("a (primary), b, c (fallback)");
    expect(modelsText([])).toBeNull();
  });
});
