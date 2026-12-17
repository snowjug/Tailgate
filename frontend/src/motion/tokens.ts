// One motion system for every screen. The same values exist as CSS variables (--dur-*, --ease-*)
// in styles/tokens.css. Every animation must mean something: a cause, an effect or a state change
// that really happened, never decoration that competes with data. Animate transform and opacity.
export const DURATION = {
  instant: 90,
  fast: 160,
  base: 280,
  slow: 480,
  scene: 900,
} as const;

// The curves behind --ease-* in styles/tokens.css, as strings. Anime.js 4.5 no longer parses
// "cubicBezier(...)" strings (it warns and goes linear), so animations import the ready-made
// easing functions from ./easing instead of these strings.
export const EASE = {
  out: "cubicBezier(.16, 1, .3, 1)",
  inOut: "cubicBezier(.65, 0, .35, 1)",
  back: "cubicBezier(.34, 1.56, .64, 1)",
  linear: "linear",
} as const;

// Delay between siblings of one reveal, in milliseconds.
export const STAGGER = { tight: 24, base: 48, loose: 96 } as const;

export type Tone = "cyan" | "rose" | "violet" | "emerald" | "amber" | "slate";

// The agents and what they mean, so a colour always says who acted.
export const AGENT_TONE = {
  strategist: "cyan",
  nemesis: "rose",
  verifier: "emerald",
  historian: "violet",
} as const satisfies Record<string, Tone>;
