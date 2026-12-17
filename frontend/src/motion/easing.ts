import { cubicBezier } from "animejs";
import { EASE } from "./tokens";

// anime.js 4.5 no longer reads "cubicBezier(...)" strings (it warns and falls back to linear),
// so the string tokens become easing functions here.
function bezier(token: string) {
  const [x1, y1, x2, y2] = (token.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  return cubicBezier(x1, y1, x2, y2);
}

export const easing = {
  out: bezier(EASE.out),
  inOut: bezier(EASE.inOut),
  back: bezier(EASE.back),
} as const;
