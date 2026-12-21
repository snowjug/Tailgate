import catalog from "../data/catalog.json";
import {
  EVENT_WHY,
  capitalised,
  mainMeasure,
  plainClause,
  type RoleId,
  type Words,
} from "../copy/words";
import {
  attackOf,
  convergedOf,
  pausedOf,
  planSourceOf,
  recalledOf,
  resultOf,
  resultsOf,
  resumedOf,
  retainedOf,
  roundOf,
  strategyOf,
  waitingOf,
} from "../lib/events";
import { formatWait } from "../lib/format";
import type { Decision, RunEvent, TestResult } from "../types";

// The narrator tells a run as a story. It reads only the run's structured events and the
// Verifier's numbers, through the authored copy: it asks no model and quotes no model. A sentence an
// AI wrote (the Planner's reasons, the Attacker's guesses, the Crowd's feelings) is never narrated;
// it lives in the "AI's notes" of the screens that show it, labelled as an AI's.

export type Tone = "neutral" | "good" | "bad";

export interface StoryLine {
  // Stable while the story grows, so a list of lines does not flicker.
  id: string;
  // The sequence of the last event this line tells, for stepping to it.
  sequence: number;
  kind: string;
  tone: Tone;
  actor: RoleId | "system";
  round: number | null;
  text: string;
  // Layer two: two or three sentences on why this happens.
  why: string;
  // What is going on now that this has been told, or null when nothing more is expected.
  now: string | null;
  // A line that is only a caption while it is the latest thing (a wait, a call to Memory).
  passing: boolean;
  // How long a person needs to read it, at normal speed.
  readMs: number;
}

export interface Narration {
  lines: StoryLine[];
  // The latest thing told, a passing line included.
  caption: StoryLine | null;
  round: number | null;
  rounds: number | null;
}

export interface NarrateContext {
  // How many tests the run may attack in all, when it is not the whole world's list (your own case).
  caseTests?: number | null;
  // The run is a recording being played back: what Memory held is what it held then.
  recorded?: boolean;
}

const READ_MIN_MS = 2500;
const READ_MAX_MS = 6500;
const MS_PER_WORD = 280;
// The Crowd's line is a short aside, not a result to take in.
const SWARM_READ_MS = 2000;
// "Why?" explains the first few protections; the Result card lists all of them.
const MAX_EXPLAINED = 3;

export function readingTime(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.min(READ_MAX_MS, Math.max(READ_MIN_MS, words * MS_PER_WORD));
}

const plural = (count: number, one: string, many: string): string =>
  count === 1 ? one : many;

// "A", "A and B", "A, B and C".
export function listOf(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const firstSentence = (text: string): string => {
  const end = text.search(/[.!?](\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1);
};

const testsOfWorld = (domain: string): number =>
  catalog.filter((entry) => entry.domain === domain).length;

interface Scan {
  request: Decision | null;
  source: string;
  round: number;
  plan: string[];
  seen: Set<string>;
  results: TestResult[];
  // The tests of the latest attack that have not been judged yet.
  waiting: number;
  roundFailures: number;
  // Crowd reactions in a row, which the story tells in one line.
  imagined: number;
  // Lessons saved in a row, which the story counts in one line.
  saved: number;
}

const fresh = (): Scan => ({
  request: null,
  source: "scripted",
  round: 0,
  plan: [],
  seen: new Set(),
  results: [],
  waiting: 0,
  roundFailures: 0,
  imagined: 0,
  saved: 0,
});

function roleOf(stage: string): RoleId | "system" {
  if (/strategist/i.test(stage)) return "planner";
  if (/nemesis/i.test(stage)) return "attacker";
  if (/swarm/i.test(stage)) return "crowd";
  if (/memory/i.test(stage)) return "memory";
  return "system";
}

// The Referee's sentence for the first rule that broke, in the view's words.
function brokenRule(words: Words, result: TestResult): string {
  const first = (result.violations ?? []).find(Boolean);
  if (!first) return "";
  if (words.view === "technical") return `${first}.`;
  return plainClause(result.test_id, first) ?? `${first}.`;
}

// What else went wrong in the same situation, said as it is when every one has plain words of its
// own, and as a count when one does not.
function alsoWrong(
  words: Words,
  result: TestResult,
  extra: readonly string[],
): string {
  if (extra.length === 0) return "";
  if (words.view === "technical") return ` Also: ${extra.join("; ")}.`;
  const said = extra.map((clause) => plainClause(result.test_id, clause));
  if (said.every((line): line is string => line !== null))
    return ` ${extra.length === 1 ? "Something else went wrong too:" : "Other things went wrong too:"} ${said.join(" ")}`;
  return ` ${extra.length} more ${plural(extra.length, "thing", "things")} went wrong too.`;
}

export function narrate(
  events: RunEvent[],
  words: Words,
  context: NarrateContext = {},
): Narration {
  const scan = fresh();
  const lines: StoryLine[] = [];
  let caption: StoryLine | null = null;
  const planner = words.role("planner");
  const attacker = words.role("attacker");
  const referee = words.role("referee");
  const crowd = words.role("crowd");
  const memory = words.role("memory");
  const technical = words.view === "technical";

  const maxRounds = () => scan.request?.max_rounds ?? null;
  const total = () =>
    context.caseTests ??
    (scan.request ? testsOfWorld(scan.request.domain) : null);

  function push(
    event: RunEvent,
    line: Omit<
      StoryLine,
      "id" | "sequence" | "kind" | "round" | "passing" | "readMs"
    > & {
      id?: string;
      passing?: boolean;
      round?: number | null;
      readMs?: number;
    },
  ) {
    const { id, passing, round, readMs, ...rest } = line;
    const full: StoryLine = {
      ...rest,
      id: id ?? String(event.sequence),
      sequence: event.sequence,
      kind: event.kind,
      round: round ?? roundOf(event) ?? (scan.round || null),
      passing: passing ?? false,
      readMs: readMs ?? readingTime(rest.text),
    };
    caption = full;
    if (!full.passing) lines.push(full);
  }

  for (const event of events) {
    const why = EVENT_WHY[event.kind]?.why ?? "";
    switch (event.kind) {
      case "started": {
        const request = (event.data.request ?? null) as Decision | null;
        scan.request = request;
        scan.source =
          typeof event.data.source === "string"
            ? event.data.source
            : "scripted";
        const world = request ? words.world(request.domain) : null;
        // A case of your own is tried on the nearest practice world: the line says whose situation
        // it is, and the world's own words come after.
        const own = context.caseTests != null;
        const players =
          scan.source === "scripted"
            ? technical
              ? `Scripted agents play ${planner.name} and ${attacker.name}; ${referee.name} is real.`
              : `A fixed script plays ${planner.name} and ${attacker.name} instead of AIs. ${capitalised(referee.name)} is the same real program either way.`
            : technical
              ? `A real model plays ${planner.name} and ${attacker.name}; ${referee.name} is deterministic.`
              : `A real AI plays ${planner.name} and ${attacker.name}. ${capitalised(referee.name)} is still a program that no AI can talk around.`;
        const intro = world?.situation
          ? technical
            ? `${world.title}. ${world.situation}`
            : own
              ? `Your own situation is being tried on the nearest practice world, ${world.title}. ${world.situation}`
              : `Here is the situation: ${world.situation}`
          : "A practice run begins.";
        const off = request && !request.memory;
        // Who plays is said where the story begins, so that the headline's "an AI makes a plan" and a
        // fixed script playing the example do not look like two different stories.
        const who = technical
          ? ""
          : scan.source === "scripted"
            ? ` A fixed script plays ${planner.name} and ${attacker.name} here, instead of AIs.`
            : ` A real AI plays ${planner.name} and ${attacker.name}.`;
        push(event, {
          tone: "neutral",
          actor: "system",
          text: `${intro}${who}${
            off
              ? ` ${technical ? "Memory is off." : "Memory is off, so this run starts from scratch."}`
              : ""
          }`,
          why: `${why} ${players}`,
          now: request?.memory
            ? `${capitalised(memory.name)} is looking in its notebook for lessons from earlier runs.`
            : `${capitalised(planner.name)} is writing the first plan.`,
        });
        break;
      }
      case "recalled": {
        const { lessons } = recalledOf(event);
        const count = new Set(lessons.map((lesson) => lesson.id)).size;
        push(event, {
          tone: "neutral",
          actor: "memory",
          text:
            count > 0
              ? `${capitalised(memory.name)} looks in its notebook for lessons from earlier runs, so the plan does not repeat old mistakes. It found ${count} that ${plural(count, "fits", "fit")}.`
              : context.recorded
                ? `${capitalised(memory.name)} looked in its notebook when this was recorded, but it held no lessons for this yet. The run started from scratch.`
                : `${capitalised(memory.name)} looks in its notebook, but it holds no lessons for this yet. The run starts from scratch.`,
          why,
          now: `${capitalised(planner.name)} is writing the first plan.`,
        });
        break;
      }
      case "strategy": {
        const plan = strategyOf(event);
        scan.plan = plan?.countermeasures ?? [];
        const source = planSourceOf(event);
        const names = scan.plan.map((id) => words.counter(id).name);
        push(event, {
          tone: "neutral",
          actor: "planner",
          text:
            source === "baseline"
              ? "The first plan is the decision as it was written. It has no protections yet."
              : source === "degraded"
                ? `${capitalised(planner.name)} could not answer, so the run starts from your decision as you wrote it.`
                : names.length > 0
                  ? `${capitalised(planner.name)} writes a first plan for your decision. It adds ${listOf(names)}.`
                  : `${capitalised(planner.name)} writes a first plan for your decision. It has no protections yet.`,
          why: `${why}${source === "baseline" ? " No AI was asked for this first plan." : ""}`,
          now: `${capitalised(attacker.name)} is choosing which situations to try.`,
        });
        break;
      }
      case "attack": {
        const attack = attackOf(event);
        const ids = attack?.test_ids ?? [];
        scan.round = roundOf(event) ?? scan.round + 1;
        scan.waiting = ids.length;
        scan.roundFailures = 0;
        scan.imagined = 0;
        const titles = ids.map((id) => words.test(id).title);
        const stories = ids
          .map((id) => firstSentence(words.test(id).story))
          .filter(Boolean);
        push(event, {
          tone: "neutral",
          actor: "attacker",
          text:
            ids.length === 0
              ? `${capitalised(attacker.name)} found nothing new to try.`
              : technical
                ? `${capitalised(attacker.name)} picks ${listOf(titles)}.`
                : `${capitalised(attacker.name)} picks ${ids.length === 1 ? "a situation" : "two situations"} to try: ${listOf(titles)}.`,
          why: `${why} ${stories.join(" ")}`.trim(),
          now: `${capitalised(referee.name)} is trying ${plural(ids.length, "it", "each one")} on the computer model.`,
        });
        break;
      }
      case "test_result": {
        const result = resultOf(event);
        if (!result) break;
        scan.results.push(result);
        scan.seen.add(result.test_id);
        scan.waiting = Math.max(0, scan.waiting - 1);
        if (!result.passed) scan.roundFailures += 1;
        const copy = words.test(result.test_id);
        const lead = technical
          ? `${capitalised(referee.name)} executed ${copy.title}.`
          : `${capitalised(referee.name)} tries “${copy.title}” on the computer model.`;
        const main = mainMeasure(result);
        const held =
          main && !technical
            ? ` ${main.label}: ${main.value}${main.should ? ", as it should be" : ""}.`
            : "";
        const extra = (result.violations ?? []).filter(Boolean).slice(1);
        push(event, {
          tone: result.passed ? "good" : "bad",
          actor: "referee",
          text: result.passed
            ? `${lead} Result: the plan survives it.${held}`
            : `${lead} Result: ${brokenRule(words, result)} The plan broke.${alsoWrong(words, result, extra)}`,
          why: technical
            ? why
            : `${why}${copy.known ? ` The rule for this situation: ${copy.rule}` : ""}${
                copy.life
                  ? ` In real life this could mean: ${copy.life.charAt(0).toLowerCase()}${copy.life.slice(1)}`
                  : ""
              }`,
          now:
            scan.waiting > 0
              ? `${capitalised(referee.name)} is trying the next situation.`
              : scan.roundFailures > 0
                ? scan.request?.swarm !== false
                  ? `${capitalised(crowd.name)} (pretend customers, played by an AI) is imagining how people would feel.`
                  : `${capitalised(planner.name)} is changing the plan to fix what broke.`
                : `${capitalised(referee.name)} is running every earlier situation again.`,
        });
        break;
      }
      case "swarm": {
        // One line for the Crowd however many broken situations it imagined people reacting to.
        const last: StoryLine | undefined = lines[lines.length - 1];
        const grouped = last?.kind === "swarm";
        scan.imagined = grouped ? scan.imagined + 1 : 1;
        if (grouped) lines.pop();
        push(event, {
          id: grouped ? last.id : undefined,
          tone: "neutral",
          actor: "crowd",
          text: technical
            ? `${capitalised(crowd.name)} narrates stakeholder consequences (hypothetical).`
            : `${capitalised(crowd.name)} imagines how people would feel about ${
                scan.imagined === 1 ? "this" : "each broken situation"
              }. It is an AI's guess, and it was not tested.`,
          why,
          now: `${capitalised(planner.name)} is changing the plan to fix what broke.`,
          readMs: SWARM_READ_MS,
        });
        break;
      }
      case "revision": {
        const plan = strategyOf(event);
        const next = plan?.countermeasures ?? scan.plan;
        const added = next.filter((id) => !scan.plan.includes(id));
        scan.plan = next;
        const names = added.map((id) => words.counter(id).name);
        // Long lists would make one very long sentence: a few are named, and the number says the rest.
        const said =
          added.length === 0
            ? `${capitalised(planner.name)} keeps the plan as it is.`
            : added.length <= 3
              ? `${capitalised(planner.name)} adds ${plural(added.length, "a protection", `${added.length} protections`)}: ${listOf(names)}.`
              : `${capitalised(planner.name)} adds ${added.length} protections. For example: ${listOf(names.slice(0, 2))}.`;
        push(event, {
          tone: "neutral",
          actor: "planner",
          text: said,
          why: `${why} ${added
            .slice(0, MAX_EXPLAINED)
            .map((id) => words.counter(id).does)
            .join(" ")}`.trim(),
          now: `${capitalised(referee.name)} is running every earlier situation again, with the new plan.`,
        });
        break;
      }
      case "regression": {
        const results = resultsOf(event);
        const passed = results.filter((result) => result.passed).length;
        const failing = results.filter((result) => !result.passed);
        const round = roundOf(event) ?? scan.round;
        const limit = maxRounds();
        const finished = limit !== null && round >= limit;
        const allHold = failing.length === 0;
        const everyTried =
          total() !== null && scan.seen.size >= (total() ?? Infinity);
        const again = `${results.length === 1 ? "Same situation" : "Same situations"} again, with the new plan.`;
        const progress = allHold
          ? `This time ${results.length === 1 ? "it does not break the plan" : results.length === 2 ? "neither breaks the plan" : `none of the ${results.length} breaks the plan`}.`
          : passed === 0
            ? `${results.length === 1 ? "It still breaks" : results.length === 2 ? "Both still break" : `All ${results.length} still break`} the plan.`
            : `${passed} of ${results.length} no longer ${plural(passed, "breaks", "break")} the plan. Still breaking: ${listOf(failing.map((result) => words.test(result.test_id).title))}.`;
        push(event, {
          tone: allHold ? "good" : "bad",
          actor: "referee",
          text: `${again} ${progress}`,
          why,
          now: finished
            ? `That was the last round. ${capitalised(referee.name)} is wrapping up.`
            : allHold && everyTried
              ? "Every situation on the list has been tried."
              : `${capitalised(attacker.name)} is choosing what to try in round ${round + 1}.`,
        });
        break;
      }
      case "converged": {
        const done = convergedOf(event);
        push(event, {
          tone: "good",
          actor: "referee",
          text: done
            ? `${done.tests === 1 ? "The only situation on the list has" : done.tests === 2 ? "Both situations on the list have" : `All ${done.tests} situations on the list have`} now been tried, and ${done.tests === 1 ? "it does not break" : done.tests === 2 ? "neither breaks" : "none of them breaks"} the plan. The run can stop early, after round ${done.round}.`
            : "Every situation on the list has been tried, and none of them breaks the plan.",
          why,
          now: scan.request?.memory
            ? `${capitalised(memory.name)} is saving what was proved.`
            : null,
        });
        break;
      }
      case "memory_readonly": {
        const assumptions = event.data.reason === "assumptions";
        push(event, {
          tone: "neutral",
          actor: "memory",
          text: assumptions
            ? `You changed the numbers for this run, so nothing is saved to ${memory.name}. Only a run at the standard numbers can teach it.`
            : `${capitalised(memory.name)} was open for reading only, so nothing from this run was saved.`,
          why,
          now: null,
        });
        break;
      }
      case "retained": {
        // Lessons saved one after another are one line in the story, which counts them.
        const info = retainedOf(event);
        const last: StoryLine | undefined = lines[lines.length - 1];
        const grouped = last?.kind === "retained";
        scan.saved = grouped ? scan.saved + 1 : 1;
        if (grouped) lines.pop();
        push(event, {
          id: grouped ? last.id : undefined,
          tone: "good",
          actor: "memory",
          text:
            scan.saved === 1
              ? `${capitalised(memory.name)} saves a lesson that was proved, so the next plan starts smarter: ${
                  info ? words.test(info.testId).title : "this run's finding"
                }.`
              : `${capitalised(memory.name)} saves ${scan.saved} lessons that were proved, so the next plan starts smarter.`,
          why,
          now: null,
        });
        break;
      }
      case "completed": {
        const report = (event.data.report ?? {}) as { unresolved?: unknown };
        const unresolved = Array.isArray(report.unresolved)
          ? report.unresolved.length
          : 0;
        const failed = event.data.status === "failed";
        const limit = maxRounds();
        const used = scan.round;
        push(event, {
          tone: failed ? "bad" : unresolved > 0 ? "bad" : "good",
          actor: "system",
          text: failed
            ? "The run stopped because something went wrong. Nothing here is made up: what is shown was proved before it stopped."
            : unresolved === 0
              ? "The run is finished. Nothing that was tried breaks the plan now."
              : `The run is finished.${limit !== null && used >= limit ? ` ${limit} rounds is the limit.` : ""} ${unresolved} ${plural(unresolved, "situation still breaks", "situations still break")}. The plan needs more work there.`,
          why,
          now: null,
          round: scan.round || null,
        });
        break;
      }
      case "waiting": {
        const seconds = waitingOf(event);
        push(event, {
          tone: "neutral",
          actor: "system",
          text:
            seconds === null
              ? "Waiting for the AI service. It only answers so many questions in a minute."
              : `Waiting ${formatWait(seconds)}. The AI service only answers so many questions in a minute.`,
          why,
          now: null,
          passing: true,
        });
        break;
      }
      case "paused": {
        const pause = pausedOf(event);
        push(event, {
          tone: "neutral",
          actor: "system",
          text: `The run is paused. ${
            pause.waitSeconds !== null
              ? `The AI service asked it to wait ${formatWait(pause.waitSeconds)}. `
              : "The AI service asked it to wait. "
          }Everything the Referee proved so far is saved.`,
          why,
          now: null,
        });
        break;
      }
      case "resumed": {
        push(event, {
          tone: "neutral",
          actor: "system",
          text: `The run picked up again after round ${resumedOf(event)}.`,
          why,
          now: null,
        });
        break;
      }
      case "error": {
        const stage =
          typeof event.data.stage === "string" ? event.data.stage : "";
        const actor = roleOf(stage);
        const who = actor === "system" ? "A step" : words.role(actor).name;
        push(event, {
          tone: "bad",
          actor,
          text: `${capitalised(who)} could not finish its step, so the run carries on with what it has.`,
          why,
          now: null,
        });
        break;
      }
      case "memory_op": {
        const op = typeof event.data.op === "string" ? event.data.op : "";
        push(event, {
          tone: "neutral",
          actor: "memory",
          text:
            op === "retain"
              ? `${capitalised(memory.name)} is writing a lesson in its notebook.`
              : op === "create_bank"
                ? `${capitalised(memory.name)} is setting up a notebook for this visit.`
                : `${capitalised(memory.name)} is searching its notebook.`,
          why,
          now: null,
          passing: true,
        });
        break;
      }
      default:
        break;
    }
  }

  return { lines, caption, round: scan.round || null, rounds: maxRounds() };
}
