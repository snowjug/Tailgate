import type { Health, MemoryMode } from "../types";

// What Memory ON means on this server right now, in one line (GET /api/health `memory_mode`).
export function memoryLine(
  mode: MemoryMode | undefined,
  idleHours = 24,
): string {
  switch (mode) {
    case "per-visitor":
      return `Recalls the curated lessons (read-only) and your own bank, which is deleted after ${idleHours} hours without use.`;
    case "curated-readonly":
      return "Recalls the curated lessons (read-only). Nothing you run is stored on this site.";
    case "curated-write":
      return "Recalls this server's verified lessons and stores the ones the Verifier proves.";
    default:
      return "";
  }
}

// Where the text of a launch goes, said next to Launch on a public server. A recording sends
// nothing; a scripted run keeps the text on this server; a real run and Memory ON send it on.
export function privacyLine(
  health: Health | null,
  launch: { real: boolean; memory: boolean },
): string {
  if (!health?.public_mode) return "";
  const days = health.limits?.retention_days;
  const kept = days ? `kept ${days} days` : "kept for a while";
  const sent = [
    launch.real ? "Google Gemini" : "",
    launch.memory ? "Hindsight" : "",
  ].filter(Boolean);
  return sent.length
    ? `Your text is sent to ${sent.join(" and ")} and ${kept}.`
    : `Your text stays on this server and is ${kept}.`;
}
