import { ApiError } from "../api";
import {
  PLAIN_CODES,
  PLAIN_RUN,
  PLAIN_STATUS,
  RESTART_HINT,
  type PlainError,
} from "../copy/errors";
import { fill, type Fill } from "../copy/template";
import { getView, type ViewMode } from "../copy/view";
import type { Provider } from "../types";
import { isReal, providerName } from "./providers";

export type ErrorContext =
  "run" | "case" | "forget" | "memory" | "benchmark" | "health" | "evidence";

export interface FriendlyError {
  title: string;
  message: string;
  hint: string;
  offline: boolean;
}

// Step errors name the model, not the provider: the run's source says who the provider was.
const who = (source?: Provider) =>
  source && isReal(source) ? providerName(source) : "The provider";

// What the Gemini limiter says stopped it (its message holds the cause in parentheses).
function geminiCause(cause: string): string {
  const daily = /^daily cap of ([\d,]+) requests/.exec(cause);
  if (daily) return `The app's daily cap of ${daily[1]} requests is used up.`;
  const perMinute = /^([\d,]+) requests per minute/.exec(cause);
  if (perMinute)
    return `The limit of ${perMinute[1]} requests per minute is reached.`;
  if (/asked to pause/.test(cause)) return "Google asked this app to pause.";
  return `${cause}.`;
}

// A wait as a person says it: "about 12 minutes". Mirrors what the server writes into `detail`.
export function waitWords(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0)
    return "a little while";
  if (seconds < 90) return `about ${Math.round(seconds)} seconds`;
  const minutes = seconds / 60;
  if (minutes < 90) return `about ${Math.round(minutes)} minutes`;
  return `about ${Math.round(minutes / 60)} hours`;
}

const meanwhile = "The scripted agents and the recorded real run are open.";

// Every `code` the server refuses with, in this interface's own words. A code that is not here
// (an older or newer server) falls through to the status and the server's own sentence.
export const ERROR_CODES = (): string[] => Object.keys(CODE_COPY);

const CODE_COPY: Record<string, (retry: number | null) => FriendlyError> = {
  real_hourly_limit: (retry) => ({
    title: "That is this hour's real-model limit",
    message: `You have used the real-model runs this site gives a visitor each hour. The next one opens in ${waitWords(retry)}.`,
    hint: meanwhile,
    offline: false,
  }),
  real_daily_limit: (retry) => ({
    title: "That is today's real-model limit",
    message: `You have used the real-model runs this site gives a visitor in 24 hours. The next one opens in ${waitWords(retry)}.`,
    hint: meanwhile,
    offline: false,
  }),
  scripted_hourly_limit: (retry) => ({
    title: "That is a lot of runs for one hour",
    message: `The next scripted run opens in ${waitWords(retry)}.`,
    hint: "The recorded demo needs no run.",
    offline: false,
  }),
  real_budget_used: (retry) => ({
    title: "The real-model budget is used up for now",
    message: `Everyone shares one budget of model requests, and it is spent. It frees up again in ${waitWords(retry)}.`,
    hint: "The recording of a real run is available meanwhile.",
    offline: false,
  }),
  busy: () => ({
    title: "Many runs are going right now",
    message: "The queue is full, so this run could not start.",
    hint: "Try again in a minute, or use the scripted agents.",
    offline: false,
  }),
  benchmark_disabled: () => ({
    title: "Benchmarks are for the site's owner",
    message: "Running a benchmark spends a great deal of the shared budget.",
    hint: "The published benchmarks are in the Lab.",
    offline: false,
  }),
  provider_disabled: () => ({
    title: "That model is not offered here",
    message: "This site runs Gemini and the scripted agents.",
    hint: "Choose Real model or Scripted.",
    offline: false,
  }),
  body_too_large: () => ({
    title: "That decision is too long to send",
    message: "A run request may be at most 64 KB.",
    hint: "Shorten the decision, the success measure or the guardrails.",
    offline: false,
  }),
  rate_limited: (retry) => ({
    title: "Too many requests at once",
    message: `Wait ${waitWords(retry)} and try again.`,
    hint: "",
    offline: false,
  }),
  unavailable: () => ({
    title: "The server is restarting",
    message: "It will be back in a few seconds.",
    hint: "A run that was going is saved: reload to find it.",
    offline: false,
  }),
  too_many_attempts: (retry) => ({
    title: "Too many access codes were tried",
    message: `This network tried several codes that did not match. It can try again in ${waitWords(retry)}.`,
    hint: "Everything that needs no code still works.",
    offline: false,
  }),
  memory_query_limit: (retry) => ({
    title: "That is a lot of different memory searches",
    message: `This site lets a visitor try a few different memory searches an hour, and they are used. The next one opens in ${waitWords(retry)}.`,
    hint: "The Memory Vault shows the whole bank without a search.",
    offline: false,
  }),
  not_your_run: () => ({
    title: "That run belongs to another visitor",
    message: "Only the visitor who started a run can resume it.",
    hint: "Start a run of your own from the Home.",
    offline: false,
  }),
  case_hourly_limit: (retry) => ({
    title: "That is this hour's limit for reading cases",
    message: `You have had as many cases read this hour as this site gives a visitor. The next one opens in ${waitWords(retry)}.`,
    hint: "A case already read can still be run, and the five worlds need no reading.",
    offline: false,
  }),
  case_daily_limit: (retry) => ({
    title: "That is today's limit for reading cases with a real model",
    message: `You have had as many cases read by a real model in 24 hours as this site gives a visitor. The next one opens in ${waitWords(retry)}.`,
    hint: "The scripted analyst reads a case with no model, a case already read can still be run, and the five worlds need no reading.",
    offline: false,
  }),
  case_gone: () => ({
    title: "That reading of your case is no longer available",
    message:
      "A reading lasts an hour and belongs to the visit that asked for it.",
    hint: "Read the case again: your text is still in the box.",
    offline: false,
  }),
  forget_rate_limited: (retry) => ({
    title: "That is a lot of requests to delete data",
    message: `Wait ${waitWords(retry)} and try again.`,
    hint: "The refused request deleted nothing.",
    offline: false,
  }),
  run_in_progress: () => ({
    title: "A run of yours is still going",
    message: "Wait for it to finish, then delete your data.",
    hint: "Nothing was deleted.",
    offline: false,
  }),
  not_a_visitor: () => ({
    title: "There is nothing of yours to delete here",
    message: "Deleting your data is for visitors of the public site.",
    hint: "",
    offline: false,
  }),
};

const asFriendly = (
  copy: PlainError,
  values: Fill = {},
  offline = false,
): FriendlyError => ({
  title: copy.title,
  message: fill(copy.message, values),
  hint: copy.hint,
  offline,
});

// The Plain view's version of a failed request: what happened, whether anything was lost, and what
// to do next, in the words of copy/errors.ts.
function describePlain(error: unknown, context: ErrorContext): FriendlyError {
  const status = error instanceof ApiError ? error.status : -1;
  const detail = error instanceof ApiError ? error.message : "";
  const code = error instanceof ApiError ? error.code : "";
  if (status === 0) return asFriendly(PLAIN_STATUS.unreachable, {}, true);
  if (code === "unavailable" && context !== "run")
    return asFriendly({
      ...PLAIN_CODES.unavailable,
      hint: RESTART_HINT[context] ?? RESTART_HINT.other,
    });
  if (Object.hasOwn(PLAIN_CODES, code))
    return asFriendly(PLAIN_CODES[code], {
      wait: waitWords(error instanceof ApiError ? error.retryAfter : null),
    });
  if (status === 429) return asFriendly(PLAIN_STATUS.slowDown);
  if (/(GEMINI|GROQ)_API_KEY/.test(detail))
    return asFriendly(PLAIN_STATUS.noAiKey);
  if (/HINDSIGHT_API_KEY/.test(detail))
    return asFriendly(PLAIN_STATUS.noMemoryKey);
  if (context === "memory" && status === 503)
    return asFriendly(PLAIN_STATUS.memoryDown);
  if (context === "evidence" && status === 404)
    return asFriendly(PLAIN_STATUS.evidenceMissing);
  if (status === 404) return asFriendly(PLAIN_STATUS.notFound);
  if (status === 422)
    return {
      ...asFriendly(PLAIN_STATUS.rejected),
      message: detail || PLAIN_STATUS.rejected.message,
    };
  return asFriendly(PLAIN_STATUS.other);
}

// Backend details are shown as plain, actionable sentences; raw text never reaches the page.
export function describeError(
  error: unknown,
  context: ErrorContext,
  view: ViewMode = getView(),
): FriendlyError {
  if (view === "plain") return describePlain(error, context);
  const status = error instanceof ApiError ? error.status : -1;
  const detail = error instanceof ApiError ? error.message : "";
  const code = error instanceof ApiError ? error.code : "";

  if (status === 0)
    return {
      title: "Can’t reach the backend",
      message: "The Tailgate API did not answer on /api.",
      hint: "Start it with make dev (port 8000), or use the recorded demo, which runs fully offline.",
      offline: true,
    };
  if (Object.hasOwn(CODE_COPY, code))
    return CODE_COPY[code](error instanceof ApiError ? error.retryAfter : null);
  if (status === 429) {
    const gemini = /Gemini/.test(detail);
    return {
      title: gemini
        ? "The request limit needs a moment"
        : "The free tier needs a moment",
      message:
        detail ||
        (gemini
          ? "The Gemini request limit is reached for now."
          : "The Groq free tier is used up for now."),
      hint: "",
      offline: false,
    };
  }
  const key = /(GEMINI|GROQ)_API_KEY/.exec(detail);
  if (key)
    return {
      title: "The real model is unavailable",
      message: `This server has no ${key[1] === "GEMINI" ? "Gemini" : "Groq"} key, so the real model cannot run.`,
      hint: `Choose the scripted agents (always labelled), or set ${key[0]} and restart the backend.`,
      offline: false,
    };
  if (/HINDSIGHT_API_KEY/.test(detail))
    return {
      title: "Memory is unavailable",
      message: "This server has no Hindsight key, so Memory ON cannot run.",
      hint: "Run with Memory OFF, or set HINDSIGHT_API_KEY and restart the backend.",
      offline: false,
    };
  if (context === "memory" && status === 503)
    return {
      title: "Hindsight did not answer",
      message:
        "The memory service is configured but could not be reached, or no memory bank exists yet. Nothing was invented.",
      hint: "Run a simulation with Memory ON to create the bank, or try again in a moment.",
      offline: false,
    };
  if (context === "evidence" && status === 404)
    return {
      title: "This backend has no benchmark evidence endpoint",
      message: "It is older than this screen, so nothing can be shown here.",
      hint: "Restart the API from the current code (make dev).",
      offline: false,
    };
  if (status === 404)
    return {
      title:
        context === "benchmark" ? "Benchmark not found" : "Record not found",
      message:
        context === "benchmark"
          ? "No benchmark with that ID exists on this server or under results/."
          : "The backend has no record with that ID.",
      hint:
        context === "benchmark"
          ? "Check the ID, or start a benchmark below."
          : "Start a new run from the Decision Studio.",
      offline: false,
    };
  if (status === 422)
    return {
      title: "That input can’t be simulated",
      message: detail || "The backend rejected the request.",
      hint: "Adjust the highlighted field and try again.",
      offline: false,
    };
  return {
    title: "The backend reported an error",
    message: detail || "Something went wrong while talking to the backend.",
    hint: "Check the backend logs, then try again.",
    offline: false,
  };
}

// The backend writes waits like "3h12m0s"; people read "3 h 12 min".
export function readableWait(text: string): string {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text.trim());
  if (!match || !match[0]) return text;
  const [, hours, minutes, seconds] = match;
  const parts = [
    hours && `${Number(hours)} h`,
    minutes && Number(minutes) > 0 && `${Number(minutes)} min`,
    !hours && seconds && Number(seconds) > 0 && `${Number(seconds)} s`,
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : "0 s";
}

const clamp = (text: string, limit = 280) =>
  text.length > limit ? `${text.slice(0, limit - 1)}…` : text;

// The Plain view's version of an error a run reported about one of its steps.
function describePlainRun(message: string): FriendlyError {
  const run = PLAIN_RUN;
  if (/^Server restarted before this run finished/i.test(message))
    return asFriendly({ ...run.restarted });
  if (/reached its time limit/i.test(message))
    return asFriendly({ ...run.timeLimit });
  if (/^memory recall/i.test(message))
    return asFriendly({ ...run.recallFailed });
  if (/^memory retain/i.test(message)) return asFriendly({ ...run.saveFailed });
  if (/^Run setup failed/i.test(message))
    return asFriendly({ ...run.setupFailed, message });
  if (/(Gemini|Groq) rejected the API key/i.test(message))
    return asFriendly({ ...run.keyRefused });
  const quota = /free-tier quota is used up(?:; about (\S+) until)?/i.exec(
    message,
  );
  if (quota)
    return asFriendly(
      {
        title: run.allowanceUsed.title,
        message: quota[1]
          ? run.allowanceUsed.messageWait
          : run.allowanceUsed.messageNone,
        hint: run.allowanceUsed.hint,
      },
      { wait: quota[1] ? `about ${readableWait(quota[1])}` : "" },
    );
  const limit =
    /Gemini request limit reached \(([^)]+)\)(?:; about (\S+) until)?/i.exec(
      message,
    );
  if (limit) {
    const cause = limit[1];
    const daily = /^daily cap of ([\d,]+) requests/.exec(cause);
    const perMinute = /^([\d,]+) requests per minute/.exec(cause);
    const first = daily
      ? fill(run.limitReached.daily, { n: daily[1] })
      : perMinute
        ? fill(run.limitReached.perMinute, { n: perMinute[1] })
        : /asked to pause/.test(cause)
          ? run.limitReached.paused
          : "";
    const next = limit[2]
      ? fill(run.limitReached.next, { wait: `about ${readableWait(limit[2])}` })
      : run.limitReached.none;
    return asFriendly({
      title: run.limitReached.title,
      message: `${first} ${next}`.trim(),
      hint: run.limitReached.hint,
    });
  }
  if (/still rate limited/i.test(message))
    return asFriendly({ ...run.slowedDown });
  if (/not available to this key/i.test(message))
    return asFriendly({ ...run.notAvailable, message: clamp(message) });
  return asFriendly({ ...run.step, message: clamp(message) });
}

// Run-level errors carry the failing stage, e.g. "memory recall: StepError".
export function describeRunError(
  message: string,
  source?: Provider,
  view: ViewMode = getView(),
): FriendlyError {
  if (view === "plain") return describePlainRun(message);
  if (/^Server restarted before this run finished/i.test(message))
    return {
      title: "The server restarted during this run",
      message:
        "Everything it proved before the restart is saved and still valid.",
      hint: "Resume continues from there; nothing already proved runs again.",
      offline: false,
    };
  if (/reached its time limit/i.test(message))
    return {
      title: "The run reached its time limit",
      message:
        "Runs on this site have a time limit. What it proved before then is saved below.",
      hint: "Start a new run, or use the scripted agents, which take seconds.",
      offline: false,
    };
  if (/^memory recall/i.test(message))
    return {
      title: "Hindsight recall failed",
      message:
        "The run continued without recalled lessons, so memory had no effect on it.",
      hint: "Check that HINDSIGHT_API_KEY is valid and Hindsight is reachable.",
      offline: false,
    };
  if (/^memory retain/i.test(message))
    return {
      title: "A lesson could not be stored",
      message: "Hindsight rejected or did not answer a verified lesson.",
      hint: "The verified evidence above is unaffected. Retry with Memory ON.",
      offline: false,
    };
  if (/^Run setup failed/i.test(message))
    return {
      title: "The run could not start",
      message,
      hint: "Check the backend logs and the provider settings, then start again.",
      offline: false,
    };
  const rejected = /(Gemini|Groq) rejected the API key/i.exec(message);
  if (rejected)
    return {
      title: `${rejected[1]} rejected the API key`,
      message: "The provider refused the key, so no model request could run.",
      hint: `Check ${/check (\w+_API_KEY)/i.exec(message)?.[1] ?? "the API key"} in .env and restart the backend. Nothing was invented; the scripted agents need no key.`,
      offline: false,
    };
  const quota = /free-tier quota is used up(?:; about (\S+) until)?/i.exec(
    message,
  );
  if (quota)
    return {
      title: "The Groq free-tier quota is used up",
      message: quota[1]
        ? `The next model request is possible in about ${readableWait(quota[1])}.`
        : "No model request is possible right now.",
      hint: "Nothing was invented. Use the scripted agents, which need no quota, or try again after the quota refills.",
      offline: false,
    };
  const limit =
    /Gemini request limit reached \(([^)]+)\)(?:; about (\S+) until)?/i.exec(
      message,
    );
  if (limit)
    return {
      title: "The Gemini request limit is reached",
      message: `${geminiCause(limit[1])} ${
        limit[2]
          ? `The next model request is possible in about ${readableWait(limit[2])}.`
          : "No model request is possible right now."
      }`,
      hint: "Nothing was invented. The run is saved: resume it once the limit allows, or use the scripted agents, which need no requests.",
      offline: false,
    };
  if (/still rate limited/i.test(message))
    return {
      title: "The model kept rate limiting the run",
      message: `${who(source)} refused the requests repeatedly, so this step could not finish.`,
      hint: "Wait a little and try again, or use the scripted agents.",
      offline: false,
    };
  if (/not available to this key/i.test(message))
    return {
      title: "The model is not available to this API key",
      message: clamp(message),
      hint: "Check the model name and the key in the backend settings.",
      offline: false,
    };
  return {
    title: "A step reported a problem",
    message: clamp(message),
    hint: "The deterministic checks that did run are still valid.",
    offline: false,
  };
}
