import type { LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { countTo } from "../../motion/vault";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";

interface Props {
  icon: LucideIcon;
  value: number;
  label: string;
  tone: "violet" | "cyan" | "emerald" | "neutral";
  testId?: string;
}

// A big numeral with its icon. The number counts up once when it is first established.
export function Counter({ icon: Icon, value, label, tone, testId }: Props) {
  const number = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const reduced = usePrefersReducedMotion();
  useLayoutEffect(() => {
    const element = number.current;
    if (!element) return;
    if (reduced || shown.current === value) {
      element.textContent = String(value);
      shown.current = value;
      return;
    }
    element.textContent = String(shown.current);
    const from = shown.current;
    shown.current = value;
    return countTo(element, from, value);
  }, [value, reduced]);
  return (
    <li className={`v-counter v-tone-${tone}`} data-testid={testId}>
      <span className="v-counter-icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <span className="v-num" ref={number}>
        {value}
      </span>
      <span className="v-counter-label">{label}</span>
    </li>
  );
}
