import { ApiError } from "../../api";
import { sha256Hex } from "./sha256";

export type FileOutcome = "ok" | "mismatch" | "missing" | "failed";

export interface FileResult {
  name: string;
  expected: string;
  actual: string | null;
  outcome: FileOutcome;
}

export interface Progress {
  done: number;
  total: number;
  results: FileResult[];
}

export interface Summary {
  total: number;
  matched: number;
  ok: boolean;
}

export function summarise(total: number, results: FileResult[]): Summary {
  const matched = results.filter((result) => result.outcome === "ok").length;
  return { total, matched, ok: total > 0 && matched === total };
}

const CONCURRENCY = 4;

async function check(
  name: string,
  expected: string,
  load: (name: string) => Promise<ArrayBuffer>,
): Promise<FileResult> {
  try {
    const actual = await sha256Hex(await load(name));
    const outcome = actual === expected.toLowerCase() ? "ok" : "mismatch";
    return { name, expected, actual, outcome };
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 404;
    return {
      name,
      expected,
      actual: null,
      outcome: missing ? "missing" : "failed",
    };
  }
}

// Recomputes the SHA-256 of every raw record in the browser and compares it with the manifest.
// A record that cannot be fetched counts as a failure, never as a pass.
export async function verifyFiles(
  files: Record<string, string>,
  load: (name: string) => Promise<ArrayBuffer>,
  onProgress: (progress: Progress) => void = () => undefined,
): Promise<FileResult[]> {
  const names = Object.keys(files).sort();
  const results = new Map<string, FileResult>();
  let next = 0;
  async function worker() {
    while (next < names.length) {
      const name = names[next++];
      results.set(name, await check(name, files[name], load));
      onProgress({
        done: results.size,
        total: names.length,
        results: names.flatMap((key) => results.get(key) ?? []),
      });
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, names.length) }, worker),
  );
  return names.flatMap((key) => results.get(key) ?? []);
}
