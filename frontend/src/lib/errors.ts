import { ApiError } from "../api";

export type ErrorContext = "run" | "memory" | "benchmark" | "health";

export interface FriendlyError {
  title: string;
  message: string;
  hint: string;
  offline: boolean;
}

// Backend details are shown as plain, actionable sentences; raw text never reaches the page.
export function describeError(
  error: unknown,
  context: ErrorContext,
): FriendlyError {
  const status = error instanceof ApiError ? error.status : -1;
  const detail = error instanceof ApiError ? error.message : "";

  if (status === 0)
    return {
      title: "Can’t reach the backend",
      message: "The Tailgate API did not answer on /api.",
      hint: "Start it with make dev (port 8000), or use the recorded demo, which runs fully offline.",
      offline: true,
    };
  if (/GROQ_API_KEY/.test(detail))
    return {
      title: "The real model is unavailable",
      message: "This server has no Groq key, so the real model cannot run.",
      hint: "Choose the scripted agents (always labelled), or set GROQ_API_KEY and restart the backend.",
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

// Run-level errors carry the failing stage, e.g. "memory recall: StepError".
export function describeRunError(message: string): FriendlyError {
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
  return {
    title: "A step reported a problem",
    message,
    hint: "The deterministic checks that did run are still valid.",
    offline: false,
  };
}
