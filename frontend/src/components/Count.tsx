import { animate } from "animejs";
import { useEffect, useRef, useState } from "react";
import { easing } from "../motion/easing";
import { DURATION } from "../motion/tokens";
import { usePrefersReducedMotion } from "../session/usePrefersReducedMotion";

const whole = (n: number) => Math.round(n).toLocaleString("en-US");

// A number that counts to its new value, so a change is seen as an effect of what just happened.
// The final value is always in `data-value`, and in the text once the count settles.
export function Count({
  value,
  format = whole,
  className,
  duration = DURATION.slow,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
  duration?: number;
}) {
  const reduced = usePrefersReducedMotion();
  const element = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const [initial] = useState(() => format(value));

  useEffect(() => {
    const node = element.current;
    if (!node) return;
    if (reduced || shown.current === value) {
      node.textContent = format(value);
      shown.current = value;
      return;
    }
    const state = { n: shown.current };
    const run = animate(state, {
      n: value,
      duration,
      ease: easing.out,
      onUpdate: () => {
        shown.current = state.n;
        node.textContent = format(state.n);
      },
      onComplete: () => {
        shown.current = value;
        node.textContent = format(value);
      },
    });
    return () => {
      run.pause();
      shown.current = value;
      node.textContent = format(value);
    };
  }, [value, reduced, format, duration]);

  return (
    <span ref={element} className={className} data-value={value}>
      {initial}
    </span>
  );
}
