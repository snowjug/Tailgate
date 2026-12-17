import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256Fallback, sha256Hex } from "./sha256";

const reference = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const text = (value: string) => new TextEncoder().encode(value);

afterEach(() => vi.unstubAllGlobals());

describe("sha256Fallback", () => {
  it("matches the published test vectors", () => {
    expect(sha256Fallback(text(""))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(sha256Fallback(text("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(
      sha256Fallback(
        text("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
      ),
    ).toBe("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
  });

  it("agrees with the platform on lengths around every padding boundary", () => {
    for (const length of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 1000]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 31 + 7) % 256);
      expect(sha256Fallback(bytes), `${length} bytes`).toBe(reference(bytes));
    }
  });
});

describe("sha256Hex", () => {
  it("uses the browser's crypto when it has it", async () => {
    const bytes = text("record");
    expect(await sha256Hex(bytes.buffer as ArrayBuffer)).toBe(reference(bytes));
  });

  it("still works on a page without crypto.subtle, such as plain http on a LAN address", async () => {
    vi.stubGlobal("crypto", {});
    const bytes = text("record");
    expect(await sha256Hex(bytes.buffer as ArrayBuffer)).toBe(reference(bytes));
  });
});
