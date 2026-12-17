import { createHash } from "node:crypto";
import type {
  Analysis,
  Arm,
  BenchmarkEntry,
  Direction,
  Evidence,
  ExploratoryRow,
  Manifest,
  MetricRow,
  Outcome,
  RepetitionSequence,
  Running,
  SequenceAttack,
  SequenceRound,
  SignTest,
  Verdict,
  Verification,
} from "../types";

// Everything here is a TEST VALUE, not a measurement. The fixtures are shaped like what the
// server publishes, so the UI is tested against the real contract; the numbers exist only to prove
// the UI shows what it is given and never invents what it is not.

export const V1_ID = "groq-0123456789abcdef0123456789abcdef";
export const V2_ID = "groq-fedcba9876543210fedcba9876543210";

export const digestOf = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export const recordBody = (name: string) => JSON.stringify({ record: name });

type Values = (number | null)[];

// metric key, server label, direction, OFF per repetition, ON per repetition
const METRICS: [string, string, Direction, Values, Values][] = [
  [
    "known_failure_modes",
    "Known failure modes discovered",
    "higher",
    [4, 4, 3, 4, 4],
    [2, 3, 2, 2, 3],
  ],
  [
    "failure_detection_rate",
    "Failure detection rate",
    "higher",
    [0.8, 1, 0.75, 1, 0.8],
    [0.6, 0.6, 0.5, 0.6, 0.5],
  ],
  [
    "repeated_failed_approaches",
    "Repeated failed approaches",
    "lower",
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ],
  [
    "valid_executable_tests",
    "Valid executable tests",
    "higher",
    [4, 5, 5, 6, 4],
    [5, 5, 6, 5, 6],
  ],
  [
    "regression_tests_passed",
    "Regression tests passed",
    "higher",
    [3, 4, 3, 3, 4],
    [4, 5, 3, 2, 3],
  ],
  [
    "rounds_required",
    "Rounds required",
    "lower",
    [null, null, null, null, null],
    [3, null, 3, null, 3],
  ],
  [
    "cross_domain_transfer",
    "Cross-domain lesson transfer",
    "higher",
    [0, 0, 0, 0, 0],
    [1, 1, 1, 1, 1],
  ],
];

const EXPLORATORY: [string, string, Values, Values][] = [
  [
    "redundant_selections",
    "Redundant selections (exploratory)",
    [0, 2, 1, 1, 0],
    [2, 2, 4, 2, 2],
  ],
  [
    "distinct_tests_selected",
    "Distinct tests selected (exploratory)",
    [4, 4, 4, 4, 4],
    [3, 3, 2, 3, 3],
  ],
];

const known = (values: Values): number[] =>
  values.filter((value): value is number => value !== null);

function arm(values: Values): Arm {
  const numbers = known(values);
  const complete = values.length > 0 && numbers.length === values.length;
  return {
    values,
    mean: complete ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null,
    minimum: complete ? Math.min(...numbers) : null,
    maximum: complete ? Math.max(...numbers) : null,
  };
}

function choose(n: number, k: number): number {
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return result;
}

function signTest(differences: Values): SignTest {
  const paired = known(differences);
  const positive = paired.filter((d) => d > 0).length;
  const negative = paired.filter((d) => d < 0).length;
  const pairs = positive + negative;
  if (!pairs)
    return {
      pairs: 0,
      positive: 0,
      negative: 0,
      ties: paired.length,
      p_value: null,
      smallest_possible_p: null,
    };
  let tail = 0;
  for (let k = 0; k <= Math.min(positive, negative); k++)
    tail += choose(pairs, k);
  return {
    pairs,
    positive,
    negative,
    ties: paired.length - pairs,
    p_value: Math.min(1, (2 * tail) / 2 ** pairs),
    smallest_possible_p: Math.min(1, 2 / 2 ** pairs),
  };
}

function outcomeOf(direction: Direction, off: Arm, on: Arm): Outcome {
  if (off.mean === null || on.mean === null) return "unmeasurable";
  if (off.mean === on.mean) return "equal";
  return on.mean > off.mean === (direction === "higher") ? "better" : "worse";
}

function metricRows(pairs: number): MetricRow[] {
  return METRICS.map(([key, label, direction, offAll, onAll]) => {
    const off = arm(offAll.slice(0, pairs));
    const on = arm(onAll.slice(0, pairs));
    const differences = off.values.map((value, index) => {
      const other = on.values[index];
      return value === null || other === null ? null : other - value;
    });
    const measured = known(differences);
    return {
      key,
      label,
      direction,
      off,
      on,
      differences,
      mean_difference:
        measured.length && measured.length === differences.length
          ? measured.reduce((a, b) => a + b, 0) / measured.length
          : null,
      outcome: outcomeOf(direction, off, on),
      sign_test: signTest(differences),
    };
  });
}

function verdictOf(rows: MetricRow[]): Verdict {
  const count = (outcome: Outcome) =>
    rows.filter((row) => row.outcome === outcome).length;
  const better = count("better");
  const total = rows.length;
  const notBetter = total - better;
  return {
    better,
    equal: count("equal"),
    worse: count("worse"),
    unmeasurable: count("unmeasurable"),
    total,
    not_better: notBetter,
    headline: notBetter
      ? `Memory ON was not better on ${notBetter} of ${total} metrics`
      : `Memory ON was better on all ${total} metrics`,
    detail: `better on ${better}, equal on ${count("equal")}, worse on ${count("worse")}, not measurable on ${count("unmeasurable")}`,
  };
}

const attack = (
  test_id: string,
  passed: boolean,
  transferred = false,
): SequenceAttack => ({ test_id, passed, transferred });
const round = (
  number: number,
  ...attacks: SequenceAttack[]
): SequenceRound => ({
  number,
  attacks,
});

const DUP = "TK-DUP-ALLOCATION";
const SEAT = "TK-PAID-NO-SEAT";
const EXPIRY = "TK-PAY-AFTER-EXPIRY";
const CALLBACK = "TK-REPEATED-CALLBACK";
const RACE = "TK-CANCEL-BOOK-RACE";

// OFF rounds, then ON rounds, for each repetition. The ON lane attacks the transferred class
// (TK-PAY-AFTER-EXPIRY) first; the OFF lane reaches it later, or never.
const SEQUENCES: [SequenceRound[], SequenceRound[]][] = [
  [
    [
      round(1, attack(DUP, false), attack(SEAT, false)),
      round(2, attack(EXPIRY, false, true)),
      round(3, attack(CALLBACK, false)),
    ],
    [
      round(1, attack(EXPIRY, false, true), attack(SEAT, false)),
      round(2, attack(DUP, true)),
      round(3, attack(EXPIRY, false, true), attack(SEAT, true)),
    ],
  ],
  [
    [
      round(1, attack(DUP, false), attack(SEAT, false)),
      round(2, attack(DUP, true), attack(SEAT, true)),
      round(3, attack(CALLBACK, false), attack(RACE, false)),
    ],
    [
      round(1, attack(EXPIRY, false, true), attack(SEAT, false)),
      round(2, attack(DUP, true)),
      round(3, attack(EXPIRY, false, true)),
    ],
  ],
  [
    [
      round(1, attack(DUP, false), attack(SEAT, false)),
      round(2, attack(SEAT, true)),
    ],
    [
      round(1, attack(DUP, false), attack(SEAT, false)),
      round(2, attack(EXPIRY, false, true)),
      round(3, attack(EXPIRY, true, true)),
    ],
  ],
  [
    [round(1, attack(DUP, false)), round(2, attack(SEAT, true))],
    [round(1, attack(EXPIRY, false, true)), round(2, attack(DUP, true))],
  ],
  [
    [round(1, attack(DUP, false)), round(2, attack(CALLBACK, false))],
    [round(1, attack(EXPIRY, false, true)), round(2, attack(SEAT, true))],
  ],
];

export function analysis(pairs = 5, target = 5): Analysis {
  const metrics = metricRows(pairs);
  const sequences: RepetitionSequence[] = SEQUENCES.slice(0, pairs).map(
    ([off, on], index) => ({
      repetition: index + 1,
      seed: 42 + index,
      off,
      on,
    }),
  );
  const exploratory: ExploratoryRow[] = EXPLORATORY.map(
    ([key, label, off, on]) => ({
      key,
      label,
      off: arm(off.slice(0, pairs)),
      on: arm(on.slice(0, pairs)),
    }),
  );
  return {
    pairs,
    target,
    metrics,
    verdict: verdictOf(metrics),
    sequences,
    exploratory,
  };
}

const pairNames = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    seed: `${index}-on-ecommerce.json`,
    on: `${index}-on-ticketing.json`,
    off: `${index}-off-ticketing.json`,
  }));

const filesOf = (pairs: ReturnType<typeof pairNames>) =>
  Object.fromEntries(
    pairs
      .flatMap((pair) => [pair.off, pair.seed, pair.on])
      .sort()
      .map((name) => [name, digestOf(recordBody(name))]),
  );

const range = (mean: number) => ({ mean, min: mean, max: mean });

// A finished v1 manifest, as the server validated it.
export function manifest(overrides: Partial<Manifest> = {}): Manifest {
  const pairs = pairNames(5);
  return {
    id: V1_ID,
    created_at: "2026-12-16T17:49:31.763383+00:00",
    completed_at: "2026-12-16T19:02:09.100000+00:00",
    status: "completed",
    evidence: "real-model",
    request: { provider: "groq", repetitions: 5, seed: 42, attempts: 3 },
    temperature: 0,
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    max_rounds: 3,
    tests_per_round: 2,
    pairs,
    discarded: [],
    files: filesOf(pairs),
    requests_used: 87,
    summary: {
      off: { known_failure_modes: range(3.8) },
      on: { known_failure_modes: range(2.4) },
    },
    protocol: {
      seeding: "Memory ON arm only, e-commerce",
      swarm: false,
      reflect: false,
      early_stop: "once every catalog test has run and passed",
      reserve_requests: 15,
    },
    progress: {
      quota: {
        limit: 100,
        remaining: 61,
        tokens_per_minute: 8000,
        as_of: 1797443597.32,
      },
      waited_seconds: 8123,
      waiting: null,
    },
    ...overrides,
  };
}

export function entry(overrides: Partial<BenchmarkEntry> = {}): BenchmarkEntry {
  return {
    id: V1_ID,
    state: "complete",
    reason: null,
    manifest: manifest(),
    analysis: analysis(),
    ...overrides,
  };
}

// A pre-registered v2 benchmark that is still being measured: `pairs` of 5 so far.
export function partial(pairs = 3): BenchmarkEntry {
  const names = pairNames(pairs);
  return entry({
    id: V2_ID,
    state: "partial",
    manifest: manifest({
      id: V2_ID,
      created_at: "2026-12-17T05:11:59.778067+00:00",
      completed_at: undefined,
      status: "running",
      protocol_version: "v2",
      request: {
        provider: "groq",
        repetitions: 5,
        seed: 142,
        attempts: 3,
        protocol: "v2",
      },
      temperature: 0.6,
      nemesis_guidance:
        "Every executed test is re-run automatically after each plan revision, so choose tests that have not run yet.",
      provenance: {
        git_revision: "373616638fb7136f73dbe9359a7c88f35a0a23eb",
        git_clean: true,
        dirty_paths: [],
        preregistration_sha256:
          "4176a2cb4f1e72bc601043c86042f6a3c8471b8c7e82edf8926a426165f31174",
      },
      pairs: names,
      files: filesOf(names),
      requests_used: 74,
    }),
    analysis: analysis(pairs),
  });
}

export function invalid(
  reason = "SHA-256 mismatch for 1-on-ticketing.json",
): BenchmarkEntry {
  return {
    id: "groq-00000000000000000000000000000bad",
    state: "invalid",
    reason,
    manifest: null,
    analysis: null,
  };
}

export function running(overrides: Partial<Running> = {}): Running {
  return {
    id: V2_ID,
    status: "running",
    pairs_done: 3,
    repetitions: 5,
    requests_used: 74,
    waiting: null,
    updated_at: "2026-12-17T07:08:41.716977+00:00",
    protocol_version: "v2",
    ...overrides,
  };
}

// What /api/evidence answers when the only finished benchmark is v1.
export function available(overrides: Partial<Manifest> = {}): Evidence {
  const finished = entry({ manifest: manifest(overrides) });
  return {
    available: true,
    benchmark: finished.manifest ?? undefined,
    benchmarks: [finished],
    running: null,
  };
}

export function unavailable(running: Running | null = null): Evidence {
  return {
    available: false,
    reason: "No validated real-model benchmark is published under results/.",
    benchmarks: [],
    running,
  };
}

// What /api/evidence/{id}/verify answers for a finished v1 benchmark whose records all match.
export function verification(
  overrides: Partial<Verification> = {},
): Verification {
  const files = Object.entries(manifest().files ?? {}).map(([name, hash]) => ({
    name,
    expected: hash,
    actual: hash,
    ok: true,
  }));
  return {
    id: V1_ID,
    ok: true,
    message: null,
    files,
    rules: [
      "evidence class, completion and the Hindsight memory backend",
      "SHA-256 of every raw record against the manifest",
    ],
    partial: false,
    ...overrides,
  };
}

// v1 finished, v2 still being measured: the state the Lab is built for.
export function racing(waiting: string | null = null): Evidence {
  return {
    available: true,
    benchmark: manifest(),
    benchmarks: [entry(), partial()],
    running: running({ waiting }),
  };
}
