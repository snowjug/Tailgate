import type {
  Benchmark,
  Decision,
  Experience,
  Health,
  RunRecord,
} from "./types";

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const detail =
      body && typeof body === "object" && "detail" in body
        ? String(body.detail)
        : `Request failed (${response.status})`;
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export const api = {
  health: () => request<Health>("/health"),
  run: (id: string) => request<RunRecord>(`/runs/${encodeURIComponent(id)}`),
  createRun: (decision: Decision) =>
    request<RunRecord>("/runs", {
      method: "POST",
      body: JSON.stringify(decision),
    }),
  memory: (query: string) =>
    request<{ available: boolean; experiences: Experience[]; reason?: string }>(
      `/memory?query=${encodeURIComponent(query)}`,
    ),
  benchmark: (id: string) =>
    request<Benchmark>(`/benchmark/${encodeURIComponent(id)}`),
  createBenchmark: (provider: string) =>
    request<Benchmark>("/benchmark", {
      method: "POST",
      body: JSON.stringify({ provider, repetitions: 5, seed: 42 }),
    }),
};
