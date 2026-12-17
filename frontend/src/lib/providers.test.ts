import { describe, expect, it } from "vitest";
import { geminiQuota, groqQuota, providersHealth } from "../testing/health";
import type { Health } from "../types";
import {
  configuredProviders,
  isReal,
  limitCopy,
  modelLabel,
  modelsOf,
  quotaOf,
  shortModelName,
} from "./providers";

// What a backend from before Gemini answered: no `providers`, Groq's models and quota on top.
const legacy = (configured: boolean): Health => ({
  status: "ok",
  real_model_configured: configured,
  memory_configured: true,
  models: configured ? ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] : [],
  quota: configured ? groqQuota(78) : null,
});

describe("which real providers a server has", () => {
  it("lists them with Gemini first, so it is the default when both have a key", () => {
    expect(
      configuredProviders(providersHealth({ gemini: 3, groq: 40 })),
    ).toEqual(["gemini", "groq"]);
    expect(configuredProviders(providersHealth({ groq: 40 }))).toEqual([
      "groq",
    ]);
    expect(configuredProviders(providersHealth({ gemini: 0 }))).toEqual([
      "gemini",
    ]);
    expect(configuredProviders(providersHealth({}))).toEqual([]);
    expect(configuredProviders(null)).toEqual([]);
  });

  it("still understands a backend that predates Gemini: it knows only Groq", () => {
    expect(configuredProviders(legacy(true))).toEqual(["groq"]);
    expect(configuredProviders(legacy(false))).toEqual([]);
    expect(modelsOf(legacy(true), "groq")).toEqual([
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
    ]);
    expect(modelsOf(legacy(true), "gemini")).toEqual([]);
    expect(quotaOf(legacy(true), "groq")?.remaining).toBe(78);
    expect(quotaOf(legacy(true), "gemini")).toBeNull();
  });

  it("reads each provider's own models and quota, never the other's", () => {
    const both = providersHealth({ gemini: 12, groq: 40 });
    expect(modelsOf(both, "gemini")[0]).toBe("gemini-3.5-flash-lite");
    expect(modelsOf(both, "groq")[0]).toBe("openai/gpt-oss-120b");
    expect(quotaOf(both, "gemini")).toEqual(geminiQuota(12));
    expect(quotaOf(both, "groq")).toEqual(groqQuota(40));
    expect(modelsOf(null, "gemini")).toEqual([]);
  });

  it("tells a real provider from the scripted agents", () => {
    expect(isReal("scripted")).toBe(false);
    expect(isReal("groq")).toBe(true);
    expect(isReal("gemini")).toBe(true);
  });
});

describe("naming a model", () => {
  it("says the provider and the model, dropping a path from the model name", () => {
    expect(shortModelName("openai/gpt-oss-120b")).toBe("gpt-oss-120b");
    expect(shortModelName("gemini-3.5-flash-lite")).toBe(
      "gemini-3.5-flash-lite",
    );
    expect(modelLabel("gemini", ["gemini-3.5-flash-lite"])).toBe(
      "Gemini · gemini-3.5-flash-lite",
    );
    expect(modelLabel("groq", ["openai/gpt-oss-120b"])).toBe(
      "Groq · gpt-oss-120b",
    );
    expect(modelLabel("gemini", ["a", "b"])).toBe("Gemini · a, b");
    expect(modelLabel("gemini", [])).toBe("Gemini");
  });
});

describe("what a run says while its provider's limits hold it back", () => {
  it("keeps Groq's free-tier wording for Groq and names Gemini's request limit", () => {
    expect(limitCopy("groq")).toMatchObject({
      pausedTitle: "Paused for the Groq free tier",
      waitingFor: "the Groq free tier",
    });
    expect(limitCopy("gemini")).toMatchObject({
      pausedTitle: "Paused at the Gemini request limit",
      waitingFor: "the Gemini request limit",
    });
    expect(limitCopy("gemini").waitingDetail).not.toMatch(/free tier/);
    expect(limitCopy("gemini").resume).not.toMatch(/free tier/);
  });
});
