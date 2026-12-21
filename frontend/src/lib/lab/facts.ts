import { FACTS } from "../../copy/lab";
import { fill } from "../../copy/template";
import { modelsText, protocolTag } from "../evidence";
import { formatDuration, formatWhen, limitsText } from "../quota";
import type { Analysis, Manifest } from "../../types";

export type FactId =
  | "tries"
  | "models"
  | "temperature"
  | "protocol"
  | "seeds"
  | "rounds"
  | "levers"
  | "requests"
  | "discarded"
  | "created"
  | "completed"
  | "quota"
  | "waited"
  | "revision"
  | "prereg"
  | "guidance";

// Every value is words. What the manifest does not say is "muted": plain and quiet, not a gap.
export interface Fact {
  id: FactId;
  label: string;
  value: string;
  tone?: "ok" | "warn" | "muted";
}

const NOT_RECORDED = "Not recorded";
const NOT_FINISHED = "Not finished yet";

const count = (value: number, word: string) =>
  `${value.toLocaleString("en-US")} ${word}${value === 1 ? "" : "s"}`;

function said(
  id: FactId,
  label: string,
  value: string | null,
  otherwise = NOT_RECORDED,
): Fact {
  return value === null
    ? { id, label, value: otherwise, tone: "muted" }
    : { id, label, value };
}

// "fresh_tests" is read as "fresh tests".
const leversFact = (levers: string[]): Fact => ({
  id: "levers",
  label: "Levers",
  value: levers.length
    ? levers.map((lever) => lever.replace(/_/g, " ")).join(", ")
    : "none",
});

export function factsOf(manifest: Manifest, analysis: Analysis | null): Fact[] {
  const { provenance, progress } = manifest;
  const seeds = analysis?.sequences.length
    ? analysis.sequences.map((sequence) => sequence.seed)
    : [manifest.request.seed];
  const facts: Fact[] = [
    said("models", "Models", modelsText(manifest.models)),
    said(
      "temperature",
      "Temperature",
      manifest.temperature === undefined ? null : String(manifest.temperature),
    ),
    { id: "protocol", label: "Protocol", value: protocolTag(manifest) },
    { id: "seeds", label: "Seeds", value: seeds.join(", ") },
    said(
      "rounds",
      "Rounds",
      manifest.max_rounds && manifest.tests_per_round
        ? `up to ${count(manifest.max_rounds, "round")}, ${count(manifest.tests_per_round, "test")} each`
        : null,
    ),
    ...(manifest.levers ? [leversFact(manifest.levers)] : []),
    {
      id: "requests",
      label: "Requests used",
      value: manifest.requests_used.toLocaleString("en-US"),
    },
    {
      id: "discarded",
      label: "Attempts discarded",
      value: manifest.discarded.length.toLocaleString("en-US"),
    },
    {
      id: "created",
      label: "Started",
      value: formatWhen(manifest.created_at),
    },
    said(
      "completed",
      "Finished",
      manifest.completed_at ? formatWhen(manifest.completed_at) : null,
      manifest.status === "completed" ? NOT_RECORDED : NOT_FINISHED,
    ),
    said("quota", "Request limits", limitsText(progress?.quota)),
    said(
      "waited",
      "Waited for refills",
      progress?.waited_seconds === undefined
        ? null
        : formatDuration(progress.waited_seconds),
    ),
  ];
  if (provenance) {
    facts.push(
      {
        id: "revision",
        label: "Git revision",
        value: `${provenance.git_revision.slice(0, 12)} · ${
          provenance.git_clean
            ? "clean tree"
            : `${count(provenance.dirty_paths.length, "changed file")}`
        }`,
        tone: provenance.git_clean ? "ok" : "warn",
      },
      {
        id: "prereg",
        label: "Pre-registration",
        value: provenance.preregistration_sha256.slice(0, 12),
      },
    );
  }
  if (manifest.nemesis_guidance)
    facts.push({
      id: "guidance",
      label: "Nemesis guidance",
      value: manifest.nemesis_guidance,
    });
  return facts;
}

const LOCAL = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// The Plain view tells the time on the visitor's own clock and does not name a zone.
function localWhen(value: string): string {
  const date = new Date(value.replace(/(\.\d{3})\d+/, "$1"));
  return Number.isNaN(date.getTime()) ? "unknown time" : LOCAL.format(date);
}

// The facts the Plain Data drawer shows in the open: what a stranger can read. The model, the
// settings, the seeds and the hashes are in factsOf, which the drawer keeps in its technical details.
export function plainFactsOf(
  manifest: Manifest,
  analysis: Analysis | null,
): Fact[] {
  const { progress } = manifest;
  const pairs = analysis?.pairs ?? manifest.pairs.length;
  const target = analysis?.target ?? manifest.request.repetitions;
  return [
    {
      id: "tries",
      label: FACTS.tries.label,
      value: fill(FACTS.tries.value, { pairs, target }),
    },
    said(
      "rounds",
      FACTS.rounds.label,
      manifest.max_rounds && manifest.tests_per_round
        ? fill(FACTS.rounds.value, {
            rounds: manifest.max_rounds,
            tests: manifest.tests_per_round,
          })
        : null,
      FACTS.notRecorded,
    ),
    {
      id: "requests",
      label: FACTS.requests.label,
      value: manifest.requests_used.toLocaleString("en-US"),
    },
    {
      id: "discarded",
      label: FACTS.discarded.label,
      value: manifest.discarded.length.toLocaleString("en-US"),
    },
    {
      id: "created",
      label: FACTS.created.label,
      value: localWhen(manifest.created_at),
    },
    said(
      "completed",
      FACTS.completed.label,
      manifest.completed_at ? localWhen(manifest.completed_at) : null,
      manifest.status === "completed" ? FACTS.notRecorded : FACTS.notFinished,
    ),
    said(
      "waited",
      FACTS.waited.label,
      progress?.waited_seconds === undefined
        ? null
        : formatDuration(progress.waited_seconds),
      FACTS.notRecorded,
    ),
  ];
}
