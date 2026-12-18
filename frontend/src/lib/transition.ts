import { flushSync } from "react-dom";

type Transitioning = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

// Move between places with the browser's View Transition (a cross-fade the stylesheet shapes)
// where it exists, and with an instant swap everywhere else, or when motion is not wanted.
// `update` must change what is on screen synchronously, which is why React is flushed inside it.
export function viewTransition(update: () => void, animate: boolean): void {
  const document_ = document as Transitioning;
  if (!animate || typeof document_.startViewTransition !== "function") {
    update();
    return;
  }
  document_.startViewTransition(() => {
    flushSync(update);
  });
}
