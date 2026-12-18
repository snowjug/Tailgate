import { useEffect, type RefObject } from "react";

// A native modal dialog opened and closed from state: the focus trap, Escape and the return of
// focus come with it. Where a browser has no showModal (and in the test DOM) it opens as a plain
// dialog.
export function useModal(
  ref: RefObject<HTMLDialogElement | null>,
  open: boolean,
) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) {
      if (typeof element.showModal === "function") element.showModal();
      else element.setAttribute("open", "");
    } else if (!open && element.open) {
      if (typeof element.close === "function") element.close();
      else element.removeAttribute("open");
    }
  }, [open, ref]);
}
