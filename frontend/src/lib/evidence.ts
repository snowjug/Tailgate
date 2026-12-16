import type { Evidence, Manifest, Running } from "../types";
import { formatAgo, formatDuration, formatWhen, limitsText } from "./quota";

export interface EvidenceFacts {
  sentence: string;
  models: string;
  repetitions: number;
  retries: number;
  limits: string | null;
  rounds: string | null;
  requests: string;
  waited: string | null;
  measured: string;
  folder: string;
  protocol: string[];
  sample: string;
  gaps: string | null;
}

export type EvidenceView =
  | { kind: "available"; manifest: Manifest; facts: EvidenceFacts }
  | { kind: "unavailable"; reason: string };

const SAMPLE = "Small sample: indicative, not conclusive.";
const GAPS =
  "A cell that reads TBD has no value in at least one repetition, so no mean is claimed for it.";

const count = (value: number, word: string, many = `${word}s`) =>
  `${value.toLocaleString("en-US")} ${value === 1 ? word : many}`;

// The server only returns validated records. Checking again here means a scripted or mock
// record can never put a number in the table, whatever the server sends.
export function isRealEvidence(
  manifest: Manifest | undefined,
): manifest is Manifest {
  return (
    manifest !== undefined &&
    manifest.evidence === "real-model" &&
    manifest.request?.provider === "groq" &&
    (manifest.status === undefined || manifest.status === "completed") &&
    Array.isArray(manifest.pairs) &&
    manifest.pairs.length > 0 &&
    Array.isArray(manifest.models) &&
    manifest.models.length > 0 &&
    Boolean(manifest.summary?.off) &&
    Boolean(manifest.summary?.on)
  );
}

export function modelsText(models: string[]): string {
  const [primary, ...fallbacks] = models;
  return fallbacks.length
    ? `${primary} (primary), ${fallbacks.join(", ")} (fallback)`
    : primary;
}

function protocolFacts(manifest: Manifest): string[] {
  const protocol = manifest.protocol ?? {};
  const facts = ["Both arms start from the unmodified baseline plan."];
  facts.push(
    protocol.seeding
      ? `Only Memory ON seeds memory (${protocol.seeding}).`
      : "Only Memory ON seeds memory.",
  );
  const switches = [
    ["Swarm narration", protocol.swarm],
    ["LLM reflection", protocol.reflect],
  ] as const;
  const off = switches
    .filter(([, value]) => value === false)
    .map(([name]) => name);
  const on = switches
    .filter(([, value]) => value === true)
    .map(([name]) => name);
  if (off.length)
    facts.push(`${off.join(" and ")} ${off.length > 1 ? "are" : "is"} off.`);
  if (on.length)
    facts.push(`${on.join(" and ")} ${on.length > 1 ? "are" : "is"} on.`);
  if (protocol.early_stop) facts.push(`A run stops ${protocol.early_stop}.`);
  facts.push(
    "Memory ON and OFF prompts differ only in the recalled-lessons section.",
  );
  if (protocol.reserve_requests)
    facts.push(
      `The benchmark leaves ${count(protocol.reserve_requests, "daily request")} unused as a reserve.`,
    );
  return facts;
}

function hasGaps(manifest: Manifest): boolean {
  return (["off", "on"] as const).some((arm) =>
    Object.values(manifest.summary?.[arm] ?? {}).some((cell) => cell === null),
  );
}

export function evidenceFacts(manifest: Manifest): EvidenceFacts {
  const waited = manifest.progress?.waited_seconds ?? 0;
  const models = modelsText(manifest.models);
  const repetitions = manifest.pairs.length;
  const retries = manifest.discarded?.length ?? 0;
  const limits = limitsText(manifest.progress?.quota);
  const rounds =
    manifest.max_rounds && manifest.tests_per_round
      ? `up to ${count(manifest.max_rounds, "round")} with ${count(manifest.tests_per_round, "test")} per round`
      : null;
  return {
    sentence: `${models} on the Groq free tier${limits ? ` (${limits})` : ""}, ${count(repetitions, "paired repetition")} (${count(retries, "infrastructure retry", "infrastructure retries")} recorded)${rounds ? `, ${rounds}` : ""}.`,
    models,
    repetitions,
    retries,
    limits,
    rounds,
    requests: count(manifest.requests_used ?? 0, "model request"),
    waited:
      waited > 0
        ? `waited ${formatDuration(waited)} for free-tier refills`
        : null,
    measured: formatWhen(manifest.completed_at ?? manifest.created_at),
    folder: `results/${manifest.id}/`,
    protocol: protocolFacts(manifest),
    sample: SAMPLE,
    gaps: hasGaps(manifest) ? GAPS : null,
  };
}

export function classifyEvidence(evidence: Evidence | null): EvidenceView {
  if (!evidence)
    return {
      kind: "unavailable",
      reason: "The evidence status has not been loaded.",
    };
  if (evidence.available) {
    return isRealEvidence(evidence.benchmark)
      ? {
          kind: "available",
          manifest: evidence.benchmark,
          facts: evidenceFacts(evidence.benchmark),
        }
      : {
          kind: "unavailable",
          reason:
            "The server sent a record that is not validated real-model evidence, so none of its numbers are shown.",
        };
  }
  return {
    kind: "unavailable",
    reason:
      evidence.reason || "No validated real-model benchmark is available.",
  };
}

export interface RunningView {
  paused: boolean;
  title: string;
  summary: string;
  progress: string;
  requests: string;
  waiting: string | null;
  saved: string | null;
  done: number;
  total: number;
  folder: string;
}

export function describeRunning(running: Running, now: number): RunningView {
  const paused = running.status === "paused";
  const total = Math.max(running.repetitions, 0);
  const done = Math.min(Math.max(running.pairs_done, 0), total);
  const progress = `${done} of ${total} repetitions measured`;
  const requests = `${count(running.requests_used, "model request")} so far`;
  const saved = formatAgo(running.updated_at, now);
  return {
    paused,
    title: paused ? "Benchmark paused" : "Benchmark running",
    summary: `${paused ? "Benchmark paused" : "Benchmark running"}: ${progress}, ${requests}`,
    progress,
    requests,
    waiting: running.waiting?.trim() ? running.waiting : null,
    saved: saved ? `Last progress saved ${saved}` : null,
    done,
    total,
    folder: `results/${running.id}/`,
  };
}
