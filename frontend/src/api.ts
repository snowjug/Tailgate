import { STATIC, publicUrl } from "./static";
import { accessHeaders } from "./lib/access";
import type {
  BankResponse,
  BenchmarkEntry,
  CaseAnalysis,
  Decision,
  Evidence,
  Experience,
  Health,
  Pair,
  Provider,
  RunRecord,
  Verification,
} from "./types";

// `code` and `retryAfter` come from the server's one error shape, {detail, code, retry_after}: a
// refusal always has a stable code the interface words itself, and says when to try again.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string = "",
    readonly retryAfter: number | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function codeOf(body: unknown): string {
  return body && typeof body === "object" && "code" in body
    ? String(body.code)
    : "";
}

export function retryOf(body: unknown): number | null {
  return body &&
    typeof body === "object" &&
    "retry_after" in body &&
    typeof body.retry_after === "number"
    ? body.retry_after
    : null;
}

// What an error response says, in the server's shape (the status alone when it sent no JSON).
export async function failure(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  return new ApiError(
    response.status,
    detailOf(body, response.status),
    codeOf(body),
    retryOf(body),
  );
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
      headers: {
        "Content-Type": "application/json",
        ...accessHeaders(),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, "The backend did not answer.");
  }
  if (!response.ok) throw await failure(response);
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
  if (!response.ok) throw await failure(response);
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
  // A run of the visitor's own case starts from its stored analysis, the answers given and the
  // assumptions chosen: the server takes the world, the tests and the provider from the analysis, so
  // only these are sent (the assumptions only when there are some).
  createRun: (decision: Decision) =>
    decision.case
      ? request<RunRecord>(
          `/cases/${encodeURIComponent(decision.case.analysis_id)}/runs`,
          {
            method: "POST",
            body: JSON.stringify({
              answers: decision.case.answers,
              memory: decision.memory,
              ...(decision.case.assumptions
                ? { assumptions: decision.case.assumptions }
                : {}),
            }),
          },
        )
      : request<RunRecord>("/runs", {
          method: "POST",
          body: JSON.stringify(decision),
        }),
  // The same decision twice, Memory OFF and Memory ON, admitted together.
  createPair: (decision: Decision) =>
    decision.case
      ? request<Pair>(
          `/cases/${encodeURIComponent(decision.case.analysis_id)}/pairs`,
          {
            method: "POST",
            body: JSON.stringify({
              answers: decision.case.answers,
              ...(decision.case.assumptions
                ? { assumptions: decision.case.assumptions }
                : {}),
            }),
          },
        )
      : request<Pair>("/pairs", {
          method: "POST",
          body: JSON.stringify(decision),
        }),
  // Reads a visitor's own case once. The analysis is kept on the server for an hour, for this visit.
  analyzeCase: (text: string, provider: Provider) =>
    request<CaseAnalysis>("/cases/analyze", {
      method: "POST",
      body: JSON.stringify({ text, provider }),
    }),
  // Continues an interrupted run (a limit pause or a restart) from its saved record.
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
  // `own` is the visitor's own bank (public mode); the default is the shared one.
  bank: (scope: "curated" | "own" = "curated") =>
    request<BankResponse>(
      scope === "own" ? "/memory/bank?scope=own" : "/memory/bank",
    ),
  evidence: () => (STATIC ? staticEvidence() : request<Evidence>("/evidence")),
  evidenceFileUrl: evidencePath,
  evidenceFile: (id: string, name: string, signal?: AbortSignal) =>
    requestBytes(evidencePath(id, name), signal),
  verifyEvidence: (id: string) =>
    request<Verification>(`/evidence/${encodeURIComponent(id)}/verify`),
};
