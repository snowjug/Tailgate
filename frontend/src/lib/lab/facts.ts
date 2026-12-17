import { modelsText, protocolTag } from "../evidence";
import { formatDuration, formatWhen, limitsText } from "../quota";
import type { Analysis, Manifest } from "../../types";

export type FactId =
  | "models"
  | "temperature"
  | "protocol"
  | "seeds"
  | "rounds"
  | "requests"
  | "discarded"
  | "created"
  | "completed"
  | "quota"
  | "waited"
  | "revision"
  | "prereg"
  | "guidance";

// A null value is shown as an amber TBD: the manifest does not say.
export interface Fact {
  id: FactId;
  label: string;
  value: string | null;
  tone?: "ok" | "warn";
}

const count = (value: number, word: string) =>
  `${value.toLocaleString("en-US")} ${word}${value === 1 ? "" : "s"}`;

export function factsOf(manifest: Manifest, analysis: Analysis | null): Fact[] {
  const { provenance, progress } = manifest;
  const seeds = analysis?.sequences.length
    ? analysis.sequences.map((sequence) => sequence.seed)
    : [manifest.request.seed];
  const facts: Fact[] = [
    { id: "models", label: "Models", value: modelsText(manifest.models) },
    {
      id: "temperature",
      label: "Temperature",
      value:
        manifest.temperature === undefined
          ? null
          : String(manifest.temperature),
    },
    { id: "protocol", label: "Protocol", value: protocolTag(manifest) },
    { id: "seeds", label: "Seeds", value: seeds.join(", ") },
    {
      id: "rounds",
      label: "Rounds",
      value:
        manifest.max_rounds && manifest.tests_per_round
          ? `up to ${count(manifest.max_rounds, "round")}, ${count(manifest.tests_per_round, "test")} each`
          : null,
    },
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
    {
      id: "completed",
      label: "Finished",
      value: manifest.completed_at ? formatWhen(manifest.completed_at) : null,
    },
    {
      id: "quota",
      label: "Free tier",
      value: limitsText(progress?.quota),
    },
    {
      id: "waited",
      label: "Waited for refills",
      value:
        progress?.waited_seconds === undefined
          ? null
          : formatDuration(progress.waited_seconds),
    },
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
