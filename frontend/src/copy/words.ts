import type { TestResult } from "../types";
import { countermeasureWords } from "../lib/countermeasures";
import { formatEvidenceValue } from "../lib/explain";
import { countermeasureLabel, domainLabel, operationName } from "../lib/labels";
import counters from "./countermeasures.json";
import events from "./events.json";
import roles from "./roles.json";
import tests from "./tests.json";
import { safeFill, type Fill } from "./template";
import type { ViewMode } from "./view";
import worlds from "./worlds.json";

// The authored words of the interface, one place. Plain says everything in everyday language;
// Technical keeps the builders' names. A component never types a name: it asks for it here.

export type RoleId = keyof typeof roles;
export type EventKind = keyof typeof events;

export interface RoleWords {
  name: string;
  short: string;
  job: string;
}

export interface MeasureCopy {
  label: string;
  should?: string;
  derive?: string;
  // A word for a value that is a code and not a word (who owns the seat: "b"), by the value.
  values?: Record<string, string>;
}

export interface ClauseCopy {
  match: string;
  plain: string;
  // A rule the Verifier can report but no countermeasure set reaches today (a guard).
  rare?: boolean;
}

export interface TestCopy {
  title: string;
  story: string;
  rule: string;
  life: string;
  main: string;
  measures: Record<string, MeasureCopy>;
  clauses: ClauseCopy[];
}

export interface TestWords {
  // The plain title ("The same payment is recorded twice"), or the test id in the Technical view.
  title: string;
  story: string;
  rule: string;
  life: string;
  known: boolean;
}

export interface WorldWords {
  title: string;
  situation: string;
  analogy: string;
  // The name the product has always used, kept as a second line.
  brand: string;
}

export interface CounterWords {
  name: string;
  does: string;
}

export const TEST_COPY: Record<string, TestCopy> = tests;
export const EVENT_WHY: Record<string, { why: string }> = events;
const WORLD_COPY: Record<
  string,
  { title: string; situation: string; analogy: string; technical: string }
> = worlds;
const COUNTER_COPY: Record<string, CounterWords> = counters;
const ROLE_COPY: Record<
  string,
  { technical: string; name: string; short: string; job: string }
> = roles;

export const ROLE_IDS = Object.keys(roles) as RoleId[];

export interface Words {
  view: ViewMode;
  role(id: RoleId): RoleWords;
  world(domain: string): WorldWords;
  test(id: string): TestWords;
  counter(id: string): CounterWords;
}

function build(view: ViewMode): Words {
  const plain = view === "plain";
  return {
    view,
    role: (id) => {
      const entry = ROLE_COPY[id];
      return plain
        ? { name: entry.name, short: entry.short, job: entry.job }
        : { name: entry.technical, short: entry.technical, job: entry.job };
    },
    world: (domain) => {
      const entry = WORLD_COPY[domain];
      if (!entry)
        return {
          title: domainLabel(domain),
          situation: "",
          analogy: "",
          brand: operationName(domain),
        };
      return {
        title: plain ? entry.title : domainLabel(domain),
        situation: entry.situation,
        analogy: entry.analogy,
        brand: plain ? entry.technical : operationName(domain),
      };
    },
    test: (id) => {
      const entry = TEST_COPY[id];
      if (!entry)
        return { title: id, story: "", rule: "", life: "", known: false };
      return {
        title: plain ? entry.title : id,
        story: entry.story,
        rule: entry.rule,
        life: entry.life,
        known: true,
      };
    },
    counter: (id) => {
      const entry = COUNTER_COPY[id];
      if (plain && entry) return { name: entry.name, does: entry.does };
      return { name: countermeasureLabel(id), does: countermeasureWords(id) };
    },
  };
}

const BOTH: Record<ViewMode, Words> = {
  plain: build("plain"),
  technical: build("technical"),
};

export const wordsFor = (view: ViewMode): Words => BOTH[view];

// "The Planner" at the start of a sentence; "Strategist" in the Technical view.
export const capitalised = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

// What the Referee's own sentence about a broken rule says in everyday words. The sentence is the
// Verifier's output for one violated rule; the rewrite only changes the words around the numbers
// it contains. Null when no rewrite fits (a rule this copy does not know), and the caller then
// shows the Referee's sentence as it is.
export function plainClause(testId: string, clause: string): string | null {
  const entry = TEST_COPY[testId];
  if (!entry) return null;
  for (const candidate of entry.clauses) {
    const found = new RegExp(candidate.match).exec(clause);
    if (!found) continue;
    const groups: Fill = {};
    found.slice(1).forEach((value, index) => {
      groups[String(index + 1)] = value;
    });
    const text = safeFill(candidate.plain, groups);
    if (text !== null) return text;
  }
  return null;
}

type Evidence = TestResult["evidence"];

// The number a derived measurement stands for, e.g. "published - recorded - unpublished".
function derived(expression: string, evidence: Evidence): number | null {
  const parts = expression.split(/\s+/);
  let total = 0;
  let sign = 1;
  for (const part of parts) {
    if (part === "+" || part === "-") {
      sign = part === "-" ? -1 : 1;
      continue;
    }
    const value = evidence[part];
    if (typeof value !== "number") return null;
    total += sign * value;
    sign = 1;
  }
  return total;
}

export interface MeasureRow {
  key: string;
  label: string;
  value: string;
  // What it should have been, from the test's plain rule; null for a context number.
  should: string | null;
  main: boolean;
}

function valuesOf(evidence: Evidence): Fill {
  const values: Fill = {};
  for (const [key, value] of Object.entries(evidence))
    values[key] = formatEvidenceValue(key, value);
  return values;
}

// Every measurement of a result, in words, each next to what it should have been. A measurement
// the copy does not name is left out: it is still in the Technical view and the raw record.
export function measuresOf(result: TestResult): MeasureRow[] {
  const entry = TEST_COPY[result.test_id];
  if (!entry) return [];
  const values = valuesOf(result.evidence);
  const rows: MeasureRow[] = [];
  for (const [key, measure] of Object.entries(entry.measures)) {
    let value: string | null = null;
    if (measure.derive) {
      const total = derived(measure.derive, result.evidence);
      value = total === null ? null : formatEvidenceValue(key, total);
    } else if (key in values) {
      const raw = result.evidence[key];
      value =
        typeof raw === "string" && measure.values && raw in measure.values
          ? measure.values[raw]
          : String(values[key]);
    }
    if (value === null) continue;
    rows.push({
      key,
      label: measure.label,
      value,
      should: measure.should ? safeFill(measure.should, values) : null,
      main: entry.main === key,
    });
  }
  return rows;
}

// The one number a test is remembered by, with what it should have been.
export function mainMeasure(result: TestResult): MeasureRow | null {
  const rows = measuresOf(result);
  return rows.find((row) => row.main) ?? rows[0] ?? null;
}

export const domainTitle = (view: ViewMode, domain: string): string =>
  wordsFor(view).world(domain).title;
