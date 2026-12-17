export type Provenance = "scripted" | "recorded" | "live" | "real";

// The honesty kind that matches a run's origin (how it reached the screen) and its source.
// A recording is never live, whoever played it.
export function provenanceOf(
  origin: "recorded" | "live",
  source: "scripted" | "groq",
): Provenance {
  if (origin === "recorded") return "recorded";
  return source === "groq" ? "real" : "scripted";
}

// Every badge a run needs: a replay of a real model's run is both a replay and a model's work.
export function provenancesOf(
  origin: "recorded" | "live",
  source: "scripted" | "groq",
): Provenance[] {
  const kind = provenanceOf(origin, source);
  return kind === "recorded" && source === "groq" ? [kind, "real"] : [kind];
}
