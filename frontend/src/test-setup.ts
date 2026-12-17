import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup, configure } from "@testing-library/react";

// A loaded CI runner can take seconds to load a lazy chunk or to settle a fetch. A test that
// passes still returns the moment its condition holds, so the long limit only costs a real failure.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no matchMedia. Tests that care stub it, and unstubbing must land on this
// baseline (no media query matches), never on undefined: a late render would then throw.
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  writable: true,
  value: (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

afterEach(cleanup);
