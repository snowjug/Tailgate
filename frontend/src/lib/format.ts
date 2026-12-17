// Small, pure formatters shared by the Vault. Times are shown in the viewer's own time zone.

export function formatLatency(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  return `${seconds >= 10 ? Math.round(seconds) : seconds.toFixed(1)} s`;
}

// How long a wait is, as a person says it: "40 s", "14 min", "2 h 5 min".
export function formatWait(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 120) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}

function parsed(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatClock(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  const date = parsed(iso);
  return date
    ? date.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZone,
      })
    : "";
}

export function formatTimeOfDay(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  return formatClock(iso, timeZone).slice(0, 5);
}

export function formatDate(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  const date = parsed(iso);
  return date
    ? date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone,
      })
    : "";
}

export function formatWhen(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  const date = formatDate(iso, timeZone);
  return date ? `${date}, ${formatClock(iso, timeZone).slice(0, 5)}` : "";
}

// Run ids are 32 hex characters; eight are enough to tell them apart on screen.
export function shortId(id: string, keep = 8): string {
  return id.length > keep ? id.slice(0, keep) : id;
}
