import { memoryLamp } from "./memoryModes";
import { configuredProviders, modelLabel, modelsOf } from "./providers";
import type { Connection, Health } from "../types";

// Which world the page is in, said in the same words on every screen: LIVE (this server runs the
// agents now), REPLAY (the Pages build: recorded runs, nothing runs), or why it is neither.
export type WorldKind = "live" | "replay" | "offline" | "checking";

export interface World {
  kind: WorldKind;
  word: string;
  // What it means, for the tooltip and the accessible name.
  sentence: string;
}

export function worldOf(
  connection: Connection,
  health: Health | null,
  liveUrl: string,
): World {
  if (connection === "static")
    return {
      kind: "replay",
      word: "REPLAY",
      sentence: liveUrl
        ? "An offline replay of recorded runs and the published benchmarks: nothing runs here and no model is called. The live site runs a real model with memory."
        : "An offline replay of recorded runs and the published benchmarks: nothing runs here and no model is called.",
    };
  if (connection === "offline")
    return {
      kind: "offline",
      word: "OFFLINE",
      sentence:
        "The backend cannot be reached, so nothing runs now. Recordings still play.",
    };
  if (connection === "checking" || health === null)
    return {
      kind: "checking",
      word: "CONNECTING",
      sentence: "Asking the backend what it can do.",
    };
  const real = configuredProviders(health)[0] ?? null;
  const model = real
    ? `Real model: ${modelLabel(real, modelsOf(health, real).slice(0, 1))}.`
    : "No model key here: the agents are scripted.";
  return {
    kind: "live",
    word: "LIVE",
    sentence: `This server runs the agents now. ${model} Memory: ${memoryLamp(health)}.`,
  };
}
