import type { Health, MemoryMode } from "../types";
import { waitWords } from "./errors";

// The three ways to start a run on the Home: without memory, with it, or one of each side by side.
export type MemoryChoice = "off" | "on" | "both";

// Two real runs cost about 10 to 20 Gemini requests: the recorded real runs spent 5 to 10 each.
export const PAIR_COST = "about 10–20 requests";

// What Memory ON means on this server right now, in one line (GET /api/health `memory_mode`).
export function memoryLine(mode: MemoryMode | undefined): string {
  switch (mode) {
    case "per-visitor":
      return "Recalls verified lessons before round 1 (curated, read-only, plus your own) and stores new ones the Verifier proved in your own bank.";
    case "curated-readonly":
      return "Recalls the curated verified lessons (read-only) before round 1. Nothing you run is stored on this site.";
    case "off":
      return "";
    default:
      // "curated-write", and a server that predates `memory_mode`: the memory of this server.
      return "Recalls verified lessons before round 1 and stores new ones the Verifier proved.";
  }
}

// How long a visitor's own bank outlives its last use, where visitors have one.
export const bankKeptLine = (hours: number): string =>
  `Your own bank is deleted after ${hours} hours without use.`;

// What the Vault is showing: the curated bank (read-only for a visitor), the owner's, or this
// server's, and what a visitor has of their own, which the Vault does not draw.
export function vaultScopeLine(
  scope: "curated" | "owner" | null,
  visitor: { mode: MemoryMode; has_bank: boolean; lessons: number } | null,
): string {
  if (scope === "owner")
    return "Showing this server's bank. Your runs write to it.";
  if (scope !== "curated") return "Showing this server's bank.";
  if (!visitor || visitor.mode !== "per-visitor")
    return "Showing the curated bank, read-only. Nothing you run is stored here.";
  return visitor.has_bank
    ? `Showing the curated bank, read-only. Your own bank holds ${visitor.lessons} lesson${visitor.lessons === 1 ? "" : "s"} and is not drawn here.`
    : "Showing the curated bank, read-only. You have no bank of your own yet.";
}

// The Memory lamp: whether Hindsight is there and which memory a run reads.
export function memoryLamp(health: Health | null): string {
  if (!health?.memory_configured) return "no Hindsight key";
  switch (health.memory_mode) {
    case "per-visitor":
      return "Hindsight is ready: the curated bank (read-only) and your own";
    case "curated-readonly":
      return "Hindsight is ready: the curated bank, read-only";
    default:
      return "Hindsight is ready";
  }
}

// The one short line under the Memory control, which changes with the choice.
export function memoryCaption(
  choice: MemoryChoice,
  health: Health | null,
): string {
  if (choice === "off")
    return "Starts blank. Nothing is recalled and nothing is stored.";
  if (choice === "on") return memoryLine(health?.memory_mode);
  return "The same decision twice, Memory OFF and ON, side by side. One pair of runs, not a benchmark.";
}

// Why "Both" cannot start now, or null when it can. A pair is two runs: it needs two of the
// visitor's runs, and the shared budget has to cover both (and keep the owner's reserve).
export function pairBlock(
  health: Health | null,
  launch: { real: boolean; remaining: number | null },
): string | null {
  if (!health) return null;
  const owner = health.access?.valid === true;
  const visitor = health.visitor;
  if (visitor && !owner) {
    const hour = launch.real ? visitor.real : visitor.scripted;
    const short = (left: number, next: number | null, window: string) =>
      `Both needs two runs and you have ${left} left ${window}.${next === null ? "" : ` The next slot opens in ${waitWords(next)}.`}`;
    if (hour.hour_left < 2)
      return short(hour.hour_left, hour.hour_next, "this hour");
    if (launch.real && visitor.real.day_left < 2)
      return short(visitor.real.day_left, visitor.real.day_next, "in 24 hours");
  }
  if (!launch.real || launch.remaining === null) return null;
  const each = health.limits?.real_run_requests ?? 10;
  const reserve =
    health.public_mode && !owner
      ? (health.limits?.real_reserve_requests ?? 0)
      : 0;
  const need = 2 * each + reserve;
  if (launch.remaining >= need) return null;
  return `The real-model budget cannot cover two runs now: ${Math.round(launch.remaining)} requests are left and a pair needs about ${2 * each}${reserve ? `, with ${reserve} kept for the owner` : ""}.`;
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
