import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api";
import { digestOf } from "../../testing/manifests";
import { summarise, verifyFiles } from "./verify";

const bodies: Record<string, string> = {
  "a.json": '{"a":1}',
  "b.json": '{"b":2}',
  "c.json": '{"c":3}',
};
const manifest = Object.fromEntries(
  Object.entries(bodies).map(([name, body]) => [name, digestOf(body)]),
);
const bytes = (body: string) => new TextEncoder().encode(body).buffer;
const serve = (served: Record<string, string> = bodies) =>
  vi.fn(async (name: string) => {
    if (!(name in served)) throw new ApiError(404, "Record not found");
    return bytes(served[name]) as ArrayBuffer;
  });

describe("verifyFiles", () => {
  it("passes when every record hashes to what the manifest recorded", async () => {
    const results = await verifyFiles(manifest, serve());
    expect(results.map((result) => result.outcome)).toEqual(["ok", "ok", "ok"]);
    expect(summarise(3, results)).toEqual({ total: 3, matched: 3, ok: true });
  });

  it("fails a record whose bytes were changed, and says which one", async () => {
    const results = await verifyFiles(
      manifest,
      serve({ ...bodies, "b.json": '{"b":3}' }),
    );
    const bad = results.filter((result) => result.outcome !== "ok");
    expect(bad).toEqual([
      expect.objectContaining({
        name: "b.json",
        outcome: "mismatch",
        expected: manifest["b.json"],
        actual: digestOf('{"b":3}'),
      }),
    ]);
    expect(summarise(3, results).ok).toBe(false);
  });

  it("fails a record the server does not have, or cannot deliver, instead of skipping it", async () => {
    const { "c.json": gone, ...rest } = bodies;
    expect(gone).toBeDefined();
    const missing = await verifyFiles(manifest, serve(rest));
    expect(missing.find((r) => r.name === "c.json")?.outcome).toBe("missing");

    const down = await verifyFiles(manifest, async () => {
      throw new ApiError(0, "The backend did not answer.");
    });
    expect(down.every((result) => result.outcome === "failed")).toBe(true);
    expect(summarise(3, down)).toEqual({ total: 3, matched: 0, ok: false });
  });

  it("compares hex digests without caring about case", async () => {
    const upper = Object.fromEntries(
      Object.entries(manifest).map(([name, hash]) => [
        name,
        hash.toUpperCase(),
      ]),
    );
    const results = await verifyFiles(upper, serve());
    expect(results.every((result) => result.outcome === "ok")).toBe(true);
  });

  it("reports progress as each record is checked, in file order", async () => {
    const seen: number[] = [];
    await verifyFiles(manifest, serve(), (progress) => {
      seen.push(progress.done);
      expect(progress.total).toBe(3);
    });
    expect(seen).toEqual([1, 2, 3]);
  });

  it("never calls an empty manifest verified", async () => {
    expect(summarise(0, await verifyFiles({}, serve()))).toEqual({
      total: 0,
      matched: 0,
      ok: false,
    });
  });
});
