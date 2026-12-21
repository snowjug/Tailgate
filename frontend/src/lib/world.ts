import { worldWords } from "../copy/system";
import { getView, type ViewMode } from "../copy/view";
import { memoryLamp } from "./memoryModes";
import { configuredProviders, modelLabel, modelsOf } from "./providers";
import type { Connection, Health } from "../types";

// Which world the page is in, said in the same words on every screen: LIVE (this server runs the
// agents now), REPLAY (the Pages build: recorded runs, nothing runs), or why it is neither.
export type WorldKind = "live" | "replay" | "offline" | "checking";

export interface World {
  kind: WorldKind;
  word: string;
  // A few plain words beside the word on a wide screen ("the app is ready").
  note: string;
  // What it means, for the tooltip and the accessible name.
  sentence: string;
}

export function worldOf(
  connection: Connection,
  health: Health | null,
  liveUrl: string,
  view: ViewMode = getView(),
): World {
  if (connection === "static")
    return { kind: "replay", ...worldWords(view, "replay", { liveUrl }) };
  if (connection === "offline")
    return { kind: "offline", ...worldWords(view, "offline", {}) };
  if (connection === "checking" || health === null)
    return { kind: "checking", ...worldWords(view, "checking", {}) };
  const real = configuredProviders(health)[0] ?? null;
  return {
    kind: "live",
    ...worldWords(view, "live", {
      model: real ? modelLabel(real, modelsOf(health, real).slice(0, 1)) : null,
      memory: memoryLamp(health, view),
    }),
  };
}
