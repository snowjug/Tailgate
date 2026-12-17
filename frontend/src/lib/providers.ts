import type { Health, Provider, Quota, RealProvider } from "../types";

export const PROVIDER_NAMES: Record<RealProvider, string> = {
  gemini: "Gemini",
  groq: "Groq",
};

// Gemini first: when both keys are configured it is what "Real model" means by default.
const PREFERENCE: RealProvider[] = ["gemini", "groq"];

export const isReal = (source: Provider): source is RealProvider =>
  source !== "scripted";

export const providerName = (provider: RealProvider): string =>
  PROVIDER_NAMES[provider];

// The real providers this server has a key for, the default first. An older backend, which says
// nothing about providers, knows only Groq.
export function configuredProviders(health: Health | null): RealProvider[] {
  if (!health) return [];
  const listed = health.providers;
  if (listed) return PREFERENCE.filter((name) => listed[name]?.configured);
  return health.real_model_configured ? ["groq"] : [];
}

export function modelsOf(
  health: Health | null,
  provider: RealProvider,
): string[] {
  const listed = health?.providers?.[provider];
  if (listed) return listed.models;
  return provider === "groq" ? (health?.models ?? []) : [];
}

export function quotaOf(
  health: Health | null,
  provider: RealProvider,
): Quota | null {
  const listed = health?.providers?.[provider];
  if (listed) return listed.quota;
  return provider === "groq" ? (health?.quota ?? null) : null;
}

// "openai/gpt-oss-120b" is read as "gpt-oss-120b"; a Gemini model has no path to drop.
export const shortModelName = (name: string | undefined): string =>
  (name ?? "").split("/").pop() ?? "";

// What a run says while its provider's limits hold it back. Groq's wording is the free tier's; a
// run of any other source that gets this far (only a test makes a scripted run wait) keeps it.
export function limitCopy(source: Provider) {
  return source === "gemini"
    ? {
        pausedTitle: "Paused at the Gemini request limit",
        resume: "Resume once the request limit allows it.",
        waitingFor: "the Gemini request limit",
        waitingDetail:
          "A request limit holds the next request back. The run continues by itself.",
      }
    : {
        pausedTitle: "Paused for the Groq free tier",
        resume: "Resume once the free tier has refilled.",
        waitingFor: "the Groq free tier",
        waitingDetail:
          "The free tier limits how fast requests may go. The run continues by itself.",
      };
}

// Who ran and on what, for a badge or a tooltip: "Gemini · gemini-3.5-flash-lite".
export function modelLabel(provider: RealProvider, models: string[]): string {
  const names = models.map(shortModelName).filter(Boolean);
  return [providerName(provider), names.join(", ")].filter(Boolean).join(" · ");
}
