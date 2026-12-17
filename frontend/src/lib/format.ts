// Small, pure formatters shared by the Vault. Times are shown in the viewer's own time zone.

export function formatLatency(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  return `${seconds >= 10 ? Math.round(seconds) : seconds.toFixed(1)} s`;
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
