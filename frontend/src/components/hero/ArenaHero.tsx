import { Loader, Play } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { PICTURE } from "../../copy/picture";
import { useView } from "../../copy/view";
import { cameraFor, killOf, ORIGIN } from "../../lib/camera";
import { resultsOf } from "../../lib/events";
import { framesOf } from "../../lib/frames";
import { sceneOf } from "../../lib/scene";
import { useMediaQuery } from "../../session/useMediaQuery";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";
import type { RunSession } from "../../session/useRunSession";
import { Narrator } from "../narrator/Narrator";
import { ResultPanel } from "../narrator/ResultPanel";
import type { ResultHandlers } from "../narrator/resultActions";
import { ArenaHead } from "./ArenaHead";
import { Controls } from "./Controls";
import { TALL, WIDE } from "./geometry";
import { Hud } from "./Hud";
import { KillCam } from "./KillCam";
import { Scene } from "./Scene";

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

// The cinematic Arena: the run as a scene, driven only by the events that have been revealed.
// The shield gains a layer per revision, a beam is an attack that was chosen, a crack a failure
// that was proved, a shard a lesson that was stored or reused. Nothing here is decoration of a
// result that did not happen; the ambient background is the only decoration.
// The camera follows whoever acted in the event just revealed, and moves in on the shield, with
// the number that broke, when the Verifier proves a failure.
export function ArenaHero({
  run,
  actions,
  handlers,
}: {
  run: RunSession;
  actions: ReactNode;
  handlers: ResultHandlers;
}) {
  const { view, session, chapter, status } = run;
  const mode = useView();
  const picture = PICTURE[mode];
  const reduced = usePrefersReducedMotion();
  const narrow = useMediaQuery("(max-width: 920px)");
  const layout = narrow ? TALL : WIDE;
  const scene = useMemo(() => (view ? sceneOf(view) : null), [view]);

  const id = view?.id ?? "";
  const count = view?.events.length ?? 0;
  const before = useRef({ id: "", count: 0 });
  const advanced =
    !reduced &&
    view !== null &&
    before.current.id === id &&
    count === before.current.count + 1;
  const newWorld =
    !reduced &&
    view !== null &&
    before.current.id !== "" &&
    before.current.id !== id;
  useEffect(() => {
    before.current = { id, count };
  });

  const total = chapter?.record?.events.length ?? 0;
  const revealed = chapter?.revealed ?? 0;
  const finished = chapter
    ? total > 0 && revealed >= total && view?.phase !== "running"
    : false;
  const frames = useMemo(
    () => framesOf(chapter?.record?.events ?? []),
    [chapter?.record?.events],
  );
  const regression = useMemo(() => {
    const last = view?.events[view.events.length - 1];
    return last?.kind === "regression" ? resultsOf(last) : [];
  }, [view]);

  const empty = scene ?? {
    domain: "ecommerce",
    phase: "queued" as const,
    round: 0,
    rounds: 3,
    layers: [],
    tests: [],
    current: [],
    final: { passing: 0, total: 0 },
    shield: "idle" as const,
    stored: 0,
    recalled: null,
    lessonClasses: [],
    converged: false,
    beat: null,
  };
  const k = 1 / session.speed;
  const fxKey = `${id}:${scene?.beat?.sequence ?? "none"}`;
  const freshTest =
    advanced && scene?.beat?.kind === "test_result" ? scene.beat.testId : null;
  const kill = useMemo(() => killOf(scene, id), [scene, id]);
  const camera = cameraFor(scene?.beat ?? null, layout, {
    killing: kill !== null,
    still: reduced,
  });

  const replay = () => {
    if (session.origin === "recorded" && session.story) run.startRecorded();
    else {
      run.seek(0);
      run.pause(false);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditable(event.target)) return;
      const onControl =
        event.target instanceof HTMLElement &&
        event.target.closest("button, a, [role='button']");
      if (event.key === " " && !onControl && chapter?.record) {
        event.preventDefault();
        run.pause(!session.paused);
      } else if (event.key === "ArrowRight" && chapter?.record) {
        run.seek(revealed + 1);
      } else if (event.key === "ArrowLeft" && chapter?.record) {
        run.seek(revealed - 1);
      } else if (event.key === "Home" && chapter?.record) {
        run.seek(0);
      } else if (event.key === "End" && chapter?.record) {
        run.seek(total);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chapter?.record, revealed, run, session.paused, total]);

  return (
    <section
      className="arena-hero"
      data-view="scene"
      data-layout={layout.name}
      data-finished={view?.phase === "completed" && finished}
      aria-label={picture.region}
      data-testid="arena-hero"
      style={{ "--k": k } as React.CSSProperties}
    >
      <ArenaHead
        run={run}
        extra={actions}
        rail={false}
        // The Plain view's controls are the narrator's, so the strip and its scrubber are for experts.
        middle={
          chapter?.record && mode === "technical" ? (
            <Controls
              total={total}
              revealed={revealed}
              paused={session.paused}
              finished={finished}
              speed={session.speed}
              frames={frames}
              valueText={status.headline}
              onSeek={run.seek}
              onPause={run.pause}
              onSpeed={run.setSpeed}
              onSkip={run.skip}
              onReplay={replay}
            />
          ) : undefined
        }
      />

      <div
        className="stage"
        data-layout={layout.name}
        data-testid="arena-stage"
      >
        <div
          className="camera"
          data-focus={camera.focus}
          data-closeup={kill !== null}
          style={{
            transform: `translate(${camera.tx}%, ${camera.ty}%) scale(${camera.scale})`,
            transformOrigin: `${ORIGIN.x}% ${ORIGIN.y}%`,
          }}
        >
          <Scene
            scene={empty}
            layout={layout}
            live={advanced}
            fxKey={fxKey}
            world={newWorld}
            k={k}
            idle={!view}
            regression={regression}
          />
          <Hud scene={empty} layout={layout} freshTest={freshTest} />
        </div>
        {!view && !chapter?.starting && (
          <button
            className="cta"
            onClick={() =>
              mode === "plain" ? run.startExample() : run.startRecorded()
            }
          >
            <Play size={26} aria-hidden="true" />
            <span>{picture.example}</span>
          </button>
        )}
        {!view && chapter?.starting && (
          <div className="starting glass">
            <Loader size={18} className="spin" aria-hidden="true" />
            <span>{picture.starting}</span>
          </div>
        )}
      </div>

      <KillCam kill={kill} />
      {view?.phase === "completed" && finished ? (
        <ResultPanel run={run} handlers={handlers} />
      ) : (
        <Narrator run={run} variant="float" />
      )}
      {/* The builders' view keeps the status line it always had, for a screen reader: what the run
          has done, in the Verifier's own terms. The Plain view's narrator says it in words. */}
      {mode === "technical" && (
        <p className="sr-only" role="status">
          {status.headline}
        </p>
      )}
    </section>
  );
}
