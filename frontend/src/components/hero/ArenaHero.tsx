import {
  BookOpen,
  Loader,
  Play,
  Repeat2,
  ScanLine,
  ShieldCheck,
  Swords,
  Target,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { resultsOf } from "../../lib/events";
import { sceneOf } from "../../lib/scene";
import type { StepId } from "../../lib/narrative";
import { useMediaQuery } from "../../session/useMediaQuery";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";
import type { RunSession } from "../../session/useRunSession";
import { Badge } from "../Badge";
import { provenanceOf } from "../../lib/provenance";
import { Controls } from "./Controls";
import { TALL, WIDE } from "./geometry";
import { worldIcons } from "./glyphs";
import { Hud } from "./Hud";
import { Scene } from "./Scene";

const STEP_ICON: Record<StepId, LucideIcon> = {
  decision: Target,
  attack: Swords,
  proof: ScanLine,
  fix: ShieldCheck,
  lesson: BookOpen,
  reuse: Repeat2,
};

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

// The cinematic Arena: the run as a scene, driven only by the events that have been revealed.
// The shield gains a layer per revision, a beam is an attack that was chosen, a crack a failure
// that was proved, a shard a lesson that was stored or reused. Nothing here is decoration of a
// result that did not happen; the ambient background is the only decoration.
export function ArenaHero({
  run,
  extra,
}: {
  run: RunSession;
  extra?: ReactNode;
}) {
  const { view, session, chapter, steps, status } = run;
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
  const marks = useMemo(
    () =>
      (chapter?.record?.events ?? []).flatMap((event, index) =>
        event.kind === "attack" ? [index + 1] : [],
      ),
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

  const replay = () => {
    if (session.origin === "recorded") run.startRecorded();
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
      aria-label="Simulation scene"
      data-testid="arena-hero"
    >
      <header className="hero-head">
        <div className="head-left">
          <div className="chapters" role="group" aria-label="Story chapters">
            {session.chapters.map((entry, index) => {
              const domain =
                entry.record?.request.domain ??
                entry.decision?.domain ??
                "ecommerce";
              const [Icon] = worldIcons(domain);
              return (
                <button
                  key={entry.key}
                  className="chapter-chip"
                  aria-pressed={session.active === index}
                  aria-label={entry.label}
                  title={entry.label}
                  disabled={!entry.record && !entry.starting}
                  onClick={() => run.select(index)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{entry.label}</span>
                </button>
              );
            })}
          </div>
          {view && (
            <Badge
              kind={provenanceOf(session.origin ?? "live", view.source)}
              detail={view.source === "groq" ? view.model : undefined}
            />
          )}
        </div>
        <ol className="rail" aria-label="Story progress">
          {steps.map((step) => {
            const Icon = STEP_ICON[step.id];
            return (
              <li
                key={step.id}
                data-state={step.state}
                data-current={step.current}
                title={`${step.label}${step.caption ? `: ${step.caption}` : ""}`}
              >
                <Icon size={16} aria-hidden="true" />
                <span className="sr-only">{step.label}</span>
              </li>
            );
          })}
        </ol>
        {extra}
      </header>

      <div
        className="stage"
        data-layout={layout.name}
        data-testid="arena-stage"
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
        {!view && !chapter?.starting && (
          <button className="cta" onClick={() => run.startRecorded()}>
            <Play size={26} aria-hidden="true" />
            <span>Recorded demo</span>
          </button>
        )}
        {!view && chapter?.starting && (
          <div className="starting glass">
            <Loader size={18} className="spin" aria-hidden="true" />
            <span>Starting</span>
          </div>
        )}
      </div>

      {chapter?.record && (
        <Controls
          total={total}
          revealed={revealed}
          paused={session.paused}
          finished={finished}
          speed={session.speed}
          marks={marks}
          valueText={status.headline}
          onSeek={run.seek}
          onPause={run.pause}
          onSpeed={run.setSpeed}
          onSkip={run.skip}
          onReplay={replay}
        />
      )}
      <p className="sr-only" role="status">
        {status.headline}
      </p>
    </section>
  );
}
