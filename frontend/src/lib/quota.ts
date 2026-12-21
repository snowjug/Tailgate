import type { Quota } from "../types";
import * as words from "../copy/system";
import { getView, type ViewMode } from "../copy/view";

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

// A person reads the time where they are, with no zone to decode.
function formatWhenLocal(value: string | number): string {
  const date =
    typeof value === "number" ? new Date(value * 1000) : parse(value);
  return Number.isNaN(date.getTime())
    ? "an unknown time"
    : date.toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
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

export function limitsText(
  quota: Quota | null | undefined,
  view: ViewMode = getView(),
): string | null {
  if (!quota?.limit) return null;
  if (view === "plain")
    return `${number(quota.limit)} requests a day${
      quota.per_minute ? `, ${number(quota.per_minute)} a minute` : ""
    }`;
  const perMinute = quota.tokens_per_minute
    ? `, ${number(quota.tokens_per_minute)} tokens per minute`
    : quota.per_minute
      ? `, ${number(quota.per_minute)} requests per minute`
      : "";
  return `${number(quota.limit)} requests per day${perMinute}`;
}

// Gemini sends no limit headers: its numbers are the caps this app sets and counts itself.
const ownCap = (quota: Quota) => (quota.provider ?? "groq") === "gemini";

export function quotaLine(
  quota: Quota | null | undefined,
  view: ViewMode = getView(),
): string | null {
  return quota ? words.quotaLine(view, quota) : null;
}

export function quotaDetail(
  quota: Quota | null | undefined,
  view: ViewMode = getView(),
): string | null {
  if (!quota) return null;
  if (view === "plain") {
    const plainLimits = limitsText(quota, view);
    return `The shared allowance of AI requests over the last 24 hours, as of ${formatWhenLocal(quota.as_of)}${plainLimits ? `. The limits are ${plainLimits}` : ""}.`;
  }
  const limits = limitsText(quota);
  return ownCap(quota)
    ? `The cap this app sets for itself over the last 24 hours, not Google's quota, as of ${formatWhen(quota.as_of)}${limits ? `. Limits: ${limits}` : ""}.`
    : `An estimate from the last Groq response at ${formatWhen(quota.as_of)}${limits ? `. Limits: ${limits}` : ""}.`;
}

export function lowQuota(quota: Quota | null | undefined): boolean {
  return Boolean(quota) && (quota?.remaining ?? Infinity) <= QUOTA_RESERVE;
}

// Why a low count matters: the chip's tooltip, and what a screen reader says after its number.
export const lowQuotaCopy = (
  quota: Quota,
  view: ViewMode = getView(),
): { title: string; speech: string } => words.lowQuotaWords(view, quota);
