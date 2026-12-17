export type Provenance = "scripted" | "recorded" | "live" | "real";

// The honesty kind that matches a run's origin (how it reached the screen) and its source.
export function provenanceOf(
  origin: "recorded" | "live",
  source: "scripted" | "groq",
): Provenance {
  if (source === "groq") return "real";
  return origin === "recorded" ? "recorded" : "scripted";
}
