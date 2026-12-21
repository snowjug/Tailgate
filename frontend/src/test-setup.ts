import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach } from "vitest";
import { cleanup, configure } from "@testing-library/react";
import { setView } from "./copy/view";

// A loaded CI runner can take seconds to load a lazy chunk or to settle a fetch. A test that
// passes still returns the moment its condition holds, so the long limit only costs a real failure.
configure({ asyncUtilTimeout: 5000 });

// The interface speaks Plain by default. The tests written before Phase 9 pin the Technical wording
// (the names of the roles, test ids, plan versions), so each test starts in the Technical view;
// a test of the Plain words puts the interface in it with setView("plain").
beforeEach(() => setView("technical", { remember: false }));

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
