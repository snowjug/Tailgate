import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { api } from "../api";
import { describeError } from "../lib/errors";
import { domainLabel } from "../lib/labels";
import { nowStatus, storyProgress } from "../lib/narrative";
import { CHAPTER_HOLD_MS, isWaitingForModel, revealDelay } from "../lib/pacing";
import { storyDecisions } from "../lib/scenarios";
import { deriveRun } from "../lib/runView";
import { loadRecording, type Recording } from "../recordings";
import {
  emptySession,
  isFinished,
  newChapter,
  sessionReducer,
} from "../lib/session";
import type { Decision, Provider, RunEvent } from "../types";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

const STORY_LABELS = ["E-commerce", "Ticket booking"];
// How long the page keeps asking for a stream that was cut (a restart, a deploy): 30 tries, 2 s apart.
const STREAM_RETRY_MS = 2000;
const STREAM_RETRIES = 30;

function parseEvent(raw: string): RunEvent | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" &&
      value !== null &&
      "sequence" in value &&
      "kind" in value
      ? (value as RunEvent)
      : null;
  } catch {
    return null;
  }
}

export type RunSession = ReturnType<typeof useRunSession>;

export function useRunSession() {
  const [session, dispatch] = useReducer(sessionReducer, emptySession);
  const reduced = usePrefersReducedMotion();
  const lastReveal = useRef(0);
  const chapter = session.chapters[session.active] ?? null;

  const views = useMemo(
    () =>
      session.chapters.map((entry) => deriveRun(entry.record, entry.revealed)),
    [session.chapters],
  );
  const view = views[session.active] ?? null;
  const status = useMemo(
    () =>
      nowStatus(view, {
        starting: chapter?.starting,
        recorded: session.origin === "recorded",
        notice: chapter?.notice,
      }),
    [view, chapter?.starting, chapter?.notice, session.origin],
  );
  const steps = useMemo(
    () => storyProgress(views, status.step),
    [views, status.step],
  );

  // Silence is the only sign of a rate-limit wait: the backend sends no event while it sleeps.
  const received = chapter?.record?.events.length ?? 0;
  const runKey = chapter?.record?.id ?? chapter?.key ?? "";
  const [clock, setClock] = useState(() => ({
    last: Date.now(),
    now: Date.now(),
  }));
  useEffect(() => {
    const at = Date.now();
    setClock({ last: at, now: at });
  }, [runKey, received]);
  const following = Boolean(chapter?.liveId);
  const caughtUp = chapter?.record ? chapter.revealed >= received : false;
  const watching =
    view !== null &&
    isWaitingForModel({
      source: view.source,
      phase: view.phase,
      following,
      caughtUp,
      idleMs: Number.POSITIVE_INFINITY,
    });
  useEffect(() => {
    if (!watching) return;
    const timer = window.setInterval(
      () => setClock((previous) => ({ ...previous, now: Date.now() })),
      2000,
    );
    return () => window.clearInterval(timer);
  }, [watching]);
  // An announced wait already says so in the headline; the silence chip is for unannounced ones.
  const modelWait =
    view !== null &&
    view.waiting === null &&
    isWaitingForModel({
      source: view.source,
      phase: view.phase,
      following,
      caughtUp,
      idleMs: clock.now - clock.last,
    });

  const launch = useCallback(async (index: number, decision: Decision) => {
    dispatch({ type: "starting", index });
    try {
      const record = await api.createRun(decision);
      dispatch({ type: "attach", index, record });
    } catch (error) {
      const friendly = describeError(error, "run");
      dispatch({
        type: "notice",
        index,
        message: `${friendly.title}. ${friendly.message} ${friendly.hint}`,
      });
    }
  }, []);

  // The recording is a separate chunk that only loads when someone asks for it. A run started
  // meanwhile bumps `began`, so a late recording never lands in a newer session.
  const began = useRef(0);
  const startRecorded = useCallback(
    (index = 0, recording: Recording = "scripted") => {
      const mine = ++began.current;
      dispatch({
        type: "begin",
        origin: "recorded",
        story: true,
        active: index,
        chapters: [
          newChapter("ecommerce", STORY_LABELS[0]),
          newChapter("ticketing", STORY_LABELS[1]),
        ],
      });
      dispatch({ type: "starting", index });
      loadRecording(recording)
        .then((records) => {
          if (began.current !== mine) return;
          records.forEach((record, position) =>
            dispatch({ type: "attach", index: position, record }),
          );
        })
        .catch(() => {
          if (began.current !== mine) return;
          dispatch({
            type: "notice",
            index,
            message: "The recording could not be loaded. Reload the page.",
          });
        });
    },
    [],
  );

  const startRun = useCallback(
    (decision: Decision) => {
      began.current += 1;
      dispatch({
        type: "begin",
        origin: "live",
        story: false,
        chapters: [
          newChapter("run", domainLabel(decision.domain), { decision }),
        ],
      });
      void launch(0, decision);
    },
    [launch],
  );

  const startLiveStory = useCallback(
    (provider: Provider = "scripted") => {
      began.current += 1;
      const decisions = storyDecisions(provider);
      dispatch({
        type: "begin",
        origin: "live",
        story: true,
        chapters: decisions.map((decision, index) =>
          newChapter(decision.domain, STORY_LABELS[index], { decision }),
        ),
      });
      void launch(0, decisions[0]);
    },
    [launch],
  );

  const retry = useCallback(
    (index: number) => {
      const decision = session.chapters[index]?.decision;
      if (decision) void launch(index, decision);
    },
    [launch, session.chapters],
  );

  // An interrupted live run continues from its saved record and its events are followed
  // again. Resolves to the reason the backend refused, or null when the run is going again.
  const resume = useCallback(
    async (index: number): Promise<string | null> => {
      const id = session.chapters[index]?.record?.id;
      if (!id) return "There is no saved run to resume.";
      try {
        const record = await api.resumeRun(id);
        dispatch({ type: "merge", index, record });
        dispatch({ type: "reconnect", index });
        return null;
      } catch (error) {
        const friendly = describeError(error, "run");
        return [friendly.message, friendly.hint].filter(Boolean).join(" ");
      }
    },
    [session.chapters],
  );

  // Pace the reveal: a scripted run is finished in about two seconds, so the viewer
  // would otherwise see only the final state. Real-model events are never held back.
  useEffect(() => {
    if (!chapter?.record || session.paused) return;
    const { events } = chapter.record;
    if (chapter.revealed >= events.length) return;
    if (reduced || session.fast) {
      dispatch({ type: "reveal", index: session.active, upTo: events.length });
      return;
    }
    const delay =
      revealDelay(events, chapter.revealed, lastReveal.current, Date.now()) /
      session.speed;
    const timer = window.setTimeout(() => {
      lastReveal.current = Date.now();
      dispatch({
        type: "reveal",
        index: session.active,
        upTo: chapter.revealed + 1,
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    chapter,
    session.active,
    session.paused,
    session.fast,
    session.speed,
    reduced,
  ]);

  // Chain the story: when a chapter is fully shown, move on to the next one.
  const next = session.chapters[session.active + 1];
  const chapterDone = chapter ? isFinished(chapter) : false;
  const chapterFailed =
    view?.phase === "failed" || view?.phase === "interrupted";
  const advancing =
    session.story &&
    session.active === session.frontier &&
    chapterDone &&
    !chapterFailed &&
    next !== undefined &&
    !session.paused;
  useEffect(() => {
    if (!advancing || !next) return;
    const delay = reduced || session.fast ? 0 : CHAPTER_HOLD_MS;
    const timer = window.setTimeout(() => {
      if (session.origin === "live" && !next.record && !next.starting) {
        dispatch({ type: "starting", index: session.active + 1 });
        if (next.decision) void launch(session.active + 1, next.decision);
      }
      dispatch({ type: "advance", index: session.active + 1 });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    advancing,
    next,
    session.active,
    session.fast,
    session.origin,
    reduced,
    launch,
  ]);

  // Live stream: replays persisted events, then follows the run until it settles. A restart or a
  // deploy cuts the stream for a few seconds (the proxy answers 503, which an EventSource does not
  // retry by itself), so the page asks again every couple of seconds for about a minute before it
  // says the connection is lost, and picks the events up where they stopped.
  const streaming = session.chapters.findIndex((entry) => entry.liveId);
  const liveId = streaming >= 0 ? session.chapters[streaming].liveId : null;
  useEffect(() => {
    if (!liveId) return;
    let disposed = false;
    let source: EventSource | null = null;
    let timer: number | undefined;
    let lastSequence = -1;
    let failures = 0;
    const settle = () => {
      source?.close();
      if (!disposed) dispatch({ type: "settled", index: streaming });
    };
    const lose = () => {
      source?.close();
      dispatch({
        type: "notice",
        index: streaming,
        message:
          "Lost the connection to the backend while the run was in progress.",
      });
      dispatch({ type: "settled", index: streaming });
    };
    const connect = () => {
      const after = lastSequence >= 0 ? `?after=${lastSequence}` : "";
      const current = new EventSource(
        `/api/runs/${encodeURIComponent(liveId)}/events${after}`,
      );
      source = current;
      current.onmessage = (message: MessageEvent<string>) => {
        const event = parseEvent(message.data);
        if (!event || disposed) return;
        failures = 0;
        lastSequence = Math.max(lastSequence, event.sequence);
        dispatch({ type: "events", index: streaming, events: [event] });
        if (event.kind === "completed")
          void api
            .run(liveId)
            .then((record) => {
              if (!disposed)
                dispatch({ type: "merge", index: streaming, record });
            })
            .catch(() => undefined)
            .finally(settle);
      };
      current.onerror = () => {
        void api
          .run(liveId)
          .then((record) => {
            if (disposed) return;
            failures = 0;
            dispatch({ type: "merge", index: streaming, record });
            if (["completed", "failed", "interrupted"].includes(record.status))
              settle();
            else if (current.readyState === EventSource.CLOSED)
              timer = window.setTimeout(connect, STREAM_RETRY_MS);
          })
          .catch(() => {
            if (disposed) return;
            current.close();
            failures += 1;
            if (failures >= STREAM_RETRIES) lose();
            else timer = window.setTimeout(connect, STREAM_RETRY_MS);
          });
      };
    };
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      source?.close();
    };
  }, [liveId, streaming]);

  const revealedEverything =
    session.chapters.length > 0 &&
    session.chapters.every((entry) =>
      entry.record === null ? entry.notice !== null : isFinished(entry),
    ) &&
    !advancing;

  return {
    session,
    chapter,
    view,
    views,
    status,
    steps,
    modelWait,
    advancing,
    revealedEverything,
    startRecorded,
    startRun,
    startLiveStory,
    retry,
    resume,
    skip: () => dispatch({ type: "skip" }),
    pause: (paused: boolean) => dispatch({ type: "pause", paused }),
    seek: (upTo: number) =>
      dispatch({ type: "seek", index: session.active, upTo }),
    setSpeed: (speed: number) => dispatch({ type: "speed", speed }),
    select: (index: number) => dispatch({ type: "select", index }),
    reconnect: (index: number) => dispatch({ type: "reconnect", index }),
  };
}
