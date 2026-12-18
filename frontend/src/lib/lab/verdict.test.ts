import { describe, expect, it } from "vitest";
import { analysis, manifest, partial } from "../../testing/manifests";
import { factsOf } from "./facts";
import { formatP, formatSigned, formatValue, shortLabel } from "./metrics";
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
  const segments = verdictSegments(analysis().metrics);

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

  it("colours each pill by the outcome the server computed, amber only for not measurable", () => {
    expect(segments.map((segment) => [segment.outcome, segment.tone])).toEqual([
      ["worse", "rose"],
      ["worse", "rose"],
      ["equal", "slate"],
      ["better", "emerald"],
      ["equal", "slate"],
      ["unmeasurable", "amber"],
      ["better", "emerald"],
    ]);
    expect(segments[5].word).toBe("TBD");
  });

  it("names the metric in each tooltip without recomputing anything", () => {
    expect(segments[0].title).toBe(
      "Known failure modes discovered: Memory ON was worse",
    );
    expect(segments[5].title).toBe("Rounds required: not measurable");
  });

  it("pairs the two means as the server computed them, with bar shares of the larger one", () => {
    const rows = analysis().metrics;
    segments.forEach((segment, index) => {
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
    // Both arms at 0 draw empty bars, and a metric that could not be measured has none.
    expect(segments[2].off).toEqual({ text: "0", share: 0 });
    expect(segments[5].off).toEqual({ text: "TBD", share: null });
    expect(segments[5].on).toEqual({ text: "TBD", share: null });
  });
});

describe("formatting", () => {
  it("shows a value the server could not measure as TBD, never as a number", () => {
    expect(formatValue("known_failure_modes", null)).toBe("TBD");
    expect(formatSigned("known_failure_modes", null)).toBe("TBD");
    expect(formatP(null)).toBe("TBD");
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
  it("lists how a finished v1 benchmark was measured, with TBD where the manifest is silent", () => {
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
    expect(facts.temperature).toBeNull();
    expect(facts).not.toHaveProperty("revision");
    expect(facts).not.toHaveProperty("prereg");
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
    expect(facts.completed).toBeNull();
    expect(facts.guidance).toMatch(/re-run automatically/);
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
