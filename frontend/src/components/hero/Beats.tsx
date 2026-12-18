import { animate } from "animejs";
import { useEffect, useRef } from "react";
import { easing } from "../../motion/easing";
import { DURATION } from "../../motion/tokens";
import { GLYPH_ICON, STRATEGIST_ICON } from "./glyphs";
import {
  curve,
  edgeToward,
  hexPath,
  type Layout,
  type Point,
} from "./geometry";
import type { GlyphIcon } from "../../lib/scene";

// Every effect below is mounted by one revealed event (it is keyed by the event) and animates
// itself on mount. `k` scales time: 1 at normal speed, 0.5 at double speed.

function at(points: Point[], t: number): Point {
  const index = Math.min(
    points.length - 1,
    Math.round(t * (points.length - 1)),
  );
  return points[index];
}

function useFlight(
  group: React.RefObject<SVGGElement | null>,
  points: Point[],
  options: { duration: number; delay?: number; fade?: boolean },
) {
  useEffect(() => {
    const node = group.current;
    if (!node) return;
    const start = points[0];
    node.setAttribute("transform", `translate(${start.x} ${start.y})`);
    node.style.opacity = "0";
    const state = { t: 0 };
    const run = animate(state, {
      t: 1,
      duration: options.duration,
      delay: options.delay ?? 0,
      ease: easing.inOut,
      onBegin: () => {
        node.style.opacity = "1";
      },
      onUpdate: () => {
        const point = at(points, state.t);
        node.setAttribute("transform", `translate(${point.x} ${point.y})`);
      },
      onComplete: () => {
        if (options.fade !== false)
          node.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: DURATION.base,
            fill: "forwards",
          });
      },
    });
    return () => {
      run.pause();
    };
    // The flight is defined by its inputs at mount; a new event mounts a new effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// The Nemesis fires one beam per chosen test, each wearing the icon of its failure class.
export function AttackBeams({
  layout,
  targets,
  icons,
  lessonFrom,
  k,
}: {
  layout: Layout;
  targets: Point[];
  icons: GlyphIcon[];
  lessonFrom: (string | null)[];
  k: number;
}) {
  return (
    <g className="fx-beams">
      {targets.map((target, index) => (
        <Beam
          key={index}
          layout={layout}
          target={target}
          icon={icons[index]}
          fromLesson={lessonFrom[index] !== null}
          delay={index * 150 * k}
          k={k}
        />
      ))}
    </g>
  );
}

function Beam({
  layout,
  target,
  icon,
  fromLesson,
  delay,
  k,
}: {
  layout: Layout;
  target: Point;
  icon: GlyphIcon;
  fromLesson: boolean;
  delay: number;
  k: number;
}) {
  const head = useRef<SVGGElement>(null);
  const trail = useRef<SVGLineElement>(null);
  const flash = useRef<SVGCircleElement>(null);
  const start = edgeToward(layout.nemesis, target, layout.coreRadius + 4);
  const Icon = GLYPH_ICON[icon];
  const duration = 420 * k;

  useEffect(() => {
    const node = head.current;
    const line = trail.current;
    const ring = flash.current;
    if (!node || !line || !ring) return;
    node.style.opacity = "0";
    line.style.opacity = "0";
    const state = { t: 0 };
    const run = animate(state, {
      t: 1,
      duration,
      delay,
      ease: easing.inOut,
      onBegin: () => {
        node.style.opacity = "1";
        line.style.opacity = "1";
      },
      onUpdate: () => {
        const x = start.x + (target.x - start.x) * state.t;
        const y = start.y + (target.y - start.y) * state.t;
        node.setAttribute("transform", `translate(${x} ${y})`);
        line.setAttribute("x2", String(x));
        line.setAttribute("y2", String(y));
      },
      onComplete: () => {
        ring.animate(
          [
            { opacity: 0.9, transform: "scale(0.4)" },
            { opacity: 0, transform: "scale(2.6)" },
          ],
          { duration: DURATION.slow * k, easing: "ease-out" },
        );
        for (const element of [node, line])
          element.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: DURATION.slow * k,
            fill: "forwards",
          });
      },
    });
    return () => {
      run.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <g>
      <line
        ref={trail}
        className="beam-trail"
        x1={start.x}
        y1={start.y}
        x2={start.x}
        y2={start.y}
        data-lesson={fromLesson}
      />
      <circle
        ref={flash}
        className="beam-flash"
        cx={target.x}
        cy={target.y}
        r={18}
        data-lesson={fromLesson}
      />
      <g ref={head} className="beam-head" data-lesson={fromLesson}>
        <circle r={17} />
        <Icon x={-10} y={-10} size={20} />
      </g>
    </g>
  );
}

// A violet shard: a lesson being kept (to the Hindsight core) or reused (out to the Nemesis).
export function Shards({
  path,
  count,
  k,
  tone,
}: {
  path: Point[];
  count: number;
  k: number;
  tone: "keep" | "reuse";
}) {
  return (
    <g className="fx-shards" data-tone={tone}>
      {Array.from({ length: count }, (_, index) => (
        <Shard
          key={index}
          points={curve(path)}
          delay={index * 90 * k}
          duration={(tone === "keep" ? 560 : 640) * k}
          wobble={(index - (count - 1) / 2) * 22}
        />
      ))}
    </g>
  );
}

function Shard({
  points,
  delay,
  duration,
  wobble,
}: {
  points: Point[];
  delay: number;
  duration: number;
  wobble: number;
}) {
  const group = useRef<SVGGElement>(null);
  const bent = points.map((point, index) => ({
    x: point.x + Math.sin((index / (points.length - 1)) * Math.PI) * wobble,
    y: point.y,
  }));
  useFlight(group, bent, { duration, delay });
  return (
    <g ref={group} className="shard" style={{ opacity: 0 }}>
      <path d={hexPath({ x: 0, y: 0 }, 9)} />
    </g>
  );
}

// The Strategist sends an emerald shield to the plan: the next layer is about to snap on.
export function SnapShield({ layout, k }: { layout: Layout; k: number }) {
  const group = useRef<SVGGElement>(null);
  const to = edgeToward(layout.shield, layout.strategist, layout.baseRadius);
  const from = edgeToward(layout.strategist, layout.shield, layout.coreRadius);
  useFlight(group, [from, to], { duration: 420 * k });
  const Icon = STRATEGIST_ICON;
  return (
    <g ref={group} className="snap" style={{ opacity: 0 }}>
      <circle r={18} />
      <Icon x={-11} y={-11} size={22} />
    </g>
  );
}

// A full turn of the Verifier's ring, with one dot per re-run test: green held, red broke.
export function RegressionSweep({
  layout,
  radius,
  results,
  k,
}: {
  layout: Layout;
  radius: number;
  results: boolean[];
  k: number;
}) {
  const sweep = useRef<SVGCircleElement>(null);
  useEffect(() => {
    sweep.current?.animate(
      [
        { transform: "rotate(0deg)", opacity: 0.95 },
        { transform: "rotate(360deg)", opacity: 0 },
      ],
      { duration: 760 * k, easing: "cubic-bezier(.65,0,.35,1)" },
    );
  }, [k]);
  return (
    <g className="fx-sweep">
      <circle
        ref={sweep}
        className="sweep"
        cx={layout.shield.x}
        cy={layout.shield.y}
        r={radius}
        pathLength={1}
        style={{ opacity: 0 }}
      />
      {results.map((passed, index) => {
        const angle = (index / results.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <circle
            key={index}
            className="sweep-dot"
            data-passed={passed}
            cx={layout.shield.x + radius * Math.cos(angle)}
            cy={layout.shield.y + radius * Math.sin(angle)}
            r={7}
            style={{ animationDelay: `${(180 + index * 70) * k}ms` }}
          />
        );
      })}
    </g>
  );
}

// Entering another world: a ring opens from the centre and the new backdrop is revealed.
export function Portal({ layout, k }: { layout: Layout; k: number }) {
  const ring = useRef<SVGCircleElement>(null);
  useEffect(() => {
    ring.current?.animate(
      [
        { transform: "scale(0)", opacity: 0.95 },
        { transform: "scale(1)", opacity: 0 },
      ],
      {
        duration: DURATION.scene * 1.4 * k,
        easing: "cubic-bezier(.16,1,.3,1)",
      },
    );
  }, [k]);
  return (
    <circle
      ref={ring}
      className="lesson-portal"
      cx={layout.shield.x}
      cy={layout.shield.y}
      r={Math.max(layout.width, layout.height) * 0.6}
      style={{ opacity: 0 }}
    />
  );
}
