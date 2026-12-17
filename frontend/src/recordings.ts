import type { RunRecord } from "./types";

export type Recording = "scripted" | "real";

// The real-model run is committed only once it has been recorded (`python -m tailgate.story
// --provider groq --out results/story-real`). Until then the glob matches nothing, the build
// still passes and the app offers no such button. Each record is a lazy chunk of its own.
const real = import.meta.glob<RunRecord>("../../results/story-real/*.json", {
  import: "default",
});
const REAL_FILES = ["ecommerce", "ticketing"].map(
  (domain) => `../../results/story-real/${domain}.json`,
);

export const hasRealRecording = REAL_FILES.every((file) => file in real);

export async function loadRecording(kind: Recording): Promise<RunRecord[]> {
  if (kind === "scripted") {
    const { recordedStory } = await import("./replay");
    return recordedStory();
  }
  if (!hasRealRecording) throw new Error("No real-model run is recorded.");
  return Promise.all(
    REAL_FILES.map(async (file) => structuredClone(await real[file]())),
  );
}
