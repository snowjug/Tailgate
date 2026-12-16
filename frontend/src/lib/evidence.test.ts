import { describe, expect, it } from "vitest";
import {
  available,
  manifest,
  running,
  unavailable,
} from "../testing/manifests";
import {
  classifyEvidence,
  describeRunning,
  evidenceFacts,
  isRealEvidence,
  modelsText,
} from "./evidence";

describe("evidenceFacts", () => {
  const facts = evidenceFacts(manifest());

  it("puts everything needed to judge the numbers in one honest sentence", () => {
    expect(facts.sentence).toBe(
      "openai/gpt-oss-120b (primary), openai/gpt-oss-20b (fallback) on the Groq free tier (100 requests per day, 8,000 tokens per minute), 5 paired repetitions (1 infrastructure retry recorded), up to 3 rounds with 2 tests per round.",
    );
    expect(facts.sample).toBe("Small sample: indicative, not conclusive.");
    expect(facts.folder).toBe("results/groq-0123456789abcdef0123456789abcdef/");
  });

  it("counts repetitions from the pairs that were measured, not from the request", () => {
    const partial = evidenceFacts(
      manifest({
        pairs: manifest().pairs.slice(0, 3),
        discarded: [],
      }),
    );
    expect(partial.repetitions).toBe(3);
    expect(partial.sentence).toContain(
      "3 paired repetitions (0 infrastructure retries recorded)",
    );
  });

  it("states the protocol in plain words from the manifest", () => {
    expect(facts.protocol).toEqual([
      "Both arms start from the unmodified baseline plan.",
      "Only Memory ON seeds memory (Memory ON arm only, e-commerce).",
      "Swarm narration and LLM reflection are off.",
      "A run stops once every catalog test has run and passed.",
      "Memory ON and OFF prompts differ only in the recalled-lessons section.",
      "The benchmark leaves 15 daily requests unused as a reserve.",
    ]);
  });

  it("does not claim a protocol switch is off when the manifest says it was on", () => {
    const swarm = evidenceFacts(
      manifest({ protocol: { swarm: true, reflect: false } }),
    );
    expect(swarm.protocol).toContain("Swarm narration is on.");
    expect(swarm.protocol).toContain("LLM reflection is off.");
  });

  it("leaves out limits and costs the manifest does not carry instead of inventing them", () => {
    const bare = evidenceFacts(
      manifest({
        progress: {},
        max_rounds: undefined,
        discarded: [],
        models: ["openai/gpt-oss-120b"],
      }),
    );
    expect(bare.limits).toBeNull();
    expect(bare.rounds).toBeNull();
    expect(bare.waited).toBeNull();
    expect(bare.sentence).toBe(
      "openai/gpt-oss-120b on the Groq free tier, 5 paired repetitions (0 infrastructure retries recorded).",
    );
  });

  it("reports the time spent waiting for the free tier and when it was measured (UTC)", () => {
    expect(facts.waited).toBe("waited 2 h 15 min for free-tier refills");
    expect(facts.measured).toBe("16 Dec 2026, 19:02 UTC");
    expect(facts.requests).toBe("87 model requests");
  });

  it("explains a TBD cell inside measured evidence, only when there is one", () => {
    expect(facts.gaps).toBe(
      "A cell that reads TBD has no value in at least one repetition, so no mean is claimed for it.",
    );
    const full = manifest();
    full.summary.on.cross_domain_transfer = { mean: 1, min: 1, max: 1 };
    expect(evidenceFacts(full).gaps).toBeNull();
  });

  it("lists one model plainly and several as primary and fallback", () => {
    expect(modelsText(["a"])).toBe("a");
    expect(modelsText(["a", "b", "c"])).toBe("a (primary), b, c (fallback)");
  });
});

describe("classifyEvidence", () => {
  it("shows validated real-model evidence", () => {
    const view = classifyEvidence(available());
    expect(view.kind).toBe("available");
  });

  it("keeps TBD and shows the server's reason when nothing is validated", () => {
    expect(classifyEvidence(unavailable())).toEqual({
      kind: "unavailable",
      reason: "No validated real-model benchmark is published under results/.",
    });
  });

  it.each([
    ["mock transport", { evidence: "mock-transport" }],
    ["scripted source", { evidence: "scripted" }],
    ["a still-running record", { status: "running" }],
    ["no measured pairs", { pairs: [] }],
    ["no model name", { models: [] }],
    [
      "a non-Groq provider",
      { request: { ...manifest().request, provider: "scripted" as const } },
    ],
  ])("refuses numbers from %s even if the server sent them", (_, change) => {
    const view = classifyEvidence(available(change));
    expect(view.kind).toBe("unavailable");
    expect(isRealEvidence(manifest(change))).toBe(false);
  });

  it("is unavailable while the status is unknown", () => {
    expect(classifyEvidence(null).kind).toBe("unavailable");
  });
});

describe("describeRunning", () => {
  const now = Date.parse("2026-12-16T17:55:22.624Z");

  it("reads like the progress line the owner asked for", () => {
    const view = describeRunning(running(), now);
    expect(view.summary).toBe(
      "Benchmark running: 2 of 5 repetitions measured, 49 model requests so far",
    );
    expect(view.saved).toBe("Last progress saved 2 min ago");
    expect(view.waiting).toBeNull();
    expect(view.paused).toBe(false);
    expect(view.folder).toBe("results/groq-ffcfecf0cc12480eb84dc225eb0179c9/");
  });

  it("passes the rate-limit explanation through verbatim", () => {
    const text =
      "waiting 1h2m3s for Groq quota (61 of 100 daily requests left, 15 kept in reserve)";
    expect(describeRunning(running({ waiting: text }), now).waiting).toBe(text);
    expect(describeRunning(running({ waiting: "  " }), now).waiting).toBeNull();
  });

  it("describes a paused benchmark as paused, not failed", () => {
    const view = describeRunning(running({ status: "paused" }), now);
    expect(view.title).toBe("Benchmark paused");
    expect(view.paused).toBe(true);
  });

  it("never reports more repetitions done than requested", () => {
    const view = describeRunning(
      running({ pairs_done: 9, repetitions: 5 }),
      now,
    );
    expect(view.done).toBe(5);
    expect(view.progress).toBe("5 of 5 repetitions measured");
  });

  it("singular request", () => {
    expect(describeRunning(running({ requests_used: 1 }), now).requests).toBe(
      "1 model request so far",
    );
  });
});
