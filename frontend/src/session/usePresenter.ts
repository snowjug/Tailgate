import { useCallback, useEffect, useRef, useState } from "react";

const IDLE_MS = 3000;

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

// Presenter mode: the chrome steps aside and the story fills the screen (fullscreen where the
// browser allows it). P toggles it, Escape leaves it, 1 to 5 switch screens while it is on.
// `idle` turns true after a few quiet seconds so the controls and the pointer can fade away.
export function usePresenter(onScreen: (index: number) => void) {
  const [presenting, setPresenting] = useState(false);
  const [idle, setIdle] = useState(false);
  const timer = useRef(0);

  const enter = useCallback(() => {
    setPresenting(true);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);
  const leave = useCallback(() => {
    setPresenting(false);
    if (document.fullscreenElement)
      document.exitFullscreen().catch(() => undefined);
  }, []);
  const toggle = useCallback(
    () => (presenting ? leave() : enter()),
    [presenting, enter, leave],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditable(event.target)) return;
      if (event.key === "p" || event.key === "P") {
        event.preventDefault();
        toggle();
      } else if (presenting && event.key === "Escape") {
        leave();
      } else if (presenting && /^[1-5]$/.test(event.key)) {
        onScreen(Number(event.key) - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presenting, toggle, leave, onScreen]);

  // The browser's own Escape leaves fullscreen first: follow it.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setPresenting(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!presenting) {
      setIdle(false);
      return;
    }
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    for (const name of events) window.addEventListener(name, wake);
    return () => {
      window.clearTimeout(timer.current);
      for (const name of events) window.removeEventListener(name, wake);
    };
  }, [presenting]);

  return { presenting, idle, toggle, enter, leave };
}
