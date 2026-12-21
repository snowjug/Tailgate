import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { TOUR, TOUR_COPY } from "../../copy/ui";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";

// How much of the top and the bottom of the window the header and the dock take.
const SHELL_TOP = 72;
const SHELL_BOTTOM = 120;

// A tour of five steps that points at the real controls. A first visit is offered it (TourInvite) and
// the "?" in the header opens it at any time. It never blocks the page: the page behind stays usable,
// and using it (pressing the very button the tour points at, say) ends the tour. Escape or "Skip the
// tour" ends it too, and it is not offered again.
export function Tour({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reduced = usePrefersReducedMotion();
  const step = TOUR[index];

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  const measure = useCallback(() => {
    const target = document.querySelector<HTMLElement>(
      `[data-tour="${step.target}"]`,
    );
    const rect = target?.getBoundingClientRect();
    setBox(rect && rect.width > 0 && rect.height > 0 ? rect : null);
  }, [step.target]);

  useLayoutEffect(() => {
    if (!open) return;
    const target = document.querySelector<HTMLElement>(
      `[data-tour="${step.target}"]`,
    );
    // The page moves only when the top of what is pointed at is out of sight, so that a control
    // that is partly below the fold does not carry the headline away with it.
    const top = target?.getBoundingClientRect().top;
    if (
      top !== undefined &&
      (top < SHELL_TOP || top > window.innerHeight - SHELL_BOTTOM)
    )
      target?.scrollIntoView?.({
        block: "center",
        behavior: reduced ? "auto" : "smooth",
      });
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    const settle = window.setTimeout(measure, 400);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.clearTimeout(settle);
    };
  }, [open, step.target, measure, reduced]);

  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open, index]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const at = event.target;
      if (at instanceof Element && !at.closest(".tour-card, .rail-tour"))
        onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open, onClose]);

  if (!open) return null;
  const last = index === TOUR.length - 1;
  // The card keeps clear of what it points at: it sits at the top when the target is low on the page.
  const low = box ? box.top + box.height / 2 > window.innerHeight / 2 : false;
  return (
    <>
      {box && (
        <div
          className="tour-ring"
          aria-hidden="true"
          style={{
            left: box.left - 6,
            top: box.top - 6,
            width: box.width + 12,
            height: box.height + 12,
          }}
        />
      )}
      <section
        className="tour-card glass"
        role="dialog"
        aria-modal="false"
        aria-label={TOUR_COPY.region}
        data-position={low ? "top" : "bottom"}
        data-testid="tour"
      >
        <p className="tour-count">
          {index + 1} of {TOUR.length}
        </p>
        <h2 ref={heading} tabIndex={-1}>
          {step.title}
        </h2>
        <p>{step.body}</p>
        <div className="tour-actions">
          <button type="button" className="link-button" onClick={onClose}>
            {TOUR_COPY.skip}
          </button>
          <span className="tour-spacer" />
          {index > 0 && (
            <button
              type="button"
              className="secondary compact"
              onClick={() => setIndex(index - 1)}
            >
              {TOUR_COPY.back}
            </button>
          )}
          <button
            type="button"
            className="primary compact"
            onClick={() => (last ? onClose() : setIndex(index + 1))}
          >
            {last ? TOUR_COPY.done : TOUR_COPY.next}
          </button>
        </div>
      </section>
    </>
  );
}
