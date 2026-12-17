import { animate, createTimeline, stagger, svg } from "animejs";
import { easing } from "./easing";
import { DURATION, STAGGER } from "./tokens";

// Motion in the Vault always carries a meaning: a lesson or link appearing is data arriving,
// a travelling dot is a recall, a counting number is a total being established.

const hide = (elements: Element[]) =>
  elements.forEach((element) => {
    (element as HTMLElement | SVGElement).style.opacity = "0";
  });

// Reveals only what the scene has not shown before, so a refresh never replays old nodes. Each
// cluster assembles the same way, a beat after the one before: rings, centre, lessons, links,
// then observations and stations. Returns a function that stops it.
export function revealScene(
  root: SVGSVGElement,
  fresh: ReadonlySet<string>,
): () => void {
  if (!fresh.size) return () => undefined;
  const timeline = createTimeline({ defaults: { ease: easing.out } });
  const pop = (from: number) => ({
    opacity: [0, 1],
    scale: [from, 1],
    duration: DURATION.base,
    ease: easing.back,
    delay: stagger(STAGGER.tight),
  });
  root
    .querySelectorAll<SVGGElement>("g.v-cluster")
    .forEach((cluster, index) => {
      const pick = (kind: string) =>
        [
          ...cluster.querySelectorAll<SVGElement>(`[data-reveal="${kind}"]`),
        ].filter((element) => fresh.has(element.dataset.key ?? ""));
      const rings = pick("ring");
      const cores = pick("core");
      const lessons = pick("lesson");
      const links = pick("link");
      const observations = pick("observation");
      const stations = pick("station");
      hide([...rings, ...cores, ...lessons, ...observations, ...stations]);
      const start = index * STAGGER.loose;
      const later = start + DURATION.base + DURATION.fast;
      if (rings.length)
        timeline.add(
          rings,
          { opacity: [0, 1], duration: DURATION.base },
          start,
        );
      if (cores.length) timeline.add(cores, pop(0.6), start + DURATION.instant);
      if (lessons.length)
        timeline.add(lessons, pop(0), start + DURATION.fast + DURATION.instant);
      if (links.length)
        timeline.add(
          svg.createDrawable(links),
          {
            draw: ["0 0", "0 1"],
            duration: DURATION.slow,
            delay: stagger(STAGGER.tight),
          },
          start + DURATION.base,
        );
      if (observations.length) timeline.add(observations, pop(0), later);
      if (stations.length) timeline.add(stations, pop(0.8), later);
    });
  return () => timeline.revert();
}

// One dot per real recall link, travelling from the lesson to where it was reused.
export function startPulses(root: SVGSVGElement): () => void {
  const runs: { revert: () => unknown }[] = [];
  root.querySelectorAll<SVGGElement>("[data-pulse]").forEach((group, index) => {
    const path = group.querySelector<SVGPathElement>("path.v-flow");
    const dot = group.querySelector<SVGCircleElement>(".v-dot");
    if (!path || !dot || typeof path.getTotalLength !== "function") return;
    const motion = svg.createMotionPath(path);
    if (!motion) return;
    const trip = DURATION.scene * 2;
    runs.push(
      animate(dot, {
        ...motion,
        opacity: [
          { to: 1, duration: DURATION.fast },
          { to: 1, duration: trip - 2 * DURATION.fast },
          { to: 0, duration: DURATION.fast },
        ],
        duration: trip,
        ease: easing.inOut,
        loop: true,
        loopDelay: DURATION.scene,
        delay: index * STAGGER.loose,
      }),
    );
  });
  return () => runs.forEach((run) => run.revert());
}

// A number settling on its value: the count is a fact being established, not decoration.
export function countTo(
  element: HTMLElement,
  from: number,
  to: number,
): () => void {
  const state = { value: from };
  const run = animate(state, {
    value: to,
    duration: DURATION.slow,
    ease: easing.out,
    onUpdate: () => {
      element.textContent = String(Math.round(state.value));
    },
  });
  return () => run.pause();
}

// Bars of the operations strip grow from the baseline in the order the calls happened.
export function growBars(elements: HTMLElement[]): () => void {
  if (!elements.length) return () => undefined;
  const run = animate(elements, {
    scaleY: [0, 1],
    opacity: [0, 1],
    duration: DURATION.base,
    ease: easing.out,
    delay: stagger(STAGGER.base),
  });
  return () => run.revert();
}
