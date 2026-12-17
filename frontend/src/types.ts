export type Domain = "ecommerce" | "ticketing" | "devops";
export type Provider = "scripted" | "groq";
export type Screen = "studio" | "arena" | "battle" | "vault" | "lab";
export type Connection = "checking" | "ready" | "offline" | "static";

export interface Decision {
  decision: string;
  objectives: string;
  constraints: string;
  domain: Domain;
  memory: boolean;
  provider: Provider;
  seed: number;
  max_rounds: number;
  tests_per_round: number;
  // Added by the backend later than the rest; records made before then omit them.
  swarm?: boolean;
  reflect?: boolean;
  initial_plan?: "baseline" | "strategist";
}

export interface Strategy {
  plan_summary: string;
  countermeasures: string[];
  rationale: string;
}

export interface TestResult {
  test_id: string;
  domain: Domain;
  failure_class: string;
  passed: boolean;
  invariant: string;
  evidence: Record<string, string | number | boolean>;
  violations?: string[];
  trace: string[];
  seed: number;
  countermeasures: string[];
  executed: boolean;
}

export interface RunEvent {
  sequence: number;
  kind: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export interface Experience {
  id: string;
  domain: string;
  failure_class: string;
  lesson: string;
  text: string;
  run_id: string;
  test_id: string;
}

export interface Attack {
  test_ids: string[];
  hypothesis: string;
  rationale: string;
}

export interface Consequence {
  label: "hypothetical";
  stakeholders: { stakeholder: string; consequence: string }[];
}

export interface Round {
  number: number;
  strategy: Strategy;
  attack: Attack;
  results: TestResult[];
  revised_strategy: Strategy;
  regression: TestResult[];
  consequences: Consequence[];
}

export interface RunRecord {
  id: string;
  request: Decision;
  source: Provider;
  model: string;
  created_at: string;
  status: "queued" | "running" | "completed" | "failed" | "interrupted";
  rounds: Round[];
  events: RunEvent[];
  errors: string[];
  lessons: Experience[];
  reflection: string;
  retained: string[];
  final_regression: TestResult[];
  final_strategy: Strategy | null;
  report: {
    unresolved?: string[];
    untested?: string[];
    scope?: string;
  };
}

export interface MetricRange {
  mean: number;
  min: number;
  max: number;
}

export interface Benchmark {
  id: string;
  status: string;
  source?: Provider;
  evidence?: string;
  memory_backend?: string;
  notice?: string;
  error?: string;
  summary?: Record<"off" | "on", Record<string, MetricRange | null>>;
}

export interface Quota {
  limit: number;
  remaining: number;
  tokens_per_minute: number | null;
  as_of: number;
}

export interface Health {
  status: string;
  real_model_configured: boolean;
  memory_configured: boolean;
  models?: string[];
  quota?: Quota | null;
}

export interface Running {
  id: string;
  status: "running" | "paused";
  pairs_done: number;
  repetitions: number;
  requests_used: number;
  waiting: string | null;
  updated_at: string;
}

export interface Protocol {
  seeding?: string;
  swarm?: boolean;
  reflect?: boolean;
  early_stop?: string;
  reserve_requests?: number;
}

export interface Manifest {
  id: string;
  created_at: string;
  completed_at?: string;
  status?: string;
  evidence: string;
  request: {
    provider: Provider;
    repetitions: number;
    seed: number;
    attempts?: number;
  };
  models: string[];
  max_rounds?: number;
  tests_per_round?: number;
  pairs: { seed: string; on: string; off: string }[];
  discarded: { repetition: number; attempt: number; reason: string }[];
  requests_used: number;
  summary: Record<"off" | "on", Record<string, MetricRange | null>>;
  protocol?: Protocol;
  progress?: {
    quota?: Quota | null;
    waited_seconds?: number;
    waiting?: string | null;
  };
}

export interface Evidence {
  available: boolean;
  reason?: string;
  benchmark?: Manifest;
  running?: Running | null;
}
