import { animate, svg } from "animejs";
import { easing } from "./easing";
import { DURATION } from "./tokens";

// Each motion starts from a real change in the run and hands back a function that stops it and
// leaves the element in its resting state.
export type Stop = () => void;

const idle: Stop = () => undefined;

// A node that has just appeared: scales up and fades in.
export function popIn(element: HTMLElement, delay = 0): Stop {
  const animation = animate(element, {
    opacity: [0, 1],
    scale: [0.88, 1],
    duration: DURATION.base,
    delay,
    ease: easing.back,
    onComplete: () => animation.revert(),
  });
  return () => animation.revert();
}

// A label that has just appeared, once its edge is on its way.
export function fadeIn(element: Element, delay = 0): Stop {
  const animation = animate(element, {
    opacity: [0, 1],
    duration: DURATION.base,
    delay,
    ease: easing.out,
    onComplete: () => animation.revert(),
  });
  return () => animation.revert();
}

// An edge that has just appeared: the line draws itself from its source to its target.
export function drawIn(path: SVGGeometryElement, delay = 0): Stop {
  if (typeof path.getTotalLength !== "function") return idle;
  const length = path.getTotalLength();
  const rest = () => {
    path.style.removeProperty("stroke-dasharray");
    path.style.removeProperty("stroke-dashoffset");
  };
  path.style.strokeDasharray = `${length}`;
  path.style.strokeDashoffset = `${length}`;
  const animation = animate(path, {
    strokeDashoffset: [length, 0],
    duration: DURATION.slow,
    delay,
    ease: easing.out,
    onComplete: rest,
  });
  return () => {
    animation.revert();
    rest();
  };
}

// A verdict that failed: a short shake, like a rejected input.
export function shake(element: HTMLElement): Stop {
  const animation = animate(element, {
    translateX: [0, -5, 5, -4, 3, -1, 0],
    duration: DURATION.base,
    ease: easing.out,
    onComplete: () => animation.revert(),
  });
  return () => animation.revert();
}

// A verdict that held: the ring around the node lights up once and fades.
export function glow(ring: HTMLElement): Stop {
  const animation = animate(ring, {
    opacity: [0, 1, 0],
    scale: [0.96, 1.04],
    duration: DURATION.slow,
    ease: easing.out,
    onComplete: () => animation.revert(),
  });
  return () => animation.revert();
}

// The fix travelling from the failing test to the plan that answers it, once.
export function travel(dot: SVGElement, path: SVGPathElement, delay = 0): Stop {
  if (typeof path.getTotalLength !== "function") return idle;
  const { translateX, translateY } = svg.createMotionPath(path);
  const animation = animate(dot, {
    translateX,
    translateY,
    opacity: [0, 1, 1, 0],
    duration: DURATION.scene,
    delay,
    ease: easing.inOut,
    onComplete: () => animation.revert(),
  });
  return () => animation.revert();
}
