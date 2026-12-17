import type { Health, Quota, RealProvider } from "../types";

export const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
];
export const GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

export const groqQuota = (remaining: number): Quota => ({
  provider: "groq",
  limit: 100,
  remaining,
  tokens_per_minute: 8000,
  as_of: 1797443468,
});

// Gemini sends no limit headers: the numbers are the caps the app sets and counts itself.
export const geminiQuota = (used: number): Quota => ({
  provider: "gemini",
  limit: 400,
  used,
  remaining: 400 - used,
  per_minute: 20,
  tokens_per_minute: null,
  wait_seconds: 0,
  as_of: 1797508903,
});

// What the backend answers for the keys it has: Gemini's requests used, Groq's requests left.
// The top-level fields describe the default real provider, Gemini first.
export function providersHealth(keys: {
  gemini?: number;
  groq?: number;
}): Health {
  const gemini = keys.gemini === undefined ? null : geminiQuota(keys.gemini);
  const groq = keys.groq === undefined ? null : groqQuota(keys.groq);
  const real: RealProvider | null = gemini ? "gemini" : groq ? "groq" : null;
  return {
    status: "ok",
    real_model_configured: real !== null,
    real_provider: real,
    models:
      real === "gemini" ? GEMINI_MODELS : real === "groq" ? GROQ_MODELS : [],
    quota: real === "gemini" ? gemini : groq,
    memory_configured: true,
    providers: {
      gemini: {
        configured: gemini !== null,
        models: gemini ? GEMINI_MODELS : [],
        quota: gemini,
      },
      groq: {
        configured: groq !== null,
        models: groq ? GROQ_MODELS : [],
        quota: groq,
      },
    },
  };
}
