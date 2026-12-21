import type { Health, MemoryMode } from "../types";
import * as words from "../copy/system";
import { getView, type ViewMode } from "../copy/view";
import { waitWords } from "./errors";

// The three ways to start a run on the Home: without memory, with it, or one of each side by side.
export type MemoryChoice = "off" | "on" | "both";

// Two real runs cost about 10 to 20 Gemini requests: the recorded real runs spent 5 to 10 each.
export const PAIR_COST = "about 10–20 requests";

// What Memory ON means on this server right now, in one line (GET /api/health `memory_mode`).
export const memoryLine = (
  mode: MemoryMode | undefined,
  view: ViewMode = getView(),
): string => words.memoryLine(view, mode);

// How long a visitor's own bank outlives its last use, where visitors have one.
export const bankKeptLine = (
  hours: number,
  view: ViewMode = getView(),
): string => words.bankKeptLine(view, hours);

// What the Vault is showing: the curated bank (read-only for a visitor), the owner's, or this
// server's, and what a visitor has of their own, which the Vault does not draw.
export const vaultScopeLine = (
  scope: "curated" | "owner" | null,
  visitor: { mode: MemoryMode; has_bank: boolean; lessons: number } | null,
  view: ViewMode = getView(),
): string => words.vaultScopeLine(view, scope, visitor);

// The Memory lamp: whether Hindsight is there and which memory a run reads.
export const memoryLamp = (
  health: Health | null,
  view: ViewMode = getView(),
): string => words.memoryLamp(view, health);

// The one short line under the Memory control, which changes with the choice.
export function memoryCaption(
  choice: MemoryChoice,
  health: Health | null,
  view: ViewMode = getView(),
): string {
  return words.memoryCaption(
    view,
    choice,
    memoryLine(health?.memory_mode, view),
  );
}

// Why "Both" cannot start now, or null when it can. A pair is two runs: it needs two of the
// visitor's runs, and the shared budget has to cover both (and keep the owner's reserve).
export function pairBlock(
  health: Health | null,
  launch: { real: boolean; remaining: number | null },
  view: ViewMode = getView(),
): string | null {
  if (!health) return null;
  const owner = health.access?.valid === true;
  const visitor = health.visitor;
  if (visitor && !owner) {
    const hour = launch.real ? visitor.real : visitor.scripted;
    const wait = (next: number | null) =>
      next === null ? null : waitWords(next);
    if (hour.hour_left < 2)
      return words.pairShort(
        view,
        hour.hour_left,
        "this hour",
        wait(hour.hour_next),
      );
    if (launch.real && visitor.real.day_left < 2)
      return words.pairShort(
        view,
        visitor.real.day_left,
        "in 24 hours",
        wait(visitor.real.day_next),
      );
  }
  if (!launch.real || launch.remaining === null) return null;
  const each = health.limits?.real_run_requests ?? 10;
  const reserve =
    health.public_mode && !owner
      ? (health.limits?.real_reserve_requests ?? 0)
      : 0;
  const need = 2 * each + reserve;
  if (launch.remaining >= need) return null;
  return words.pairBudget(view, launch.remaining, each, reserve);
}

// Where the text of a launch goes, said next to Launch on a public server. A recording sends
// nothing; a scripted run keeps the text on this server; a real run and Memory ON send it on.
export function privacyLine(
  health: Health | null,
  launch: { real: boolean; memory: boolean },
  view: ViewMode = getView(),
): string {
  if (!health?.public_mode) return "";
  return words.privacyLine(view, health.limits?.retention_days, launch);
}
