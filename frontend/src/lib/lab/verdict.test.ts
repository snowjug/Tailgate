import { describe, expect, it } from "vitest";
import { analysis, gemini, manifest, partial } from "../../testing/manifests";
import type { Arm, Manifest } from "../../types";
import { factsOf } from "./facts";
import {
  formatArm,
  formatP,
  formatSigned,
  formatValue,
  noValueWord,
  shortLabel,
} from "./metrics";
import { preregistrationTip, verdictSegments } from "./verdict";

describe("preregistrationTip", () => {
  const hash = "4176a2cb4f1e0123456789abcdef";

  it("claims a server check only where there is a server", () => {
    expect(preregistrationTip(hash, false)).toBe(
      "Pre-registered: the protocol was hashed before measuring (SHA-256 4176a2cb4f1e…), and the server checks it.",
    );
    const onPages = preregistrationTip(hash, true);
    expect(onPages).toBe(
      "Pre-registered: the protocol was hashed before measuring (SHA-256 4176a2cb4f1e…).",
    );
    expect(onPages).not.toMatch(/server/);
  });
});

describe("verdictSegments", () => {
  // Built when the file is collected, before a test puts the interface in a view: the Technical
  // wording these tests pin is asked for by name.
  const segments = verdictSegments(analysis().metrics, "technical");

  it("makes one pill per registered metric, in the server's order", () => {
    expect(segments.map((segment) => segment.key)).toEqual([
      "known_failure_modes",
      "failure_detection_rate",
      "repeated_failed_approaches",
      "valid_executable_tests",
      "regression_tests_passed",
      "rounds_required",
      "cross_domain_transfer",
    ]);
  });

  it("colours each pill by the outcome the server computed, and a metric that was not compared is muted, never amber", () => {
    expect(segments.map((segment) => [segment.outcome, segment.tone])).toEqual([
      ["worse", "rose"],
      ["worse", "rose"],
      ["equal", "slate"],
      ["better", "emerald"],
      ["equal", "slate"],
      ["unmeasurable", "muted"],
      ["better", "emerald"],
    ]);
    expect(segments[5].word).toBe("Not compared");
  });

  it("names the metric in each tooltip without recomputing anything", () => {
    expect(segments[0].title).toBe(
      "Known failure modes discovered: Memory ON was worse",
    );
    expect(segments[5].title).toBe("Rounds required: not compared");
  });

  it("pairs the two means as the server computed them, with bar shares of the larger one", () => {
    const rows = analysis().metrics;
    segments.forEach((segment, index) => {
      if (rows[index].key === "rounds_required") return;
      expect(segment.off.text).toBe(
        formatValue(rows[index].key, rows[index].off.mean),
      );
      expect(segment.on.text).toBe(
        formatValue(rows[index].key, rows[index].on.mean),
      );
    });
    // The larger arm is the whole bar; the other is its share of it.
    expect(segments[0].off.share).toBe(1);
    expect(segments[0].on.share).toBeCloseTo(
      (rows[0].on.mean ?? 0) / (rows[0].off.mean ?? 1),
    );
    // Both arms at 0 draw empty bars.
    expect(segments[2].off).toEqual({
      text: "0",
      share: 0,
      finished: "5 of 5 finished",
    });
  });

  it("says a metric that was not compared as how many repetitions finished, and draws no bar for it", () => {
    expect(segments[5].off).toEqual({
      text: "0 of 5 finished",
      share: null,
      finished: "0 of 5 finished",
    });
    // The tooltip keeps the median; the tile's own line is the count alone.
    expect(segments[5].on).toEqual({
      text: "3 of 5 finished, median 3",
      share: null,
      finished: "3 of 5 finished",
    });
    const [third] = verdictSegments(
      gemini().analysis!.metrics,
      "technical",
    ).slice(5);
    expect(third.off.text).toBe("4 of 5 finished, median 4.5");
    expect(third.on.text).toBe("4 of 5 finished, median 3");
  });
});

describe("formatting", () => {
  it("shows a repetition with no number as a dash and an undefined p-value in words, never a placeholder", () => {
    expect(formatValue("known_failure_modes", null)).toBe("—");
    expect(formatSigned("known_failure_modes", null)).toBe("—");
    expect(formatP(null)).toBe("undefined");
    expect(formatP(0.625)).toBe("0.625");
  });

  it("says what the dash means to a screen reader: only Rounds required did not finish", () => {
    expect(noValueWord("rounds_required")).toBe("did not finish");
    expect(noValueWord("known_failure_modes")).toBe("no value");
  });

  it("shows an arm as its mean, or, when a repetition did not finish, as how many did", () => {
    const arm = (values: (number | null)[], mean: number | null): Arm => ({
      values,
      mean,
      minimum: null,
      maximum: null,
    });
    expect(formatArm("known_failure_modes", arm([3, 4], 3.5))).toBe("3.5");
    expect(formatArm("failure_detection_rate", arm([0.8, 0.9], 0.85))).toBe(
      "85%",
    );
    expect(formatArm("rounds_required", arm([null, null], null))).toBe(
      "0 of 2 finished",
    );
    expect(formatArm("rounds_required", arm([2, null, 3], null))).toBe(
      "2 of 3 finished, median 2.5",
    );
  });

  it("reads rates as percentages and counts to three significant digits", () => {
    expect(formatValue("failure_detection_rate", 0.8533333)).toBe("85.3%");
    expect(formatValue("known_failure_modes", 4.666666)).toBe("4.67");
    expect(formatValue("known_failure_modes", 4)).toBe("4");
  });

  it("signs differences, and gives a difference of rates in percentage points", () => {
    expect(formatSigned("known_failure_modes", -2)).toBe("−2");
    expect(formatSigned("known_failure_modes", 0.4)).toBe("+0.4");
    expect(formatSigned("known_failure_modes", 0)).toBe("0");
    expect(formatSigned("failure_detection_rate", -0.2)).toBe("−20 pp");
  });

  it("keeps labels short and tolerates a metric it has never heard of", () => {
    expect(
      shortLabel("known_failure_modes", "Known failure modes discovered"),
    ).toBe("Failures");
    expect(shortLabel("new_metric", "Brand new (exploratory)")).toBe(
      "Brand new",
    );
  });
});

describe("factsOf", () => {
  const byId = (source: Manifest) =>
    Object.fromEntries(factsOf(source, null).map((fact) => [fact.id, fact]));

  it("lists how a finished v1 benchmark was measured, in words where the manifest is silent", () => {
    const facts = Object.fromEntries(
      factsOf(manifest({ temperature: undefined }), analysis()).map((fact) => [
        fact.id,
        fact.value,
      ]),
    );
    expect(facts.models).toBe(
      "openai/gpt-oss-120b (primary), openai/gpt-oss-20b (fallback)",
    );
    expect(facts.protocol).toBe("v1");
    expect(facts.seeds).toBe("42, 43, 44, 45, 46");
    expect(facts.rounds).toBe("up to 3 rounds, 2 tests each");
    expect(facts.quota).toBe("100 requests per day, 8,000 tokens per minute");
    expect(facts.temperature).toBe("Not recorded");
    expect(facts).not.toHaveProperty("levers");
    expect(facts).not.toHaveProperty("revision");
    expect(facts).not.toHaveProperty("prereg");
  });

  it("says what the manifest does not say as quiet words, never as a placeholder", () => {
    const bare = factsOf(
      manifest({
        models: [],
        temperature: undefined,
        max_rounds: undefined,
        completed_at: undefined,
        progress: undefined,
      }),
      null,
    );
    const silent = bare.filter((fact) => fact.tone === "muted");
    expect(silent.map((fact) => [fact.id, fact.value])).toEqual([
      ["models", "Not recorded"],
      ["temperature", "Not recorded"],
      ["rounds", "Not recorded"],
      ["completed", "Not recorded"],
      ["quota", "Not recorded"],
      ["waited", "Not recorded"],
    ]);
    for (const fact of bare) {
      expect(typeof fact.value).toBe("string");
      expect(fact.value).not.toBe("");
    }
  });

  it("adds the git revision, tree state and pre-registration hash of a v2 benchmark, 12 characters each", () => {
    const entry = partial();
    const facts = Object.fromEntries(
      factsOf(entry.manifest!, entry.analysis).map((fact) => [
        fact.id,
        fact.value,
      ]),
    );
    expect(facts.protocol).toBe("v2");
    expect(facts.revision).toBe("373616638fb7 · clean tree");
    expect(facts.prereg).toBe("4176a2cb4f1e");
    expect(facts.guidance).toMatch(/re-run automatically/);
  });

  it("says a benchmark that is still being measured has not finished, and dates one that has", () => {
    const running = byId(partial().manifest!);
    expect(running.completed).toMatchObject({
      value: "Not finished yet",
      tone: "muted",
    });
    expect(byId(manifest()).completed.value).toBe("16 Dec 2026, 19:02 UTC");
  });

  it("describes a Gemini benchmark in its own terms: its model, its levers and its request caps, with no token limit", () => {
    const third = gemini();
    const facts = factsOf(third.manifest!, third.analysis);
    const by = Object.fromEntries(facts.map((fact) => [fact.id, fact]));
    expect(by.models.value).toBe("gemini-3.5-flash-lite");
    expect(by.protocol.value).toBe("v3");
    expect(by.temperature.value).toBe("0.6");
    expect(by.seeds.value).toBe("242, 243, 244, 245, 246");
    expect(by.rounds.value).toBe("up to 5 rounds, 2 tests each");
    expect(by.levers).toMatchObject({
      label: "Levers",
      value: "fresh tests, revision repair, carry failures",
    });
    expect(by.quota).toMatchObject({
      label: "Request limits",
      value: "300 requests per day, 20 requests per minute",
    });
    expect(by.quota.value).not.toMatch(/token|null/i);
    expect(by.revision.value).toBe("9f1c0b7e5a3d · clean tree");
    const ids = facts.map((fact) => fact.id);
    expect(ids.indexOf("levers")).toBe(ids.indexOf("rounds") + 1);
  });

  it("names no levers when a benchmark ran with none", () => {
    expect(byId(manifest({ levers: [] })).levers.value).toBe("none");
  });

  it("flags a dirty tree instead of calling it clean", () => {
    const entry = partial();
    const dirty = manifest({
      ...entry.manifest!,
      provenance: {
        ...entry.manifest!.provenance!,
        git_clean: false,
        dirty_paths: ["a.py", "b.py"],
      },
    });
    const revision = factsOf(dirty, null).find(
      (fact) => fact.id === "revision",
    );
    expect(revision?.value).toBe("373616638fb7 · 2 changed files");
    expect(revision?.tone).toBe("warn");
  });
});
