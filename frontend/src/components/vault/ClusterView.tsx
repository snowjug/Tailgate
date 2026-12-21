import { Check } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import type { ViewMode } from "../../copy/view";
import { SIZE, type Cluster } from "../../lib/constellation";
import { classGlyph, domainGlyph } from "../../lib/glyphs";
import type { Focus, Handlers } from "./scene";
import {
  chipAria,
  classLabel,
  lessonAria,
  patternAria,
  tileAria,
} from "./words";

interface NodeProps extends Focus, Handlers {
  id: string;
  label: string;
  x: number;
  y: number;
  hit: number;
  reveal: string;
  testId?: string;
  className: string;
  children: ReactNode;
}

function SceneNode({
  id,
  label,
  x,
  y,
  hit,
  reveal,
  testId,
  className,
  active,
  related,
  selected,
  onOpen,
  onHover,
  onFocusKey,
  children,
}: NodeProps) {
  const dim = active !== null && !related?.has(id);
  const press = (event: KeyboardEvent<SVGGElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpen(id, event.currentTarget);
  };
  return (
    <g transform={`translate(${x} ${y})`}>
      <g
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-pressed={selected === id}
        data-testid={testId}
        data-opener={id}
        className={`v-node ${className}${dim ? " is-dim" : ""}${selected === id ? " is-selected" : ""}`}
        onClick={(event) => onOpen(id, event.currentTarget)}
        onKeyDown={press}
        onPointerEnter={() => onHover(id)}
        onPointerLeave={() => onHover(null)}
        onFocus={() => onFocusKey(id)}
        onBlur={() => onFocusKey(null)}
      >
        <circle className="v-hit" r={hit} />
        <g className="v-pop" data-reveal={reveal} data-key={id}>
          {children}
        </g>
        <circle className="v-focus" r={hit - 2} />
      </g>
    </g>
  );
}

function Links({
  cluster,
  active,
}: {
  cluster: Cluster;
  active: string | null;
}) {
  return (
    <g className="v-links" aria-hidden="true">
      {cluster.links.map((link) => {
        const lit =
          active !== null && (link.from === active || link.to === active);
        const state = `${lit ? " is-lit" : ""}${active !== null && !lit ? " is-dim" : ""}`;
        if (link.kind !== "transfer" && link.kind !== "recall")
          return (
            <path
              key={link.key}
              className={`v-link v-link-${link.kind}${state}`}
              d={link.d}
              data-reveal="link"
              data-key={link.key}
            />
          );
        return (
          <g
            key={link.key}
            data-pulse={link.key}
            data-testid={
              link.kind === "transfer" ? "transfer-link" : "recall-link"
            }
            data-from={link.from}
            data-to={link.to}
            className={`v-pulse v-link-${link.kind}${state}`}
          >
            <path
              className="v-link"
              d={link.d}
              data-reveal="link"
              data-key={link.key}
            />
            <path className="v-flow" d={link.d} />
            <circle className="v-dot" r={3.5} />
          </g>
        );
      })}
    </g>
  );
}

interface ClusterProps extends Focus, Handlers {
  cluster: Cluster;
  gradients: string;
  // Pixels this cluster drifts against the pointer at most.
  depth: number;
  view: ViewMode;
}

// One failure class: its glyph in the middle, lessons on the first ring, the observations Hindsight
// consolidated on the second, and a station outside for each domain and the tests that ran there.
// Tab order follows importance (lessons, tests, domains, observations), painting order follows depth.
export function ClusterView({
  cluster,
  gradients,
  depth,
  view,
  ...rest
}: ClusterProps) {
  const { icon: CoreIcon } = classGlyph(cluster.failureClass);
  const label = classLabel(view, cluster.failureClass);
  const { transform } = {
    transform: `translate(${cluster.x + cluster.cx * cluster.scale}px, ${cluster.y + cluster.cy * cluster.scale}px) scale(${cluster.scale})`,
  };
  return (
    <g
      className="v-cluster"
      role="group"
      aria-label={label}
      style={{ transform, "--depth": depth } as React.CSSProperties}
    >
      <g data-reveal="ring" data-key={cluster.key} aria-hidden="true">
        <circle className="v-orbit" r={cluster.r1} />
        <circle className="v-orbit v-orbit-outer" r={cluster.r2} />
      </g>
      <Links cluster={cluster} active={rest.active} />
      <g
        className="v-core"
        data-reveal="core"
        data-key={cluster.key}
        aria-hidden="true"
      >
        <circle
          className="v-core-glow"
          r={SIZE.glyph + 14}
          fill={`url(#${gradients}-halo)`}
        />
        <circle className="v-core-disc" r={SIZE.glyph} />
        <CoreIcon
          x={-12}
          y={-12}
          size={24}
          className="v-core-icon"
          strokeWidth={1.75}
        />
        <text className="v-core-label" y={SIZE.glyph + 18} textAnchor="middle">
          {label}
        </text>
      </g>
      {cluster.lessons.map((node) => {
        const reused = node.lesson.reuse.length;
        return (
          <SceneNode
            key={node.key}
            id={node.key}
            label={lessonAria(view, node.lesson, label)}
            x={node.x}
            y={node.y}
            hit={22}
            reveal="lesson"
            testId="lesson-node"
            className="v-lesson"
            {...rest}
          >
            <circle
              className="v-halo"
              r={32 + Math.min(reused, 2) * 3}
              fill={`url(#${gradients}-halo)`}
            />
            <circle
              className="v-orb"
              r={SIZE.lesson + Math.min(reused, 2) * 2}
              fill={`url(#${gradients}-orb)`}
            />
            <Check
              x={-7}
              y={-7}
              size={14}
              strokeWidth={3}
              className="v-orb-check"
            />
          </SceneNode>
        );
      })}
      {cluster.chips.map((chip) => (
        <SceneNode
          key={chip.key}
          id={chip.key}
          label={chipAria(view, chip.testId, chip.domain)}
          x={chip.x}
          y={chip.y}
          hit={SIZE.chipHeight / 2 + 4}
          reveal="station"
          className="v-chip"
          {...rest}
        >
          <rect
            className="v-glass v-chip-bg"
            x={-chip.width / 2}
            y={-SIZE.chipHeight / 2}
            width={chip.width}
            height={SIZE.chipHeight}
            rx={SIZE.chipHeight / 2}
            fill={`url(#${gradients}-glass)`}
          />
          <circle className="v-chip-dot" cx={-chip.width / 2 + 11} r={3} />
          <text
            className="v-chip-text"
            x={-chip.width / 2 + 20}
            dominantBaseline="central"
          >
            {chip.label}
          </text>
        </SceneNode>
      ))}
      {cluster.tiles.map((tile) => {
        const { icon: Icon } = domainGlyph(tile.domain);
        return (
          <SceneNode
            key={tile.key}
            id={tile.key}
            label={tileAria(view, tile.domain, label)}
            x={tile.x}
            y={tile.y}
            hit={24}
            reveal="station"
            className="v-tile"
            {...rest}
          >
            <rect
              className="v-glass"
              x={-SIZE.tile / 2}
              y={-SIZE.tile / 2}
              width={SIZE.tile}
              height={SIZE.tile}
              rx={10}
              fill={`url(#${gradients}-glass)`}
            />
            <Icon x={-10} y={-10} size={20} className="v-tile-icon" />
            {tile.label && (
              <text
                className="v-tile-text"
                y={tile.y < 0 ? -(SIZE.tile / 2 + 9) : SIZE.tile / 2 + 12}
                textAnchor="middle"
              >
                {tile.label}
              </text>
            )}
          </SceneNode>
        );
      })}
      {cluster.observations.map((node) => (
        <SceneNode
          key={node.key}
          id={node.key}
          label={patternAria(view, node.observation.text)}
          x={node.x}
          y={node.y}
          hit={14}
          reveal="observation"
          className="v-observation"
          {...rest}
        >
          <rect
            className="v-obs-gem"
            x={-5.5}
            y={-5.5}
            width={11}
            height={11}
            rx={2.5}
            transform="rotate(45)"
            fill={`url(#${gradients}-obs)`}
          />
        </SceneNode>
      ))}
    </g>
  );
}

// Gradients for the nodes; one set per scene so several scenes never share an id.
export function Gradients({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={`${id}-orb`}>
        <stop offset="0" className="v-stop-orb-core" />
        <stop offset="0.55" className="v-stop-orb-mid" />
        <stop offset="1" className="v-stop-orb-edge" />
      </radialGradient>
      <radialGradient id={`${id}-halo`}>
        <stop offset="0" className="v-stop-halo-core" />
        <stop offset="1" className="v-stop-halo-edge" />
      </radialGradient>
      <radialGradient id={`${id}-obs`}>
        <stop offset="0" className="v-stop-obs-core" />
        <stop offset="1" className="v-stop-obs-edge" />
      </radialGradient>
      <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" className="v-stop-glass-top" />
        <stop offset="1" className="v-stop-glass-bottom" />
      </linearGradient>
    </defs>
  );
}
