import type {
  BankResponse,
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
  path: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { signal });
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

const evidencePath = (id: string, name: string) =>
  `/evidence/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}`;

export const api = {
  health: () => request<Health>("/health"),
  run: (id: string) => request<RunRecord>(`/runs/${encodeURIComponent(id)}`),
  createRun: (decision: Decision) =>
    request<RunRecord>("/runs", {
      method: "POST",
      body: JSON.stringify(decision),
    }),
  memory: (query: string) =>
    request<{
      available: boolean;
      experiences: Experience[];
      reason?: string;
      bank_exists?: boolean;
    }>(`/memory?query=${encodeURIComponent(query)}`),
  bank: () => request<BankResponse>("/memory/bank"),
  evidence: () => request<Evidence>("/evidence"),
  evidenceFileUrl: (id: string, name: string) =>
    `/api${evidencePath(id, name)}`,
  evidenceFile: (id: string, name: string, signal?: AbortSignal) =>
    requestBytes(evidencePath(id, name), signal),
  verifyEvidence: (id: string) =>
    request<Verification>(`/evidence/${encodeURIComponent(id)}/verify`),
};
