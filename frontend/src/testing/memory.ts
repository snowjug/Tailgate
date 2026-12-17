import type {
  BankLesson,
  BankObservation,
  BankSnapshot,
  MemorySource,
  ReuseRun,
  RunEvent,
  RunRecord,
} from "../types";

// Authored inputs for tests of the Vault. They are never shown as Hindsight output outside tests.

const LATENCIES = [2083, 447, 5872, 5505, 3796, 3376, 3443, 3157, 6244, 5303];

function renumber(events: RunEvent[]): RunEvent[] {
  return events.map((event, sequence) => ({ ...event, sequence }));
}

// Reshapes a recording into what a Memory ON run records today: every memory call as an event.
export function withMemoryOps(
  record: RunRecord,
  source: MemorySource = "hindsight",
  bank = "tg-test-ui",
): RunRecord {
  const events: RunEvent[] = [];
  let calls = 0;
  const call = (
    op: string,
    link: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ): RunEvent => {
    const latency =
      source === "scripted" ? 0 : LATENCIES[calls % LATENCIES.length];
    const at = new Date(Date.parse("2026-12-17T05:34:52Z") + calls * 4000);
    calls += 1;
    return {
      sequence: 0,
      kind: "memory_op",
      timestamp: at.toISOString(),
      data: {
        op,
        source,
        bank:
          source === "scripted"
            ? "scripted fixture (in process, not Hindsight)"
            : bank,
        tags: op === "create_bank" ? [] : ["verified"],
        document_ids: [],
        results: null,
        latency_ms: latency,
        ok: true,
        error: null,
        detail: `${op} detail`,
        query: "",
        at: at.toISOString(),
        link,
        ...extra,
      },
    };
  };
  for (const event of record.events) {
    if (event.kind === "recalled") {
      const lessons = Array.isArray(event.data.lessons)
        ? (event.data.lessons as { id: string }[])
        : [];
      const ids = [...new Set(lessons.map((lesson) => lesson.id))];
      events.push(
        call(
          "recall",
          { step: "recalled" },
          { document_ids: ids, results: lessons.length },
        ),
        call("reflect", { step: "recalled" }),
      );
    }
    if (event.kind === "retained") {
      const { experience_id: id, test_id: testId } = event.data;
      events.push(
        call(
          "retain",
          { step: "retained", test_id: testId, experience_id: id },
          { document_ids: [id] },
        ),
      );
    }
    events.push(event);
    if (event.kind === "started")
      events.push(call("create_bank", { step: "setup" }));
  }
  return { ...record, events: renumber(events) };
}

export function bankLesson(over: Partial<BankLesson> = {}): BankLesson {
  return {
    document_id: "EC-LOAD-TIMEOUT-f323261338",
    tags: ["capacity-overload", "ecommerce", "verified"],
    domain: "ecommerce",
    failure_class: "capacity-overload",
    test_id: "EC-LOAD-TIMEOUT",
    run_id: "b9fc07e977544da79f386553e03325eb",
    seed: 42,
    lesson: "Bound demand admission to sustainable processing capacity.",
    created_at: "2026-12-17T05:35:08+00:00",
    updated_at: "2026-12-17T05:35:08+00:00",
    facts: [
      {
        id: "fact-1",
        type: "world",
        text: "Capacity overload needs a waiting queue.",
      },
    ],
    observation_ids: [],
    ...over,
  };
}

export function observation(
  over: Partial<BankObservation> = {},
): BankObservation {
  return {
    id: "obs-1",
    text: "Bound demand admission to sustainable processing capacity.",
    tags: ["capacity-overload", "ecommerce", "verified"],
    proof_count: 1,
    source_document_ids: ["EC-LOAD-TIMEOUT-f323261338"],
    source_facts: 1,
    updated_at: "2026-12-17T05:36:03+00:00",
    ...over,
  };
}

export function reuseRun(over: Partial<ReuseRun> = {}): ReuseRun {
  return {
    run_id: "893b4425108d4882a94259b768b82ed0",
    domain: "ticketing",
    created_at: "2026-12-17T05:40:00+00:00",
    status: "completed",
    via: "recall",
    tests: [],
    ...over,
  };
}

export function snapshot(over: Partial<BankSnapshot> = {}): BankSnapshot {
  const lessons = over.lessons ?? [bankLesson()];
  return {
    available: true,
    source: "hindsight",
    bank: "tg-test-ui",
    bank_exists: true,
    missions: {
      reflect: "Answer only from verified synthetic test evidence.",
      retain: "Extract the executed failure and the verified countermeasures.",
      observations: null,
    },
    settings: {
      observations_enabled: true,
      skepticism: 5,
      literalism: 5,
      empathy: 1,
    },
    directives: [
      {
        id: "directive-1",
        name: "verified-only",
        content:
          "Never present a countermeasure as effective unless it was verified.",
        priority: 10,
        is_active: true,
        tags: [],
      },
    ],
    lessons,
    observations: [],
    counts: {
      documents: lessons.length,
      verified_lessons: lessons.length,
      unverified_in_bank: 0,
      facts: lessons.reduce((sum, lesson) => sum + lesson.facts.length, 0),
      observations: 0,
      verified_observations: 0,
      unverified_observations: 0,
    },
    truncated: false,
    operations: [],
    reuse: { runs_examined: 0, by_document: {} },
    fetched_ms: 1234,
    ...over,
  };
}
