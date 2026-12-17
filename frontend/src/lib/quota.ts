import type { Quota } from "../types";

// Groq's free tier keeps 15 daily requests in reserve for the demo. Gemini has no reserve: the same
// margin is simply where a whole run (6 to 9 requests) may no longer fit under the daily cap.
export const QUOTA_RESERVE = 15;

const number = (value: number) => Math.round(value).toLocaleString("en-US");

// Python writes microseconds; not every JavaScript engine parses more than milliseconds.
const parse = (value: string) => new Date(value.replace(/(\.\d{3})\d+/, "$1"));

const WHEN = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Always UTC, so a screenshot or a test reads the same everywhere.
export function formatWhen(value: string | number): string {
  const date =
    typeof value === "number" ? new Date(value * 1000) : parse(value);
  return Number.isNaN(date.getTime())
    ? "unknown time"
    : `${WHEN.format(date)} UTC`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours) return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
  if (minutes) return `${minutes} min`;
  return `${total} s`;
}

export function formatAgo(iso: string, now: number): string | null {
  const then = parse(iso).getTime();
  if (Number.isNaN(then)) return null;
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  return seconds < 10 ? "just now" : `${formatDuration(seconds)} ago`;
}

export function limitsText(quota: Quota | null | undefined): string | null {
  if (!quota?.limit) return null;
  const perMinute = quota.tokens_per_minute
    ? `, ${number(quota.tokens_per_minute)} tokens per minute`
    : quota.per_minute
      ? `, ${number(quota.per_minute)} requests per minute`
      : "";
  return `${number(quota.limit)} requests per day${perMinute}`;
}

// Gemini sends no limit headers: its numbers are the caps this app sets and counts itself.
const ownCap = (quota: Quota) => (quota.provider ?? "groq") === "gemini";

export function quotaLine(quota: Quota | null | undefined): string | null {
  if (!quota) return null;
  return ownCap(quota)
    ? `Gemini daily cap: ${number(quota.remaining)} of ${number(quota.limit)} requests left`
    : `Groq free tier: about ${number(quota.remaining)} of ${number(quota.limit)} requests left today`;
}

export function quotaDetail(quota: Quota | null | undefined): string | null {
  if (!quota) return null;
  const limits = limitsText(quota);
  return ownCap(quota)
    ? `The cap this app sets for itself over the last 24 hours, not Google's quota, as of ${formatWhen(quota.as_of)}${limits ? `. Limits: ${limits}` : ""}.`
    : `An estimate from the last Groq response at ${formatWhen(quota.as_of)}${limits ? `. Limits: ${limits}` : ""}.`;
}

export function lowQuota(quota: Quota | null | undefined): boolean {
  return Boolean(quota) && (quota?.remaining ?? Infinity) <= QUOTA_RESERVE;
}

// Why a low count matters: the chip's tooltip, and what a screen reader says after its number.
export function lowQuotaCopy(quota: Quota): { title: string; speech: string } {
  const left = number(quota.remaining);
  return ownCap(quota)
    ? {
        title: `Only ${left} of ${number(quota.limit)} requests are left under this app's daily Gemini cap, and a run may pause when it is reached. The scripted agents need no requests.`,
        speech:
          "Only a few Gemini requests are left under this app's daily cap; a run may pause when it is reached.",
      }
    : {
        title: `About ${left} model requests remain, and the owner keeps a reserve for the demo. A real-model run may stop with a quota message. The scripted agents need no quota.`,
        speech:
          "Only a few model requests are left today; the owner keeps a reserve for the demo and a run may stop with a quota message.",
      };
}
