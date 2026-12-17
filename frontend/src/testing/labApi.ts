import { vi } from "vitest";
import type { Evidence } from "../types";
import { recordBody } from "./manifests";

export interface Api {
  evidence: Evidence | (() => Evidence);
  offline?: boolean;
  // File name to the body served instead of the real one.
  tamper?: Record<string, string>;
  gone?: string[];
  verify?: { status: number; body: unknown };
}

export const bytes = (text: string) => new TextEncoder().encode(text).buffer;

// A backend answering /api/evidence, its raw records and the server-side verification.
export function stubApi(api: Api) {
  const calls: { url: string; method: string }[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET" });
      if (api.offline) throw new TypeError("Failed to fetch");
      const json = (body: unknown, status = 200) => ({
        ok: status < 400,
        status,
        json: async () => body,
      });
      if (url === "/api/evidence")
        return json(
          typeof api.evidence === "function" ? api.evidence() : api.evidence,
        );
      const file = /^\/api\/evidence\/[^/]+\/files\/(.+)$/.exec(url);
      if (file) {
        const name = decodeURIComponent(file[1]);
        if (api.gone?.includes(name))
          return json({ detail: "Record not found" }, 404);
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () =>
            bytes(api.tamper?.[name] ?? recordBody(name)),
        };
      }
      if (/\/verify$/.test(url))
        return json(api.verify?.body ?? {}, api.verify?.status ?? 200);
      return json({ detail: "Not found" }, 404);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

export function reducedMotion(reduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("reduce"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}
