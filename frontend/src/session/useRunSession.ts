import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { api } from "../api";
import { useView } from "../copy/view";
import { wordsFor } from "../copy/words";
import { describeError } from "../lib/errors";
import { domainLabel } from "../lib/labels";
import { nowStatus, storyProgress } from "../lib/narrative";
import { CHAPTER_HOLD_MS, isWaitingForModel, revealDelay } from "../lib/pacing";
import { plainStatus } from "../lib/plainStatus";
import { storyDecisions } from "../lib/scenarios";
import { deriveRun } from "../lib/runView";
import { narrate } from "../narrator/narrate";
import { loadRecording, type Recording } from "../recordings";
import {
  emptySession,
  isFinished,
  newChapter,
  sessionReducer,
} from "../lib/session";
import type { Decision, Domain, Provider } from "../types";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { followRun } from "./followRun";

const STORY_LABELS = ["E-commerce", "Ticket booking"];
const PAIR_LABELS = ["Memory OFF", "Memory ON"];

export type RunSession = ReturnType<typeof useRunSession>;

export function useRunSession() {
  const [session, dispatch] = useReducer(sessionReducer, emptySession);
  const reduced = usePrefersReducedMotion();
  const lastReveal = useRef(0);
  const chapter = session.chapters[session.active] ?? null;
  const viewMode = useView();
  const words = useMemo(() => wordsFor(viewMode), [viewMode]);

  const views = useMemo(
    () =>
      session.chapters.map((entry) => deriveRun(entry.record, entry.revealed)),
    [session.chapters],
  );
  const view = views[session.active] ?? null;

  // The story of the run on stage, told from the events shown so far, and how long each line of the
  // whole record needs to be read (the reveal waits that long before it moves on).
  const caseTests = view?.case?.plan.tests.length ?? null;
  const recorded = session.origin === "recorded";
  const narration = useMemo(
    () => narrate(view?.events ?? [], words, { caseTests, recorded }),
    [view, words, caseTests, recorded],
  );
  const reading = useMemo(() => {
    const whole = narrate(chapter?.record?.events ?? [], words, {
      caseTests,
      recorded,
    });
    return new Map(whole.lines.map((line) => [line.sequence, line.readMs]));
  }, [chapter?.record?.events, words, caseTests, recorded]);

  const status = useMemo(() => {
    const context = {
      starting: chapter?.starting,
      recorded,
      notice: chapter?.notice,
    };
    return viewMode === "plain"
      ? plainStatus(view, narration, words, context)
      : nowStatus(view, context);
  }, [
    view,
    narration,
    words,
    viewMode,
    chapter?.starting,
    chapter?.notice,
    recorded,
  ]);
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

  // A pair is admitted whole or refused whole, so a refusal is the notice of both chapters.
  const launchPair = useCallback(async (decision: Decision) => {
    dispatch({ type: "starting", index: 0 });
    dispatch({ type: "starting", index: 1 });
    try {
      const pair = await api.createPair(decision);
      dispatch({ type: "attach", index: 0, record: pair.off });
      dispatch({ type: "attach", index: 1, record: pair.on });
    } catch (error) {
      const friendly = describeError(error, "run");
      const message = `${friendly.title}. ${friendly.message} ${friendly.hint}`;
      dispatch({ type: "notice", index: 0, message });
      dispatch({ type: "notice", index: 1, message });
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

  // The example: one world of the recording, from its start to its result, told in words.
  const startExample = useCallback((domain: Domain = "ecommerce") => {
    const mine = ++began.current;
    dispatch({
      type: "begin",
      origin: "recorded",
      story: false,
      chapters: [newChapter(domain, domainLabel(domain))],
    });
    dispatch({ type: "starting", index: 0 });
    loadRecording("scripted")
      .then((records) => {
        if (began.current !== mine) return;
        const record =
          records.find((entry) => entry.request.domain === domain) ??
          records[0];
        dispatch({ type: "attach", index: 0, record });
      })
      .catch(() => {
        if (began.current !== mine) return;
        dispatch({
          type: "notice",
          index: 0,
          message: "The example could not be loaded. Reload the page.",
        });
      });
  }, []);

  const startRun = useCallback(
    (decision: Decision) => {
      began.current += 1;
      dispatch({
        type: "begin",
        origin: "live",
        story: false,
        chapters: [
          newChapter(
            "run",
            decision.case ? "Your case" : domainLabel(decision.domain),
            {
              decision,
            },
          ),
        ],
      });
      void launch(0, decision);
    },
    [launch],
  );

  // "Both": the same decision twice, Memory OFF and then ON, side by side. The Memory ON run is
  // the one shown first, because it is the one with something to recall.
  const startPair = useCallback(
    (decision: Decision) => {
      began.current += 1;
      dispatch({
        type: "begin",
        origin: "live",
        story: false,
        pair: true,
        active: 1,
        chapters: [
          newChapter("off", PAIR_LABELS[0], {
            decision: { ...decision, memory: false },
          }),
          newChapter("on", PAIR_LABELS[1], {
            decision: { ...decision, memory: true },
          }),
        ],
      });
      void launchPair(decision);
    },
    [launchPair],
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
      if (!decision) return;
      if (session.pair) void launchPair(decision);
      else void launch(index, decision);
    },
    [launch, launchPair, session.chapters, session.pair],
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
  // would otherwise see only the final state. Real-model events are never held back. The Plain
  // view also waits for each line of the story to be read; the Technical view keeps its own beat.
  const waitForReading = viewMode === "plain" ? reading : undefined;
  useEffect(() => {
    if (!chapter?.record || session.paused) return;
    const { events } = chapter.record;
    if (chapter.revealed >= events.length) return;
    if (reduced || session.fast) {
      dispatch({ type: "reveal", index: session.active, upTo: events.length });
      return;
    }
    const delay =
      revealDelay(
        events,
        chapter.revealed,
        lastReveal.current,
        Date.now(),
        waitForReading,
      ) / session.speed;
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
    waitForReading,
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

  // Live streams: one per chapter that is still being followed (two for a pair, running at once).
  // A stream that is already open is left alone when another one settles or starts, so only the
  // chapters that appeared or went away are opened or closed.
  const streams = useRef(new Map<string, () => void>());
  const followed = session.chapters
    .flatMap((entry, index) =>
      entry.liveId ? [`${index}:${entry.liveId}`] : [],
    )
    .join("|");
  useEffect(() => {
    const wanted = new Set(followed ? followed.split("|") : []);
    for (const [key, stop] of streams.current)
      if (!wanted.has(key)) {
        stop();
        streams.current.delete(key);
      }
    for (const key of wanted) {
      if (streams.current.has(key)) continue;
      const at = key.indexOf(":");
      streams.current.set(
        key,
        followRun(key.slice(at + 1), Number(key.slice(0, at)), dispatch),
      );
    }
  }, [followed]);
  useEffect(() => {
    const open = streams.current;
    return () => {
      for (const stop of open.values()) stop();
      open.clear();
    };
  }, []);

  // A pair is read side by side, so the run that is not on stage is shown as it arrives instead
  // of being held back for the theatre.
  const { pair, active } = session;
  const unseen = session.chapters
    .map((entry, index) =>
      pair &&
      index !== active &&
      entry.record &&
      entry.revealed < entry.record.events.length
        ? `${index}:${entry.record.events.length}`
        : "",
    )
    .filter(Boolean)
    .join("|");
  useEffect(() => {
    for (const part of unseen ? unseen.split("|") : []) {
      const [index, upTo] = part.split(":").map(Number);
      dispatch({ type: "reveal", index, upTo });
    }
  }, [unseen]);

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
    narration,
    reading,
    steps,
    modelWait,
    advancing,
    revealedEverything,
    startRecorded,
    startExample,
    startRun,
    startPair,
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
