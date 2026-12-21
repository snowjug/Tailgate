import { BookOpen } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useView } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import {
  classOfTest,
  glyphIconOf,
  type Scene as SceneState,
} from "../../lib/scene";
import type { TestResult } from "../../types";
import {
  AttackBeams,
  Portal,
  RegressionSweep,
  Shards,
  SnapShield,
} from "./Beats";
import {
  MAX_LAYERS,
  crackPath,
  hexPath,
  impactPoint,
  layerRadius,
  layerSlots,
  ringRadius,
  type Layout,
  type Point,
} from "./geometry";
import {
  GLYPH_ICON,
  NEMESIS_ICON,
  STRATEGIST_ICON,
  countermeasureIcon,
  worldIcons,
} from "./glyphs";

type Tone = "cyan" | "rose" | "violet";

// A spiked silhouette for the adversary, a smooth hexagon for the strategist, an orb for memory.
function spikes(radius: number): string {
  const points = Array.from({ length: 16 }, (_, index) => {
    const angle = (Math.PI / 8) * index - Math.PI / 2;
    const r = index % 2 ? radius * 0.78 : radius;
    return `${(r * Math.cos(angle)).toFixed(1)} ${(r * Math.sin(angle)).toFixed(1)}`;
  });
  return `M${points.join("L")}Z`;
}

function Core({
  tone,
  at,
  radius,
  shape,
  children,
  innerRef,
}: {
  tone: Tone;
  at: Point;
  radius: number;
  shape: "hex" | "spikes" | "orb";
  children: React.ReactNode;
  innerRef: React.RefObject<SVGGElement | null>;
}) {
  return (
    <g
      transform={`translate(${at.x} ${at.y})`}
      className="core"
      data-tone={tone}
    >
      <circle
        className="core-glow"
        r={radius * 1.9}
        fill={`url(#glow-${tone})`}
      />
      <g ref={innerRef} className="core-body">
        <circle className="core-orbit" r={radius * 1.32} />
        <circle className="core-orbit core-orbit-slow" r={radius * 1.55} />
        {shape === "hex" && <path d={hexPath({ x: 0, y: 0 }, radius)} />}
        {shape === "spikes" && <path d={spikes(radius * 1.08)} />}
        {shape === "orb" && <circle r={radius} />}
        <circle className="core-inner" r={radius * 0.62} />
        {children}
      </g>
    </g>
  );
}

function pass(result: TestResult | undefined): boolean {
  return result?.passed ?? false;
}

export function Scene({
  scene,
  layout,
  live,
  fxKey,
  world,
  k,
  idle,
  regression,
}: {
  scene: SceneState;
  layout: Layout;
  live: boolean;
  fxKey: string;
  world: boolean;
  k: number;
  idle: boolean;
  regression: TestResult[];
}) {
  const shield = useRef<SVGGElement>(null);
  const strategist = useRef<SVGGElement>(null);
  const nemesis = useRef<SVGGElement>(null);
  const hindsight = useRef<SVGGElement>(null);
  const words = wordsFor(useView());
  const beat = scene.beat;
  const layers = useMemo(
    () =>
      scene.layers.filter((layer) => layer.items.length > 0).slice(-MAX_LAYERS),
    [scene.layers],
  );
  const ring = ringRadius(layout, layers.length);
  const scanning = scene.current.some((test) => test.state === "running");
  const [WorldA, WorldB] = worldIcons(scene.domain);
  const itemRadius = layout.name === "wide" ? 21 : 18;
  const Strategist = STRATEGIST_ICON;
  const Nemesis = NEMESIS_ICON;

  // Pulses and the shake are one-shot Web Animations on elements that already exist.
  useEffect(() => {
    if (!live || !beat) return;
    const pulse = (target: SVGGElement | null, scale: number) =>
      target?.animate(
        [
          { transform: "scale(1)", filter: "brightness(1)" },
          { transform: `scale(${scale})`, filter: "brightness(1.5)" },
          { transform: "scale(1)", filter: "brightness(1)" },
        ],
        { duration: 520 * k, easing: "cubic-bezier(.16,1,.3,1)" },
      );
    switch (beat.kind) {
      case "started":
        pulse(strategist.current, 1.1);
        pulse(nemesis.current, 1.1);
        break;
      case "strategy":
      case "revision":
        pulse(strategist.current, 1.14);
        break;
      case "attack":
        pulse(nemesis.current, 1.16);
        break;
      case "retained":
      case "recalled":
        pulse(hindsight.current, 1.16);
        if (beat.kind === "recalled") pulse(nemesis.current, 1.1);
        break;
      case "test_result":
        if (beat.passed === false)
          shield.current?.animate(
            [
              { transform: "translateX(0)" },
              { transform: "translateX(8px)" },
              { transform: "translateX(-8px)" },
              { transform: "translateX(5px)" },
              { transform: "translateX(-3px)" },
              { transform: "translateX(0)" },
            ],
            { duration: 340 * k, easing: "ease-in-out" },
          );
        break;
      default:
        break;
    }
  }, [fxKey, live, beat, k]);

  const impacts = scene.current.map((_, index) =>
    impactPoint(layout, ring, index, scene.current.length),
  );
  const keep = useMemo<Point[]>(
    () => [impacts[0] ?? layout.shield, layout.shield, layout.hindsight],
    [impacts, layout],
  );
  const freshLayer = live && beat?.kind === "revision";
  const freshResult = live && beat?.kind === "test_result" ? beat.testId : null;

  return (
    <svg
      className="scene"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      data-shield={scene.shield}
      data-idle={idle}
      style={{ "--k": k } as React.CSSProperties}
    >
      <defs>
        <radialGradient id="glow-cyan">
          <stop offset="0" stopColor="#22d3ee" stopOpacity="0.38" />
          <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="glow-rose">
          <stop offset="0" stopColor="#f43f5e" stopOpacity="0.38" />
          <stop offset="1" stopColor="#f43f5e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="glow-violet">
          <stop offset="0" stopColor="#8b5cf6" stopOpacity="0.45" />
          <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="glow-emerald">
          <stop offset="0" stopColor="#10b981" stopOpacity="0.3" />
          <stop offset="1" stopColor="#10b981" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id="beam-gradient"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="1"
          y2="0"
        >
          <stop offset="0" stopColor="#f43f5e" stopOpacity="0" />
          <stop offset="1" stopColor="#fb7185" stopOpacity="1" />
        </linearGradient>
      </defs>

      <g className="scene-world" key={scene.domain} data-world={scene.domain}>
        <WorldA
          className="world-icon"
          x={layout.width * 0.06}
          y={layout.height * 0.07}
          size={92}
        />
        <WorldB
          className="world-icon"
          x={layout.width * 0.86}
          y={layout.height * 0.74}
          size={104}
        />
        <WorldB
          className="world-icon dim"
          x={layout.width * 0.07}
          y={layout.height * 0.78}
          size={64}
        />
        <WorldA
          className="world-icon dim"
          x={layout.width * 0.88}
          y={layout.height * 0.1}
          size={70}
        />
      </g>

      <g className="links">
        <line
          x1={layout.strategist.x}
          y1={layout.strategist.y}
          x2={layout.shield.x}
          y2={layout.shield.y}
          data-tone="cyan"
        />
        <line
          x1={layout.nemesis.x}
          y1={layout.nemesis.y}
          x2={layout.shield.x}
          y2={layout.shield.y}
          data-tone="rose"
        />
        <line
          x1={layout.hindsight.x}
          y1={layout.hindsight.y}
          x2={layout.shield.x}
          y2={layout.shield.y}
          data-tone="violet"
        />
      </g>

      <Core
        tone="cyan"
        at={layout.strategist}
        radius={layout.coreRadius}
        shape="hex"
        innerRef={strategist}
      >
        <Strategist x={-17} y={-17} size={34} />
      </Core>
      <Core
        tone="rose"
        at={layout.nemesis}
        radius={layout.coreRadius}
        shape="spikes"
        innerRef={nemesis}
      >
        <Nemesis x={-17} y={-17} size={34} />
      </Core>
      <Core
        tone="violet"
        at={layout.hindsight}
        radius={layout.coreRadius * 0.62}
        shape="orb"
        innerRef={hindsight}
      >
        <BookOpen x={-12} y={-12} size={24} />
      </Core>

      <g ref={shield} className="shield" data-state={scene.shield}>
        <circle
          cx={layout.shield.x}
          cy={layout.shield.y}
          r={ring + 30}
          fill="url(#glow-cyan)"
          className="shield-glow"
        />
        {layers
          .map((layer, index) => ({ layer, index }))
          .reverse()
          .map(({ layer, index }) => {
            const radius = layerRadius(layout, index);
            const fresh = freshLayer && index === layers.length - 1;
            return (
              <g
                key={`${layer.plan}`}
                className="layer"
                data-fresh={fresh}
                style={{ "--delay": `${380 * k}ms` } as React.CSSProperties}
              >
                <path
                  d={hexPath(layout.shield, radius)}
                  pathLength={1}
                  className="layer-ring"
                />
                {layerSlots(layout.shield, radius, layer.items.length).map(
                  (slot, slotIndex) => {
                    const id = layer.items[slotIndex];
                    const Icon = countermeasureIcon(id);
                    return (
                      <g
                        key={id}
                        className="item"
                        style={{ "--i": slotIndex } as React.CSSProperties}
                        transform={`translate(${slot.x} ${slot.y})`}
                      >
                        <g className="item-body">
                          <title>{words.counter(id).name}</title>
                          <circle r={itemRadius} />
                          <Icon
                            x={-itemRadius * 0.62}
                            y={-itemRadius * 0.62}
                            size={itemRadius * 1.24}
                          />
                        </g>
                      </g>
                    );
                  },
                )}
              </g>
            );
          })}
        <g className="base" data-world={scene.domain}>
          <path
            d={hexPath(layout.shield, layout.baseRadius)}
            className="base-hex"
          />
          <WorldA
            x={layout.shield.x - 24}
            y={layout.shield.y - 34}
            size={48}
            className="base-icon"
          />
        </g>
        <g className="verifier" data-scanning={scanning}>
          <circle
            className="ring"
            cx={layout.shield.x}
            cy={layout.shield.y}
            r={ring}
          />
          <circle
            className="scan"
            cx={layout.shield.x}
            cy={layout.shield.y}
            r={ring}
            pathLength={1}
            style={{
              transformOrigin: `${layout.shield.x}px ${layout.shield.y}px`,
            }}
          />
        </g>
        <g className="cracks">
          {scene.current.map((test, index) =>
            test.state === "failed" || test.state === "unresolved" ? (
              <g
                key={test.id}
                className="crack"
                data-fresh={freshResult === test.id}
                style={{ "--k": k } as React.CSSProperties}
              >
                <path
                  d={crackPath(test.id, impacts[index], 120)}
                  pathLength={1}
                />
                <path
                  className="ghost ghost-rose"
                  d={hexPath(layout.shield, ring)}
                />
                <path
                  className="ghost ghost-cyan"
                  d={hexPath(layout.shield, ring)}
                />
              </g>
            ) : null,
          )}
        </g>
        {live && beat?.kind === "test_result" && (
          <circle
            key={fxKey}
            className="impact-flash"
            data-passed={beat.passed ?? false}
            cx={layout.shield.x}
            cy={layout.shield.y}
            r={ring}
            pathLength={1}
          />
        )}
      </g>

      <g className="fx">
        {live && beat?.kind === "attack" && (
          <AttackBeams
            key={fxKey}
            layout={layout}
            targets={impacts}
            icons={scene.current.map((test) =>
              glyphIconOf(classOfTest(test.id)),
            )}
            lessonFrom={scene.current.map((test) => {
              const failureClass = classOfTest(test.id);
              return failureClass && scene.lessonClasses.includes(failureClass)
                ? (scene.recalled?.domains[0] ?? "")
                : null;
            })}
            k={k}
          />
        )}
        {live && beat?.kind === "revision" && (
          <SnapShield key={fxKey} layout={layout} k={k} />
        )}
        {live && beat?.kind === "regression" && (
          <RegressionSweep
            key={fxKey}
            layout={layout}
            radius={ring}
            results={regression.map((result) => pass(result))}
            k={k}
          />
        )}
        {live && beat?.kind === "retained" && (
          <Shards key={fxKey} path={keep} count={1} k={k} tone="keep" />
        )}
        {live && beat?.kind === "recalled" && (
          <Shards
            key={fxKey}
            path={layout.recallPath}
            count={Math.min(
              5,
              Math.max(1, beat.items || scene.recalled?.count || 1),
            )}
            k={k}
            tone="reuse"
          />
        )}
        {world && (
          <Portal key={`portal:${scene.domain}`} layout={layout} k={k} />
        )}
      </g>
    </svg>
  );
}

export { GLYPH_ICON };
