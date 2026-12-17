import { animate } from "animejs";
import { X } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { easing } from "../../motion/easing";
import { DURATION } from "../../motion/tokens";
import { usePrefersReducedMotion } from "../../session/usePrefersReducedMotion";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

const reachable = (node: HTMLElement) =>
  node.tagName === "SUMMARY" || !node.closest("details:not([open])");

// A modal side drawer: it takes focus, keeps Tab inside, closes with Escape or a click outside,
// and hands focus back to whatever opened it.
export function Drawer({
  open,
  title,
  onClose,
  returnFocus,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  // The control that opened it: some browsers do not focus a button when it is clicked.
  returnFocus: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const titleId = useId();
  const reduced = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || reduced || !panel.current) return;
    const slide = animate(panel.current, {
      translateX: ["100%", "0%"],
      duration: DURATION.base,
      ease: easing.out,
      onComplete: () => slide.revert(),
    });
    return () => {
      slide.revert();
    };
  }, [open, reduced]);

  useEffect(() => {
    if (!open) return;
    const covered = Array.from(document.body.children).filter(
      (node): node is HTMLElement =>
        node instanceof HTMLElement && node !== root.current && !node.inert,
    );
    covered.forEach((node) => {
      node.inert = true;
    });
    panel.current?.focus();
    const opener = returnFocus.current;
    return () => {
      covered.forEach((node) => {
        node.inert = false;
      });
      opener?.focus();
    };
  }, [open, returnFocus]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  function trap(event: KeyboardEvent) {
    if (event.key !== "Tab" || !panel.current) return;
    const nodes = Array.from(
      panel.current.querySelectorAll<HTMLElement>(FOCUSABLE),
    ).filter(reachable);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;
  return createPortal(
    <div className="lab-drawer" ref={root}>
      <div className="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <div
        className="drawer-panel"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trap}
      >
        <header className="drawer-head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="drawer-close"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
