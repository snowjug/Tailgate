import { flushSync } from "react-dom";

interface Transition {
  ready?: Promise<unknown>;
  finished?: Promise<unknown>;
  updateCallbackDone?: Promise<unknown>;
}

type Transitioning = Document & {
  startViewTransition?: (update: () => void) => Transition | undefined;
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
  const transition = document_.startViewTransition(() => {
    flushSync(update);
  });
  // A transition that another one replaces is skipped, and its promises reject. Skipping is not
  // an error: the new place is on screen all the same.
  for (const promise of [
    transition?.ready,
    transition?.finished,
    transition?.updateCallbackDone,
  ])
    promise?.catch(() => undefined);
}
