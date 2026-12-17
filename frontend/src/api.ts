import { STATIC, publicUrl } from "./static";
import type {
  BankResponse,
  BenchmarkEntry,
  Decision,
  Evidence,
  Experience,
  Health,
  RunRecord,
  Verification,
} from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// FastAPI answers validation errors with a list of {loc, msg}; everything else is a string.
export function detailOf(body: unknown, status: number): string {
  const fallback = `Request failed (${status})`;
  if (!body || typeof body !== "object" || !("detail" in body)) return fallback;
  const { detail } = body;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return (
      detail
        .map((item: unknown) => {
          if (!item || typeof item !== "object" || !("msg" in item)) return "";
          const loc =
            "loc" in item && Array.isArray(item.loc)
              ? item.loc.slice(1).join(".")
              : "";
          return `${loc ? `${loc}: ` : ""}${String(item.msg)}`;
        })
        .filter(Boolean)
        .join("; ") || fallback
    );
  return fallback;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(0, "The backend did not answer.");
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, detailOf(body, response.status));
  }
  return response.json() as Promise<T>;
}

// A raw record must reach the browser byte for byte: its SHA-256 is checked against the manifest.
async function requestBytes(
  url: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError(0, "The backend did not answer.");
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, detailOf(body, response.status));
  }
  return response.arrayBuffer();
}

// The static build has no /api/evidence: python -m tailgate.evidence --export-static wrote every
// benchmark's entry, as the server would list it, into evidence/index.json beside the page.
interface EvidenceIndex {
  generated_at: string;
  benchmarks: BenchmarkEntry[];
}

// What /api/evidence would have answered: the newest complete benchmark is the published one.
export function evidenceFrom(index: EvidenceIndex): Evidence {
  const newest = index.benchmarks
    .filter((entry) => entry.state === "complete" && entry.manifest)
    .sort((a, b) =>
      (b.manifest?.created_at ?? "").localeCompare(
        a.manifest?.created_at ?? "",
      ),
    )[0];
  return newest
    ? {
        available: true,
        benchmark: newest.manifest ?? undefined,
        benchmarks: index.benchmarks,
        running: null,
      }
    : {
        available: false,
        reason:
          "No validated real-model benchmark is published under results/.",
        benchmarks: index.benchmarks,
        running: null,
      };
}

async function staticEvidence(): Promise<Evidence> {
  let response: Response;
  try {
    response = await fetch(publicUrl("evidence/index.json"));
  } catch {
    throw new ApiError(0, "The evidence files did not load.");
  }
  if (!response.ok)
    throw new ApiError(response.status, `Request failed (${response.status})`);
  return evidenceFrom((await response.json()) as EvidenceIndex);
}

const evidencePath = (id: string, name: string) =>
  STATIC
    ? publicUrl(
        `evidence/${encodeURIComponent(id)}/${encodeURIComponent(name)}`,
      )
    : `/api/evidence/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}`;

export const api = {
  health: () => request<Health>("/health"),
  run: (id: string) => request<RunRecord>(`/runs/${encodeURIComponent(id)}`),
  createRun: (decision: Decision) =>
    request<RunRecord>("/runs", {
      method: "POST",
      body: JSON.stringify(decision),
    }),
  // Continues an interrupted run (a free-tier pause or a restart) from its saved record.
  resumeRun: (id: string) =>
    request<RunRecord>(`/runs/${encodeURIComponent(id)}/resume`, {
      method: "POST",
    }),
  memory: (query: string) =>
    request<{
      available: boolean;
      experiences: Experience[];
      reason?: string;
      bank_exists?: boolean;
    }>(`/memory?query=${encodeURIComponent(query)}`),
  bank: () => request<BankResponse>("/memory/bank"),
  evidence: () => (STATIC ? staticEvidence() : request<Evidence>("/evidence")),
  evidenceFileUrl: evidencePath,
  evidenceFile: (id: string, name: string, signal?: AbortSignal) =>
    requestBytes(evidencePath(id, name), signal),
  verifyEvidence: (id: string) =>
    request<Verification>(`/evidence/${encodeURIComponent(id)}/verify`),
};
