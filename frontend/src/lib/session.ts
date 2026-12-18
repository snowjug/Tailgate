import type { Decision, RunEvent, RunRecord } from "../types";

export interface Chapter {
  key: string;
  label: string;
  decision: Decision | null;
  record: RunRecord | null;
  revealed: number;
  liveId: string | null;
  starting: boolean;
  notice: string | null;
}

export interface Session {
  origin: "recorded" | "live" | null;
  story: boolean;
  // Two runs of one decision started together: chapter 0 is Memory OFF, chapter 1 is Memory ON.
  pair: boolean;
  chapters: Chapter[];
  active: number;
  // The chapter the story is auto-playing; manual navigation never moves it.
  frontier: number;
  paused: boolean;
  fast: boolean;
  // Playback speed of the paced reveal; 1 is the natural pace.
  speed: number;
}

export type SessionAction =
  | {
      type: "begin";
      origin: "recorded" | "live";
      story: boolean;
      pair?: boolean;
      chapters: Chapter[];
      active?: number;
    }
  | { type: "starting"; index: number }
  | { type: "attach"; index: number; record: RunRecord }
  | { type: "events"; index: number; events: RunEvent[] }
  | { type: "merge"; index: number; record: RunRecord }
  | { type: "settled"; index: number }
  | { type: "reconnect"; index: number }
  | { type: "notice"; index: number; message: string | null }
  | { type: "reveal"; index: number; upTo: number }
  | { type: "select"; index: number }
  | { type: "advance"; index: number }
  | { type: "skip" }
  | { type: "pause"; paused: boolean }
  | { type: "seek"; index: number; upTo: number }
  | { type: "speed"; speed: number };

export const SPEEDS = [0.5, 1, 2] as const;

export const emptySession: Session = {
  origin: null,
  story: false,
  pair: false,
  chapters: [],
  active: 0,
  frontier: 0,
  paused: false,
  fast: false,
  speed: 1,
};

const TERMINAL: RunRecord["status"][] = ["completed", "failed", "interrupted"];

export function newChapter(
  key: string,
  label: string,
  source: { decision?: Decision; record?: RunRecord } = {},
): Chapter {
  return {
    key,
    label,
    decision: source.decision ?? null,
    record: source.record ?? null,
    revealed: 0,
    liveId: null,
    starting: false,
    notice: null,
  };
}

export function mergeEvents(
  existing: RunEvent[],
  incoming: RunEvent[],
): RunEvent[] {
  const bySequence = new Map(existing.map((event) => [event.sequence, event]));
  for (const event of incoming) bySequence.set(event.sequence, event);
  return [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
}

function isTerminal(chapter: Chapter): boolean {
  const { record } = chapter;
  return (
    record !== null &&
    (TERMINAL.includes(record.status) ||
      record.events.some((event) => event.kind === "completed"))
  );
}

export function isFinished(chapter: Chapter): boolean {
  return (
    isTerminal(chapter) &&
    chapter.record !== null &&
    chapter.revealed >= chapter.record.events.length
  );
}

function update(
  state: Session,
  index: number,
  change: (chapter: Chapter) => Chapter,
): Session {
  if (!state.chapters[index]) return state;
  return {
    ...state,
    chapters: state.chapters.map((chapter, position) =>
      position === index ? change(chapter) : chapter,
    ),
  };
}

export function sessionReducer(state: Session, action: SessionAction): Session {
  switch (action.type) {
    case "begin":
      return {
        origin: action.origin,
        story: action.story,
        pair: action.pair ?? false,
        chapters: action.chapters,
        active: action.active ?? 0,
        frontier: action.active ?? 0,
        paused: false,
        fast: false,
        speed: state.speed,
      };
    case "starting":
      return update(state, action.index, (chapter) => ({
        ...chapter,
        starting: true,
        notice: null,
      }));
    case "attach":
      return update(state, action.index, (chapter) => ({
        ...chapter,
        record: action.record,
        revealed: 0,
        starting: false,
        notice: null,
        liveId: TERMINAL.includes(action.record.status)
          ? null
          : action.record.id,
      }));
    case "events":
      return update(state, action.index, (chapter) =>
        chapter.record
          ? {
              ...chapter,
              record: {
                ...chapter.record,
                events: mergeEvents(chapter.record.events, action.events),
              },
            }
          : chapter,
      );
    case "merge":
      return update(state, action.index, (chapter) => ({
        ...chapter,
        record: {
          ...action.record,
          events: mergeEvents(
            chapter.record?.events ?? [],
            action.record.events,
          ),
        },
      }));
    case "settled":
      return update(state, action.index, (chapter) => ({
        ...chapter,
        liveId: null,
      }));
    case "reconnect":
      return update(state, action.index, (chapter) => ({
        ...chapter,
        notice: null,
        liveId: chapter.record?.id ?? null,
      }));
    case "notice":
      return update(state, action.index, (chapter) => ({
        ...chapter,
        starting: false,
        notice: action.message,
      }));
    case "reveal":
      return update(state, action.index, (chapter) => ({
        ...chapter,
        revealed: Math.min(
          Math.max(chapter.revealed, action.upTo),
          chapter.record?.events.length ?? 0,
        ),
      }));
    case "select": {
      const target = state.chapters[action.index];
      return target && (target.record || target.starting)
        ? { ...state, active: action.index }
        : state;
    }
    case "advance": {
      const target = state.chapters[action.index];
      return target && (target.record || target.starting)
        ? { ...state, active: action.index, frontier: action.index }
        : state;
    }
    case "skip": {
      const everything = state.origin === "recorded" && state.story;
      const last = state.chapters.length - 1;
      return {
        ...state,
        fast: true,
        paused: false,
        active: everything ? last : state.active,
        frontier: everything ? last : state.frontier,
        chapters: state.chapters.map((chapter, position) =>
          everything || position === state.active
            ? { ...chapter, revealed: chapter.record?.events.length ?? 0 }
            : chapter,
        ),
      };
    }
    case "pause":
      return { ...state, paused: action.paused };
    case "seek": {
      // Scrubbing or stepping is exact, may go backwards, and stops the paced reveal.
      const target = update(state, action.index, (chapter) => ({
        ...chapter,
        revealed: Math.min(
          Math.max(0, action.upTo),
          chapter.record?.events.length ?? 0,
        ),
      }));
      return { ...target, paused: true, fast: false };
    }
    case "speed":
      return { ...state, speed: action.speed };
  }
}
