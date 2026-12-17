import { describe, expect, it } from "vitest";
import {
  formatAgo,
  formatDuration,
  formatWhen,
  limitsText,
  lowQuota,
  lowQuotaCopy,
  quotaDetail,
  quotaLine,
} from "./quota";

const quota = {
  limit: 100,
  remaining: 78,
  tokens_per_minute: 8000,
  as_of: 1797443468.13,
};

// Gemini sends no limit headers: the numbers are the caps the app sets and counts itself.
const gemini = {
  provider: "gemini" as const,
  limit: 400,
  used: 12,
  remaining: 388,
  per_minute: 20,
  tokens_per_minute: null,
  as_of: 1797443468.13,
};

describe("quota indicator", () => {
  it("is a short estimate near the provider choice", () => {
    expect(quotaLine(quota)).toBe(
      "Groq free tier: about 78 of 100 requests left today",
    );
    expect(quotaDetail(quota)).toBe(
      "An estimate from the last Groq response at 16 Dec 2026, 17:51 UTC. Limits: 100 requests per day, 8,000 tokens per minute.",
    );
  });

  it("says Gemini's numbers are the app's own caps, not a quota Google reports", () => {
    expect(quotaLine(gemini)).toBe(
      "Gemini daily cap: 388 of 400 requests left",
    );
    expect(quotaDetail(gemini)).toBe(
      "The cap this app sets for itself over the last 24 hours, not Google's quota, as of 16 Dec 2026, 17:51 UTC. Limits: 400 requests per day, 20 requests per minute.",
    );
    expect(limitsText(gemini)).toBe(
      "400 requests per day, 20 requests per minute",
    );
    expect(quotaLine({ ...gemini, provider: "groq" })).toMatch(
      /^Groq free tier/,
    );
  });

  it("explains a low count in the provider's own terms", () => {
    expect(lowQuotaCopy({ ...quota, remaining: 15 }).title).toMatch(
      /owner keeps a reserve for the demo/,
    );
    const capped = lowQuotaCopy({ ...gemini, remaining: 9, used: 391 });
    expect(capped.title).toMatch(
      /Only 9 of 400 requests are left under this app's daily Gemini cap/,
    );
    expect(capped.speech).not.toMatch(/owner|free tier/);
  });

  it("shows nothing until the server has seen a Groq response", () => {
    expect(quotaLine(null)).toBeNull();
    expect(quotaLine(undefined)).toBeNull();
    expect(quotaDetail(null)).toBeNull();
    expect(limitsText(null)).toBeNull();
  });

  it("copes with a missing token window and fractional values", () => {
    expect(limitsText({ ...quota, tokens_per_minute: null })).toBe(
      "100 requests per day",
    );
    expect(quotaLine({ ...quota, remaining: 77.6, limit: 100.0 })).toBe(
      "Groq free tier: about 78 of 100 requests left today",
    );
  });

  it("warns at the demo reserve of 15 requests and below", () => {
    expect(lowQuota({ ...quota, remaining: 16 })).toBe(false);
    expect(lowQuota({ ...quota, remaining: 15 })).toBe(true);
    expect(lowQuota({ ...quota, remaining: 0 })).toBe(true);
    expect(lowQuota(null)).toBe(false);
  });
});

describe("time formatting", () => {
  it("is human and always UTC", () => {
    expect(formatWhen("2026-12-16T17:53:22.624681+00:00")).toBe(
      "16 Dec 2026, 17:53 UTC",
    );
    expect(formatWhen("not a date")).toBe("unknown time");
    expect(formatDuration(45)).toBe("45 s");
    expect(formatDuration(125)).toBe("2 min");
    expect(formatDuration(3 * 3600 + 12 * 60)).toBe("3 h 12 min");
    expect(formatDuration(7200)).toBe("2 h");
  });

  it("says how long ago, rounding tiny gaps to just now", () => {
    const now = Date.parse("2026-12-16T17:55:22.624Z");
    expect(formatAgo("2026-12-16T17:53:22.624681+00:00", now)).toBe(
      "2 min ago",
    );
    expect(formatAgo("2026-12-16T17:55:20.000000+00:00", now)).toBe("just now");
    expect(formatAgo("garbage", now)).toBeNull();
  });
});
