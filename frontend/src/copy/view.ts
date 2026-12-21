import { useSyncExternalStore } from "react";

// Which words the interface speaks. Plain is the default: everyday words for everyone. Technical
// keeps the builders' names (Strategist, Nemesis, test ids, plan versions) for experts and judges.
// The choice is remembered; `?view=technical` asks for it on one page load (for screenshots and
// tests) without changing what was remembered.
export type ViewMode = "plain" | "technical";

export const VIEW_KEY = "tailgate.view";

const valid = (value: unknown): value is ViewMode =>
  value === "plain" || value === "technical";

function initial(): ViewMode {
  if (typeof window === "undefined") return "plain";
  try {
    const asked = new URLSearchParams(window.location.search).get("view");
    if (valid(asked)) return asked;
    const saved = window.localStorage.getItem(VIEW_KEY);
    if (valid(saved)) return saved;
  } catch {
    // A browser that blocks storage keeps the default.
  }
  return "plain";
}

let current: ViewMode = initial();
const listeners = new Set<() => void>();

function reflect() {
  if (typeof document !== "undefined")
    document.documentElement.dataset.view = current;
}
reflect();

export const getView = (): ViewMode => current;

export function setView(next: ViewMode, { remember = true } = {}) {
  if (next === current) return;
  current = next;
  reflect();
  if (remember && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(VIEW_KEY, next);
      // The page was opened with ?view=...: a choice made on the page replaces it.
      const url = new URL(window.location.href);
      if (url.searchParams.has("view")) {
        url.searchParams.delete("view");
        window.history.replaceState(null, "", url);
      }
    } catch {
      // The choice still holds for this visit.
    }
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useView = (): ViewMode =>
  useSyncExternalStore(subscribe, getView, () => "plain");
