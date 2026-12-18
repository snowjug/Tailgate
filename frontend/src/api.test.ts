import { afterEach, describe, expect, it, vi } from "vitest";
import { analysis, entry, partial } from "./testing/manifests";
import type { BenchmarkEntry } from "./types";

// The static build has no backend: the Lab reads evidence/index.json and the raw records beside
// the page. STATIC is fixed when the module loads, so each test loads a fresh copy of the API.
async function staticApi(base = "/Tailgate/") {
  vi.resetModules();
  vi.stubEnv("VITE_STATIC", "1");
  vi.stubEnv("BASE_URL", base);
  return import("./api");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

const index = (benchmarks: BenchmarkEntry[]) => ({
  generated_at: "2026-12-17T08:00:00+00:00",
  benchmarks,
});

describe("evidenceFrom", () => {
  it("publishes the newest complete benchmark, as the server does, and never a running one", async () => {
    const { evidenceFrom } = await staticApi();
    const older = entry();
    const newer = {
      ...entry(),
      id: "groq-newer",
      manifest: {
        ...entry().manifest!,
        id: "groq-newer",
        created_at: "2026-12-18T09:00:00+00:00",
      },
    };
    const evidence = evidenceFrom(index([older, partial(), newer]));
    expect(evidence.available).toBe(true);
    expect(evidence.benchmark?.id).toBe("groq-newer");
    expect(evidence.benchmarks).toHaveLength(3);
    expect(evidence.running).toBeNull();
  });

  it("says nothing is published when no benchmark is complete", async () => {
    const { evidenceFrom } = await staticApi();
    const evidence = evidenceFrom(index([partial()]));
    expect(evidence.available).toBe(false);
    expect(evidence.reason).toMatch(/No validated real-model benchmark/);
    expect(evidence.benchmarks).toHaveLength(1);
    expect(evidenceFrom(index([])).benchmarks).toEqual([]);
  });
});

describe("the static evidence layer", () => {
  it("reads index.json and the raw records from beside the page, under the base path", async () => {
    const { api } = await staticApi();
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => index([entry()]),
      arrayBuffer: async () => new TextEncoder().encode(url).buffer,
    }));
    vi.stubGlobal("fetch", fetchMock);

    const evidence = await api.evidence();
    expect(fetchMock).toHaveBeenLastCalledWith("/Tailgate/evidence/index.json");
    expect(evidence.benchmarks?.[0].analysis?.pairs).toBe(analysis().pairs);
    expect(evidence.running).toBeNull();

    expect(api.evidenceFileUrl("groq-abc", "0-off.json")).toBe(
      "/Tailgate/evidence/groq-abc/0-off.json",
    );
    await api.evidenceFile("groq-abc", "0-off.json");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/Tailgate/evidence/groq-abc/0-off.json",
      { signal: undefined },
    );
    expect(fetchMock.mock.calls.every(([url]) => !url.includes("/api/"))).toBe(
      true,
    );
  });

  it("reports an index that is missing as an error, never as an empty Lab", async () => {
    const { api } = await staticApi();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })),
    );
    await expect(api.evidence()).rejects.toMatchObject({ status: 404 });
  });
});

describe("the live evidence layer", () => {
  it("still talks to /api when the build is not static", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_STATIC", "");
    const { api } = await import("./api");
    expect(api.evidenceFileUrl("groq-abc", "0-off.json")).toBe(
      "/api/evidence/groq-abc/files/0-off.json",
    );
  });
});

describe("the server's error shape and the owner's access code", () => {
  async function liveApi() {
    vi.resetModules();
    vi.stubEnv("VITE_STATIC", "");
    return import("./api");
  }
  const refuse = (status: number, body: unknown) =>
    vi.fn(async () => ({ ok: false, status, json: async () => body }));

  it("keeps the code and the wait of a refusal, which the interface words itself", async () => {
    const { api, ApiError } = await liveApi();
    vi.stubGlobal(
      "fetch",
      refuse(429, {
        detail: "You have started 3 real-model runs",
        code: "real_hourly_limit",
        retry_after: 1800,
      }),
    );
    const error = await api.createRun({} as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 429,
      message: "You have started 3 real-model runs",
      code: "real_hourly_limit",
      retryAfter: 1800,
    });
  });

  it("copes with a server that sends no code, no wait or no JSON at all", async () => {
    const { api } = await liveApi();
    vi.stubGlobal("fetch", refuse(404, { detail: "Run not found" }));
    expect(await api.run("x").catch((e: unknown) => e)).toMatchObject({
      code: "",
      retryAfter: null,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 502,
        json: async () => Promise.reject(new Error("not json")),
      })),
    );
    expect(await api.run("x").catch((e: unknown) => e)).toMatchObject({
      status: 502,
      message: "Request failed (502)",
      code: "",
    });
  });

  it("sends the access code, once saved, with every request, and none before", async () => {
    window.localStorage.clear();
    const { api } = await liveApi();
    const { saveAccessCode } = await import("./lib/access");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }));
    vi.stubGlobal("fetch", fetchMock);
    await api.health();
    const first = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(first[1].headers).not.toHaveProperty("X-Tailgate-Access");
    saveAccessCode("  open sesame ");
    await api.health();
    const second = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(second[1].headers).toMatchObject({
      "X-Tailgate-Access": "open sesame",
      "Content-Type": "application/json",
    });
    saveAccessCode("");
    await api.health();
    const third = fetchMock.mock.calls[2] as unknown as [string, RequestInit];
    expect(third[1].headers).not.toHaveProperty("X-Tailgate-Access");
    window.localStorage.clear();
  });
});
