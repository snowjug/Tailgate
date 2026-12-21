export type Domain =
  "ecommerce" | "ticketing" | "devops" | "banking" | "logistics";
export type RealProvider = "groq" | "gemini";
export type Provider = "scripted" | RealProvider;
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
  // The live-profile levers of a real-provider run (empty is the standard orchestration).
  live?: string[];
  // Only ever set by this page, never by a record: a run of the visitor's own case starts from a
  // stored analysis, and the server builds the real decision (tailgate/cases).
  case?: CaseStart;
}

// Your own case (tailgate/cases). The analysis lives on the server for an hour, for one visit; a
// run names it and the answers given, and nothing else about the case.
export type Fit = "strong" | "partial" | "weak";
export type Confidence = "low" | "medium" | "high";
// Who wrote the analysis: a model, the keyword table because no model could, or the scripted agents.
export type AnalysisSource = "model" | "fallback" | "scripted";

export interface CaseQuestion {
  id: string;
  question: string;
  // At most four, then "Not sure".
  suggestions: string[];
}

export interface CaseClass {
  failure_class: string;
  reason: string;
  confidence: Confidence;
}

export interface CaseTest {
  id: string;
  failure_class: string;
  description: string;
}

// What the run will prove: computed by the server from the catalog, never written by a model.
export interface CasePlan {
  world: Domain;
  world_reason: string;
  fit: Fit;
  analyst_fit: Fit;
  fit_note: string;
  tests: CaseTest[];
  covers: string[];
  untestable: string[];
  closest_only: boolean;
}

export interface CaseAnalysis {
  id: string;
  expires_at: string;
  provider: Provider;
  source: AnalysisSource;
  model: string;
  note: string;
  requests: number;
  restatement: string;
  questions: CaseQuestion[];
  classes: CaseClass[];
  unknowns: string[];
  cannot_test: string[];
  plan: CasePlan;
  // The numbers the visitor may state before the run; a server that predates them omits the key.
  assumptions?: AssumptionOffer[];
}

// One number a visitor may change (tailgate/verifier/knobs.py), as the analysis offers it: what it
// is, the simulator's own default, the range the server enforces and the tests it changes.
export interface AssumptionOffer {
  knob: string;
  label: string;
  meaning: string;
  // The simulator's own constant; null when it draws the value from the seed (`default_words`).
  default: number | null;
  default_words: string;
  minimum: number;
  maximum: number;
  integer: boolean;
  applies_to: string[];
  // What the analyst proposed from a number the case states, and why (its words); only a suggestion.
  suggested: number | null;
  reason: string;
}

// A value a run was started with, after the range check. `phrase` is how a result names it.
export interface CaseAssumption {
  knob: string;
  label: string;
  value: number;
  phrase: string;
  source: "suggested" | "visitor";
}

export interface CaseAnswer {
  question: string;
  answer: string;
}

export interface CaseStart {
  analysis_id: string;
  answers: { id: string; answer: string }[];
  // Knob id to the number the visitor chose; only what differs from the defaults is sent.
  assumptions?: Record<string, number>;
}

// What a custom run carries: the analysis it started from, frozen, and the answers given.
export interface CaseContext {
  analysis_id: string;
  source: AnalysisSource;
  model: string;
  restatement: string;
  classes: CaseClass[];
  unknowns: string[];
  cannot_test: string[];
  plan: CasePlan;
  answers: CaseAnswer[];
  assumptions?: CaseAssumption[];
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
  // The assumptions this result was executed under; absent for a result at the defaults.
  assumptions?: Record<string, number>;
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
  // Set when this run is one half of a pair (Memory OFF and ON of one decision).
  pair_id?: string | null;
  // Set when this is a run of the visitor's own case (older records have none).
  case?: CaseContext | null;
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

// POST /api/pairs: the same decision twice, one run with Memory OFF and one with Memory ON.
export interface Pair {
  pair_id: string;
  off: RunRecord;
  on: RunRecord;
}

export interface MetricRange {
  mean: number;
  min: number;
  max: number;
}

export interface Quota {
  limit: number;
  remaining: number;
  tokens_per_minute: number | null;
  as_of: number;
  // Added with Gemini. A backend or a record that omits `provider` is speaking of Groq.
  provider?: RealProvider;
  // Gemini only: its limits are the app's own caps, not a quota Google reports.
  used?: number;
  per_minute?: number;
  wait_seconds?: number;
}

export interface ProviderHealth {
  configured: boolean;
  models: string[];
  quota: Quota | null;
}

// What Memory ON means for this visitor on this server (GET /api/health `memory_mode`).
export type MemoryMode =
  "off" | "curated-readonly" | "per-visitor" | "curated-write";

export interface Limits {
  real_per_hour: number;
  real_per_day: number;
  scripted_per_hour: number;
  real_running: number;
  real_waiting: number;
  run_seconds: number;
  body_bytes: number;
  // The most Gemini requests any recorded real run spent: what a launch needs free.
  real_run_requests: number;
  // Requests of the shared budget that only the owner's access code may spend (absent on an older server).
  real_reserve_requests?: number;
  retention_days: number;
  visitor_bank_idle_hours: number;
  // Your own case (absent on an older server): analyses a visitor may ask for an hour.
  case_per_hour?: number;
}

// What this visitor has left, per window; `*_next` is the seconds until a slot opens when none does.
export interface VisitorUsage {
  real: {
    hour_left: number;
    hour_next: number | null;
    day_left: number;
    day_next: number | null;
  };
  scripted: { hour_left: number; hour_next: number | null };
  case?: { hour_left: number; hour_next: number | null };
}

// Whether the visitor's own case can be analysed here, and the shape it must have.
export interface CasesHealth {
  available: boolean;
  text_min: number;
  text_max: number;
  questions_max: number;
  answer_max: number;
  expires_minutes: number;
}

export interface Health {
  status: string;
  real_model_configured: boolean;
  memory_configured: boolean;
  // The default real provider's chain and quota (an older backend knows only Groq).
  models?: string[];
  quota?: Quota | null;
  real_provider?: RealProvider | null;
  providers?: Partial<Record<RealProvider, ProviderHealth>>;
  // The levers a Gemini run gets when it does not name any.
  live_levers?: string[];
  // Public mode (an older backend omits all of these): the commit, the limits, the visitor's own
  // remaining runs, what Memory ON does, and whether an owner's access code is set and valid.
  public_mode?: boolean;
  version?: string;
  memory_mode?: MemoryMode;
  limits?: Limits | null;
  visitor?: VisitorUsage | null;
  // Absent on a server that predates your own case: then there is no such gate.
  cases?: CasesHealth;
  access?: { enabled: boolean; valid: boolean };
}

export interface Running {
  id: string;
  status: "running" | "paused";
  pairs_done: number;
  repetitions: number;
  requests_used: number;
  waiting: string | null;
  updated_at: string;
  protocol_version?: string;
}

export interface Protocol {
  seeding?: string;
  swarm?: boolean;
  reflect?: boolean;
  early_stop?: string;
  reserve_requests?: number;
}

// Where a v2 benchmark's code and pre-registration came from.
export interface Provenance {
  git_revision: string;
  git_clean: boolean;
  dirty_paths: string[];
  preregistration_sha256: string;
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
    protocol?: string;
  };
  // Absent on v1, which was measured before protocol versions existed.
  protocol_version?: string;
  temperature?: number;
  nemesis_guidance?: string;
  provenance?: Provenance;
  models: string[];
  max_rounds?: number;
  tests_per_round?: number;
  // The live-profile levers every run of a benchmark used; absent before v3.
  levers?: string[];
  pairs: { seed: string; on: string; off: string }[];
  discarded: { repetition: number; attempt: number; reason: string }[];
  // File name to the SHA-256 the manifest recorded for it.
  files?: Record<string, string>;
  requests_used: number;
  summary: Record<"off" | "on", Record<string, MetricRange | null>>;
  protocol?: Protocol;
  progress?: {
    quota?: Quota | null;
    waited_seconds?: number;
    waiting?: string | null;
  };
}

export type Direction = "higher" | "lower";
export type Outcome = "better" | "equal" | "worse" | "unmeasurable";
export type EntryState = "complete" | "partial" | "incomplete" | "invalid";

// One arm of one metric. A null value is a repetition that could not be measured, and a mean
// exists only when every repetition has a value.
export interface Arm {
  values: (number | null)[];
  mean: number | null;
  minimum: number | null;
  maximum: number | null;
}

export interface SignTest {
  pairs: number;
  positive: number;
  negative: number;
  ties: number;
  p_value: number | null;
  smallest_possible_p: number | null;
}

export interface MetricRow {
  key: string;
  label: string;
  direction: Direction;
  off: Arm;
  on: Arm;
  differences: (number | null)[];
  mean_difference: number | null;
  outcome: Outcome;
  sign_test: SignTest;
}

export interface Verdict {
  better: number;
  equal: number;
  worse: number;
  unmeasurable: number;
  total: number;
  not_better: number;
  headline: string;
  detail: string;
}

export interface SequenceAttack {
  test_id: string;
  passed: boolean;
  // The test belongs to the failure class learned in the other domain.
  transferred: boolean;
}

export interface SequenceRound {
  number: number;
  attacks: SequenceAttack[];
}

export interface RepetitionSequence {
  repetition: number;
  seed: number;
  off: SequenceRound[];
  on: SequenceRound[];
}

export interface ExploratoryRow {
  key: string;
  label: string;
  off: Arm;
  on: Arm;
}

export interface Analysis {
  pairs: number;
  target: number;
  metrics: MetricRow[];
  verdict: Verdict;
  sequences: RepetitionSequence[];
  exploratory: ExploratoryRow[];
}

export interface BenchmarkEntry {
  id: string;
  state: EntryState;
  reason: string | null;
  manifest: Manifest | null;
  analysis: Analysis | null;
}

export interface Evidence {
  available: boolean;
  reason?: string;
  benchmark?: Manifest;
  benchmarks?: BenchmarkEntry[];
  running?: Running | null;
}

export type MemoryOpName =
  "create_bank" | "retain" | "recall" | "reflect" | "overview";
export type MemorySource = "hindsight" | "scripted";

// One call to the memory backend, recorded by the adapter that made it (never rebuilt).
export interface MemoryOperation {
  op: MemoryOpName;
  source: MemorySource;
  bank: string;
  tags: string[];
  document_ids: string[];
  results: number | null;
  latency_ms: number;
  ok: boolean;
  error: string | null;
  detail: string;
  query: string;
  at: string;
}

export interface BankMissions {
  reflect: string | null;
  retain: string | null;
  observations: string | null;
}

export interface BankSettings {
  observations_enabled: boolean | null;
  skepticism: number | null;
  literalism: number | null;
  empathy: number | null;
}

export interface BankDirective {
  id: string;
  name: string;
  content: string;
  priority: number;
  is_active: boolean;
  tags: string[];
}

export interface BankFact {
  id: string;
  type: string;
  text: string;
}

export interface BankLesson {
  document_id: string;
  tags: string[];
  domain: string;
  failure_class: string;
  test_id: string;
  run_id: string;
  seed: number | null;
  lesson: string;
  created_at: string | null;
  updated_at: string | null;
  facts: BankFact[];
  observation_ids: string[];
}

export interface BankObservation {
  id: string;
  text: string;
  tags: string[];
  proof_count: number;
  source_document_ids: string[];
  source_facts: number;
  updated_at: string | null;
}

export interface BankCounts {
  documents: number;
  verified_lessons: number;
  unverified_in_bank: number;
  facts: number;
  observations: number;
  verified_observations: number;
  unverified_observations: number;
}

export interface ReusedTest {
  test_id: string;
  round: number;
  failed: boolean;
  fixed: boolean;
}

export interface ReuseRun {
  run_id: string;
  domain: string;
  created_at: string;
  status: string;
  via: "recall" | "lessons";
  tests: ReusedTest[];
}

export interface BankReuse {
  runs_examined: number;
  by_document: Record<string, ReuseRun[]>;
}

export interface BankSnapshot {
  available: true;
  source: "hindsight";
  bank: string;
  bank_exists: boolean;
  // Public mode only: whose bank this is, and whether the visitor has a bank of their own as well.
  // "own" answers a request for the visitor's own bank (`?scope=own`).
  scope?: "curated" | "owner" | "own";
  visitor?: {
    mode: MemoryMode;
    has_bank: boolean;
    lessons: number;
    idle_hours: number;
  };
  missions: BankMissions;
  settings: BankSettings;
  directives: BankDirective[];
  lessons: BankLesson[];
  observations: BankObservation[];
  counts: BankCounts;
  truncated: boolean;
  operations: MemoryOperation[];
  reuse: BankReuse;
  fetched_ms: number;
}

export type BankResponse = BankSnapshot | { available: false; reason?: string };

export interface FileCheck {
  name: string;
  expected: string | null;
  actual: string | null;
  ok: boolean;
}

export interface Verification {
  id: string;
  ok: boolean;
  message: string | null;
  files: FileCheck[];
  rules: string[];
  partial: boolean;
}
