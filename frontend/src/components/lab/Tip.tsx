import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const WIDTH = 280;
const MARGIN = 8;

interface Place {
  x: number;
  y: number;
  below: boolean;
}

// A bubble beside its trigger on hover or keyboard focus, dismissed with Escape. It is visual
// only: whatever it says that matters is also in the trigger's own accessible name or text.
export function Tip({
  text,
  children,
  focusable = false,
  label,
  group = false,
  describedBy,
  className,
}: {
  text: ReactNode;
  children: ReactNode;
  focusable?: boolean;
  // Names the trigger: an image when it is only an icon, a group when it holds readable content.
  label?: string;
  group?: boolean;
  // A hidden element holding what the bubble says, for readers who never see the bubble.
  describedBy?: string;
  className?: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const hide = useCallback(() => setPlace(null), []);

  const show = useCallback(() => {
    const rect = host.current?.getBoundingClientRect();
    if (!rect) return;
    const half = Math.min(WIDTH, window.innerWidth - 2 * MARGIN) / 2;
    const middle = rect.left + rect.width / 2;
    const below = rect.top < 96;
    setPlace({
      x: Math.min(
        Math.max(middle, MARGIN + half),
        window.innerWidth - MARGIN - half,
      ),
      y: below ? rect.bottom + 8 : rect.top - 8,
      below,
    });
  }, []);

  // A long bubble may not fit above its trigger: once it is measured, it goes below when there is
  // more room there.
  useLayoutEffect(() => {
    const rect = host.current?.getBoundingClientRect();
    const height = bubble.current?.offsetHeight;
    if (!place || place.below || !rect || !height) return;
    const above = rect.top - 8 - MARGIN;
    const under = window.innerHeight - rect.bottom - 8 - MARGIN;
    if (height > above && under > above)
      setPlace({ ...place, y: rect.bottom + 8, below: true });
  }, [place]);

  useEffect(() => {
    if (!place) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [place, hide]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !place) return;
    event.stopPropagation();
    hide();
  }

  return (
    <span
      ref={host}
      className={className ? `tip-host ${className}` : "tip-host"}
      tabIndex={focusable ? 0 : undefined}
      role={label ? (group ? "group" : "img") : undefined}
      aria-label={label}
      aria-describedby={describedBy}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={onKeyDown}
    >
      {children}
      {place &&
        createPortal(
          <span
            ref={bubble}
            className="tip"
            data-below={place.below}
            style={{ left: place.x, top: place.y }}
            aria-hidden="true"
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}
