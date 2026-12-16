export type Domain = "ecommerce" | "ticketing";
export type Provider = "scripted" | "groq";
export type Screen = "studio" | "arena" | "battle" | "vault" | "lab";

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
  memory_backend?: string;
  notice?: string;
  error?: string;
  summary?: Record<"off" | "on", Record<string, MetricRange | null>>;
}

export interface Health {
  status: string;
  real_model_configured: boolean;
  memory_configured: boolean;
}
