import type {
  BenchmarkEntry,
  EntryState,
  Evidence,
  Manifest,
  Running,
} from "../types";
import { PROVIDER_NAMES } from "./providers";

const NOT_REAL =
  "This record is not validated real-model evidence, so none of its numbers are shown.";

const REAL_PROVIDERS: readonly string[] = Object.keys(PROVIDER_NAMES);

// The server publishes only validated records. Checking again here means a scripted or mock
// record can never put a number on screen, whatever the server sends.
export function isRealEvidence(
  manifest: Manifest | null | undefined,
): manifest is Manifest {
  return (
    manifest !== null &&
    manifest !== undefined &&
    manifest.evidence === "real-model" &&
    REAL_PROVIDERS.includes(manifest.request?.provider)
  );
}

// Absent on v1, which was measured before protocol versions existed.
export const protocolTag = (manifest: Manifest) =>
  manifest.protocol_version ?? "v1";

export const shortModel = (models: string[]): string | null =>
  models[0]?.split("/").pop() ?? null;

export function modelsText(models: string[]): string | null {
  const [primary, ...fallbacks] = models;
  if (primary === undefined) return null;
  return fallbacks.length
    ? `${primary} (primary), ${fallbacks.join(", ")} (fallback)`
    : primary;
}

function guard(entry: BenchmarkEntry): BenchmarkEntry {
  if (entry.state === "invalid")
    return { ...entry, manifest: null, analysis: null };
  return isRealEvidence(entry.manifest)
    ? entry
    : {
        id: entry.id,
        state: "invalid",
        reason: NOT_REAL,
        manifest: null,
        analysis: null,
      };
}

const created = (entry: BenchmarkEntry) => entry.manifest?.created_at ?? "";

// Newest first; an invalid record has no date, so it goes last.
export function entriesOf(evidence: Evidence | null): BenchmarkEntry[] {
  return (evidence?.benchmarks ?? [])
    .map(guard)
    .sort((a, b) => created(b).localeCompare(created(a)));
}

// The newest benchmark that finished, else whatever is newest.
export function defaultChoice(entries: BenchmarkEntry[]): string | null {
  return (
    (entries.find((entry) => entry.state === "complete") ?? entries[0])?.id ??
    null
  );
}

export interface Chip {
  id: string;
  state: EntryState;
  tag: string | null;
  model: string | null;
  pairs: number | null;
  target: number | null;
  reason: string | null;
  live: Running | null;
}

export function chipOf(entry: BenchmarkEntry, running: Running | null): Chip {
  const { manifest, analysis } = entry;
  return {
    id: entry.id,
    state: entry.state,
    tag: manifest ? protocolTag(manifest) : null,
    model: manifest ? shortModel(manifest.models) : null,
    pairs: analysis?.pairs ?? manifest?.pairs.length ?? null,
    target: analysis?.target ?? manifest?.request.repetitions ?? null,
    reason: entry.reason,
    live: running?.id === entry.id ? running : null,
  };
}

// Anything but a finished, validated benchmark is labelled incomplete wherever its numbers appear.
export const isIncomplete = (state: EntryState) =>
  state === "partial" || state === "incomplete";
