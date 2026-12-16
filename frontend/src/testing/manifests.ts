import type { Evidence, Manifest, Running } from "../types";

const range = (mean: number, min = mean, max = mean) => ({ mean, min, max });

// Shaped like a manifest the server validated as real-model evidence. The numbers are
// arbitrary test values, not measurements: they exist to prove the UI shows what it is given.
export function manifest(overrides: Partial<Manifest> = {}): Manifest {
  return {
    id: "groq-0123456789abcdef0123456789abcdef",
    created_at: "2026-12-16T17:49:31.763383+00:00",
    completed_at: "2026-12-16T19:02:09.100000+00:00",
    status: "completed",
    evidence: "real-model",
    request: { provider: "groq", repetitions: 5, seed: 42, attempts: 3 },
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    max_rounds: 3,
    tests_per_round: 2,
    pairs: Array.from({ length: 5 }, (_, index) => ({
      seed: `${index}-on-ecommerce.json`,
      on: `${index}-on-ticketing.json`,
      off: `${index}-off-ticketing.json`,
    })),
    discarded: [{ repetition: 2, attempt: 1, reason: "HTTP 503" }],
    requests_used: 87,
    summary: {
      off: {
        known_failure_modes: range(3.4, 3, 4),
        failure_detection_rate: range(0.612, 0.5, 0.75),
        repeated_failed_approaches: range(1.2, 0, 2),
        valid_executable_tests: range(4.8, 4, 5),
        regression_tests_passed: range(4.6, 4, 5),
        rounds_required: range(3),
        cross_domain_transfer: range(0),
      },
      on: {
        known_failure_modes: range(3.8, 3, 4),
        failure_detection_rate: range(0.7, 0.6, 0.8),
        repeated_failed_approaches: range(0.4, 0, 1),
        valid_executable_tests: range(5),
        regression_tests_passed: range(5),
        rounds_required: range(2.6, 2, 3),
        cross_domain_transfer: null,
      },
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

export function available(overrides: Partial<Manifest> = {}): Evidence {
  return { available: true, benchmark: manifest(overrides), running: null };
}

export function unavailable(running: Running | null = null): Evidence {
  return {
    available: false,
    reason: "No validated real-model benchmark is published under results/.",
    running,
  };
}

export function running(overrides: Partial<Running> = {}): Running {
  return {
    id: "groq-ffcfecf0cc12480eb84dc225eb0179c9",
    status: "running",
    pairs_done: 2,
    repetitions: 5,
    requests_used: 49,
    waiting: null,
    updated_at: "2026-12-16T17:53:22.624681+00:00",
    ...overrides,
  };
}
