import type { Provider, RunEvent } from "../types";
import { isReal, modelLabel } from "./providers";

export type Provenance = "scripted" | "recorded" | "live" | "real";

// The honesty kind that matches a run's origin (how it reached the screen) and its source.
// A recording is never live, whoever played it.
export function provenanceOf(
  origin: "recorded" | "live",
  source: Provider,
): Provenance {
  if (origin === "recorded") return "recorded";
  return isReal(source) ? "real" : "scripted";
}

// Every badge a run needs: a replay of a real model's run is both a replay and a model's work.
export function provenancesOf(
  origin: "recorded" | "live",
  source: Provider,
): Provenance[] {
  const kind = provenanceOf(origin, source);
  return kind === "recorded" && isReal(source) ? [kind, "real"] : [kind];
}

// The models that actually answered, in the order they first did (a fallback may have stepped in),
// or the model the run started with while nothing has answered yet.
export function answeringModels(view: {
  model: string;
  events: RunEvent[];
}): string[] {
  const seen = new Set<string>();
  for (const event of view.events) {
    const { model } = event.data;
    if (
      event.kind !== "started" &&
      typeof model === "string" &&
      model !== "degraded"
    )
      seen.add(model);
  }
  return seen.size > 0 ? [...seen] : [view.model];
}

// The tooltip detail of the "Real model" badge: the provider and the model(s) behind the run.
export function realDetail(view: {
  source: Provider;
  model: string;
  events: RunEvent[];
}): string | undefined {
  return isReal(view.source)
    ? modelLabel(view.source, answeringModels(view))
    : undefined;
}
