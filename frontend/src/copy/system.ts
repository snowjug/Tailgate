import type { Health, MemoryMode, Quota } from "../types";
import type { ViewMode } from "./view";

// What the interface says about the system behind it: Memory, the AI service, the allowance of
// requests and where a visitor's text goes. Each function gives the Plain words or, in the Technical
// view, the words the product has always used.

const number = (value: number): string =>
  Math.round(value).toLocaleString("en-US");

const plain = (view: ViewMode): boolean => view === "plain";

export function memoryLine(
  view: ViewMode,
  mode: MemoryMode | undefined,
): string {
  switch (mode) {
    case "per-visitor":
      return plain(view)
        ? "Before round 1, Memory looks up lessons from the shared notebook (which you can only read) and from your own. Any new lesson the Referee proves goes in your own notebook."
        : "Recalls verified lessons before round 1 (curated, read-only, plus your own) and stores new ones the Verifier proved in your own bank.";
    case "curated-readonly":
      return plain(view)
        ? "Before round 1, Memory looks up lessons from the shared notebook, which you can only read. Nothing you run is saved on this site."
        : "Recalls the curated verified lessons (read-only) before round 1. Nothing you run is stored on this site.";
    case "off":
      return "";
    default:
      return plain(view)
        ? "Before round 1, Memory looks up proven lessons, and it saves any new lesson the Referee proves."
        : "Recalls verified lessons before round 1 and stores new ones the Verifier proved.";
  }
}

export const bankKeptLine = (view: ViewMode, hours: number): string =>
  plain(view)
    ? `Your own notebook is deleted after ${hours} hours without use.`
    : `Your own bank is deleted after ${hours} hours without use.`;

export function vaultScopeLine(
  view: ViewMode,
  scope: "curated" | "owner" | null,
  visitor: { mode: MemoryMode; has_bank: boolean; lessons: number } | null,
): string {
  const lessons = (count: number) => `${count} lesson${count === 1 ? "" : "s"}`;
  if (plain(view)) {
    if (scope === "owner")
      return "Showing this server's notebook. Your runs write to it.";
    if (scope !== "curated") return "Showing this server's notebook.";
    if (!visitor || visitor.mode !== "per-visitor")
      return "Showing the shared notebook, which you can only read. Nothing you run is saved here.";
    return visitor.has_bank
      ? `Showing the shared notebook, which you can only read. Your own notebook holds ${lessons(visitor.lessons)} and is not shown here.`
      : "Showing the shared notebook, which you can only read. You have no notebook of your own yet.";
  }
  if (scope === "owner")
    return "Showing this server's bank. Your runs write to it.";
  if (scope !== "curated") return "Showing this server's bank.";
  if (!visitor || visitor.mode !== "per-visitor")
    return "Showing the curated bank, read-only. Nothing you run is stored here.";
  return visitor.has_bank
    ? `Showing the curated bank, read-only. Your own bank holds ${lessons(visitor.lessons)} and is not drawn here.`
    : "Showing the curated bank, read-only. You have no bank of your own yet.";
}

export function memoryLamp(view: ViewMode, health: Health | null): string {
  if (!health?.memory_configured)
    return plain(view) ? "not set up on this server" : "no Hindsight key";
  switch (health.memory_mode) {
    case "per-visitor":
      return plain(view)
        ? "ready: the shared notebook (read-only) and your own"
        : "Hindsight is ready: the curated bank (read-only) and your own";
    case "curated-readonly":
      return plain(view)
        ? "ready: the shared notebook, read-only"
        : "Hindsight is ready: the curated bank, read-only";
    default:
      return plain(view) ? "ready" : "Hindsight is ready";
  }
}

export function privacyLine(
  view: ViewMode,
  days: number | undefined,
  launch: { real: boolean; memory: boolean },
): string {
  const kept = days ? `kept ${days} days` : "kept for a while";
  if (plain(view)) {
    const sent = [
      launch.real ? "an AI service run by Google" : "",
      launch.memory ? "Memory's notebook service" : "",
    ].filter(Boolean);
    return sent.length
      ? `Your text is sent to ${sent.join(" and ")} and ${kept}.`
      : `Your text stays on this server and is ${kept}.`;
  }
  const sent = [
    launch.real ? "Google Gemini" : "",
    launch.memory ? "Hindsight" : "",
  ].filter(Boolean);
  return sent.length
    ? `Your text is sent to ${sent.join(" and ")} and ${kept}.`
    : `Your text stays on this server and is ${kept}.`;
}

// The allowance of AI requests. Gemini's numbers are caps this app sets and counts for itself.
const ownCap = (quota: Quota): boolean =>
  (quota.provider ?? "groq") === "gemini";

export function quotaLine(view: ViewMode, quota: Quota): string {
  if (plain(view))
    return `About ${number(quota.remaining)} of ${number(quota.limit)} AI requests are left today.`;
  return ownCap(quota)
    ? `Gemini daily cap: ${number(quota.remaining)} of ${number(quota.limit)} requests left`
    : `Groq free tier: about ${number(quota.remaining)} of ${number(quota.limit)} requests left today`;
}

export function lowQuotaWords(
  view: ViewMode,
  quota: Quota,
): { title: string; speech: string } {
  const left = number(quota.remaining);
  if (plain(view))
    return {
      title: `Only ${left} of ${number(quota.limit)} AI requests are left in today's shared allowance, and a run may pause when it is used up. A fixed script needs none.`,
      speech:
        "Only a few AI requests are left in today's shared allowance, and a run may pause when it is used up.",
    };
  return ownCap(quota)
    ? {
        title: `Only ${left} of ${number(quota.limit)} requests are left under this app's daily Gemini cap, and a run may pause when it is reached. The scripted agents need no requests.`,
        speech:
          "Only a few Gemini requests are left under this app's daily cap; a run may pause when it is reached.",
      }
    : {
        title: `About ${left} model requests remain, and the owner keeps a reserve for the demo. A real-model run may stop with a quota message. The scripted agents need no quota.`,
        speech:
          "Only a few model requests are left today; the owner keeps a reserve for the demo and a run may stop with a quota message.",
      };
}

// What a run says while the AI service holds it back.
export function limitWords(view: ViewMode, source: string) {
  if (plain(view))
    return {
      pausedTitle: "Paused: the AI service needs a rest",
      resume: "Carry on once the AI service allows more requests.",
      waitingFor: "the AI service",
      waitingDetail:
        "The AI service only answers so many requests at a time. The run carries on by itself.",
    };
  return source === "gemini"
    ? {
        pausedTitle: "Paused at the Gemini request limit",
        resume: "Resume once the request limit allows it.",
        waitingFor: "the Gemini request limit",
        waitingDetail:
          "A request limit holds the next request back. The run continues by itself.",
      }
    : {
        pausedTitle: "Paused for the Groq free tier",
        resume: "Resume once the free tier has refilled.",
        waitingFor: "the Groq free tier",
        waitingDetail:
          "The free tier limits how fast requests may go. The run continues by itself.",
      };
}

export interface LampWords {
  key: string;
  name: string;
  text: string;
}

// The four status lamps in the header.
export function lampWords(
  view: ViewMode,
  state: {
    connection: "checking" | "ready" | "offline" | "static";
    online: boolean;
    memory: string;
    model: string | null;
    quota: string | null;
  },
): LampWords[] {
  if (plain(view))
    return [
      {
        key: "backend",
        name: "Server",
        text:
          state.connection === "ready"
            ? "ready"
            : state.connection === "offline"
              ? "cannot be reached"
              : state.connection === "static"
                ? "none: this page plays saved copies"
                : "checking",
      },
      {
        key: "memory",
        name: "Memory",
        text: state.online ? state.memory : "unavailable",
      },
      {
        key: "model",
        name: "AI",
        text: state.online
          ? state.model
            ? "a real AI can play"
            : "no AI set up: a fixed script plays"
          : "unavailable",
      },
      { key: "quota", name: "Allowance", text: state.quota ?? "not reported" },
    ];
  return [
    {
      key: "backend",
      name: "Backend",
      text:
        state.connection === "ready"
          ? "connected"
          : state.connection === "offline"
            ? "offline"
            : state.connection === "static"
              ? "none: this page replays records"
              : "checking",
    },
    {
      key: "memory",
      name: "Memory",
      text: state.online ? state.memory : "unavailable",
    },
    {
      key: "model",
      name: "Model",
      text: state.online
        ? (state.model ?? "no model key: scripted agents only")
        : "unavailable",
    },
    { key: "quota", name: "Quota", text: state.quota ?? "not reported" },
  ];
}

export const LAMPS_LABEL: Record<ViewMode, string> = {
  plain: "Status",
  technical: "System status",
};

// The badge that says which world this page is in: its word, a few plain words beside it on a wide
// screen, and the sentence that explains it.
export function worldWords(
  view: ViewMode,
  kind: "live" | "replay" | "offline" | "checking",
  detail: { liveUrl?: string; model?: string | null; memory?: string },
): { word: string; note: string; sentence: string } {
  if (kind === "replay")
    return {
      word: "REPLAY",
      note: plain(view) ? "a saved copy, nothing runs here" : "",
      sentence: plain(view)
        ? `A saved copy of recorded runs and the published tests: nothing runs here and no AI is called.${detail.liveUrl ? " The live site runs a real AI with Memory." : ""}`
        : detail.liveUrl
          ? "An offline replay of recorded runs and the published benchmarks: nothing runs here and no model is called. The live site runs a real model with memory."
          : "An offline replay of recorded runs and the published benchmarks: nothing runs here and no model is called.",
    };
  if (kind === "offline")
    return {
      word: "OFFLINE",
      note: plain(view) ? "the server cannot be reached" : "",
      sentence: plain(view)
        ? "Tailgate cannot reach its server, so nothing can run now. Recordings still play."
        : "The backend cannot be reached, so nothing runs now. Recordings still play.",
    };
  if (kind === "checking")
    return {
      word: "CONNECTING",
      note: "",
      sentence: plain(view)
        ? "Asking the server what it can do."
        : "Asking the backend what it can do.",
    };
  const real = plain(view)
    ? detail.model
      ? "A real AI can play."
      : "No AI is set up here, so a fixed script plays."
    : detail.model
      ? `Real model: ${detail.model}.`
      : "No model key here: the agents are scripted.";
  return {
    word: plain(view) ? "ONLINE" : "LIVE",
    note: plain(view) ? "the app is ready" : "",
    sentence: plain(view)
      ? `This server is running Tailgate now. ${real} Memory: ${detail.memory}.`
      : `This server runs the agents now. ${real} Memory: ${detail.memory}.`,
  };
}

// "about 10 to 20": what comparing with and without Memory costs from the shared AI budget.
export const pairCost = (view: ViewMode): string =>
  plain(view) ? "about 10 to 20 AI requests" : "about 10–20 requests";

// The one short line under the Memory choice.
export function memoryCaption(
  view: ViewMode,
  choice: "off" | "on" | "both",
  onLine: string,
): string {
  if (choice === "off")
    return plain(view)
      ? "Starts blank: Memory is not used and nothing is saved."
      : "Starts blank. Nothing is recalled and nothing is stored.";
  if (choice === "on") return onLine;
  return plain(view)
    ? "The same decision twice, once without Memory and once with it, side by side. A pair of runs, not a test of the whole app."
    : "The same decision twice, Memory OFF and ON, side by side. One pair of runs, not a benchmark.";
}

// Why comparing cannot start now.
export function pairShort(
  view: ViewMode,
  left: number,
  windowName: "this hour" | "in 24 hours",
  next: string | null,
): string {
  const tail = next === null ? "" : ` The next slot opens in ${next}.`;
  return plain(view)
    ? `Comparing needs two runs and you have ${left} left ${windowName}.${tail}`
    : `Both needs two runs and you have ${left} left ${windowName}.${tail}`;
}

export function pairBudget(
  view: ViewMode,
  remaining: number,
  each: number,
  reserve: number,
): string {
  const need = 2 * each;
  if (plain(view))
    return `The shared AI budget cannot cover two runs now: ${number(remaining)} requests are left and a pair needs about ${need}${reserve ? `, with ${reserve} kept for the owner` : ""}.`;
  return `The real-model budget cannot cover two runs now: ${number(remaining)} requests are left and a pair needs about ${need}${reserve ? `, with ${reserve} kept for the owner` : ""}.`;
}
