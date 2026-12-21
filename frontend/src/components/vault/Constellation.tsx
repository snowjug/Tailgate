import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import type { VaultData } from "../../lib/bank";
import {
  keysOf,
  layoutConstellation,
  neighbours,
} from "../../lib/constellation";
import { vaultWords } from "../../copy/vault";
import { useView } from "../../copy/view";
import { revealScene, startPulses } from "../../motion/vault";
import { useElementWidth } from "../../session/useElementWidth";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";
import { ClusterView, Gradients } from "./ClusterView";
import { tipsOf } from "./scene";
import { wordingFor } from "./words";

interface Props {
  data: VaultData;
  selected: string | null;
  onOpen: (key: string, opener: Element) => void;
  // Pixels the map is raised by, so the node being read stays above the details sheet.
  lift?: number;
}

// How far each cluster drifts against the pointer, in pixels: nearer ones move more, which is the
// depth of the map.
const DEPTHS = [9, 16, 23];

// The living map of the bank: one cluster per failure class, lessons on a ring, the observations
// Hindsight consolidated on a second ring, and a recall travelling along a link only where a
// stored run really reused a lesson. A lesson is larger the more runs reused it.
export function Constellation({ data, selected, onOpen, lift = 0 }: Props) {
  const view = useView();
  const words = vaultWords(view);
  const [frame, measured] = useElementWidth<HTMLDivElement>();
  const width = measured ?? 0;
  const layout = useMemo(
    () => layoutConstellation(data, width, wordingFor(view, width)),
    [data, width, view],
  );
  const keys = useMemo(() => keysOf(layout), [layout]);
  const tips = useMemo(() => tipsOf(layout, view), [layout, view]);
  const gradients = useId().replace(/:/g, "");
  const reduced = usePrefersReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const pointed = hovered ?? focused;
  // The drawer can also show things that are not on the map; those light nothing up.
  const mark = pointed ?? selected;
  const active = mark && keys.has(mark) ? mark : null;
  const related = useMemo(
    () => (active ? neighbours(layout, active) : null),
    [layout, active],
  );

  // Only what was never drawn before is revealed, so resizing or refreshing leaves the rest alone.
  const shown = useRef(new Set<string>());
  const running = useRef<(() => void)[]>([]);
  useLayoutEffect(() => {
    const root = svg.current;
    if (!root || reduced) return;
    const fresh = new Set([...keys].filter((key) => !shown.current.has(key)));
    fresh.forEach((key) => shown.current.add(key));
    running.current.push(revealScene(root, fresh));
  }, [keys, reduced]);
  useEffect(
    () => () => {
      running.current.forEach((stop) => stop());
      running.current = [];
      shown.current.clear();
    },
    [],
  );
  useEffect(() => {
    if (svg.current && !reduced) return startPulses(svg.current);
  }, [layout, reduced]);

  const tip = pointed ? tips.get(pointed) : undefined;
  const clamp = (value: number) =>
    Math.min(Math.max(value, 140), Math.max(layout.width - 140, 140));

  // The pointer sets the drift; leaving the map lets it settle back.
  const drift = (event: PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const style = event.currentTarget.style;
    style.setProperty(
      "--px",
      String(((event.clientX - box.left) / box.width - 0.5) * 2),
    );
    style.setProperty(
      "--py",
      String(((event.clientY - box.top) / box.height - 0.5) * 2),
    );
  };
  const settle = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.style.setProperty("--px", "0");
    event.currentTarget.style.setProperty("--py", "0");
  };

  return (
    <div
      className="v-frame"
      ref={frame}
      onPointerMove={drift}
      onPointerLeave={settle}
      style={lift ? { transform: `translateY(${-lift}px)` } : undefined}
    >
      <svg
        ref={svg}
        className="v-svg"
        data-testid="vault-constellation"
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="group"
        aria-label={words.view.mapName}
      >
        <Gradients id={gradients} />
        {layout.clusters.map((cluster, index) => (
          <ClusterView
            key={cluster.key}
            cluster={cluster}
            depth={DEPTHS[index % DEPTHS.length]}
            gradients={gradients}
            view={view}
            active={active}
            related={related}
            selected={selected}
            onOpen={onOpen}
            onHover={setHovered}
            onFocusKey={setFocused}
          />
        ))}
      </svg>
      {tip && (
        <div
          className="v-tip"
          role="presentation"
          data-below={tip.y < 96 ? "" : undefined}
          data-ai-notes={tip.ai ? "true" : undefined}
          style={{ left: clamp(tip.x), top: tip.y }}
        >
          <p>{tip.text}</p>
          <span>{tip.sub}</span>
        </div>
      )}
    </div>
  );
}
