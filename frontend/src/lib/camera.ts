import type { Beat, Glyph, Scene } from "./scene";
import type { Layout, Point } from "../components/hero/geometry";

// Where the camera looks while the story plays: it follows the actor of the event that was just
// revealed. All of it is derived from the beat, so scrubbing moves the camera exactly.
export type Focus =
  "overview" | "strategist" | "nemesis" | "core" | "hindsight";

export interface Camera {
  focus: Focus;
  // Percent of the stage to translate by, after scaling it about ORIGIN.
  tx: number;
  ty: number;
  scale: number;
}

export const FOLLOW_SCALE = 1.1;
export const KILL_SCALE = 1.5;
// How far (percent of the stage) the camera slides the stage while it follows an actor. The zoom
// alone would allow 5, but the figures and the test chips sit within 9% of the edges and have to
// stay on screen, so the follow is the gentler of the two. The kill cam is a close-up and is not
// held to it.
export const FOLLOW_PAN = 3;

// The failure the Verifier just proved, when that is what the last revealed event was.
export interface Kill {
  key: string;
  testId: string;
  failureClass: string | null;
  glyph: Glyph | null;
}

export function killOf(scene: Scene | null, runId: string): Kill | null {
  const beat = scene?.beat;
  if (
    !scene ||
    !beat ||
    beat.kind !== "test_result" ||
    beat.passed !== false ||
    !beat.testId
  )
    return null;
  const test =
    scene.tests.find(
      (item) => item.id === beat.testId && item.round === beat.round,
    ) ?? scene.tests.find((item) => item.id === beat.testId);
  return {
    key: `${runId}:${beat.sequence}`,
    testId: beat.testId,
    failureClass: test?.failureClass ?? null,
    glyph: test?.glyph ?? null,
  };
}

export function focusOf(beat: Beat | null): Focus {
  switch (beat?.kind) {
    case "attack":
      return "nemesis";
    case "strategy":
    case "revision":
      return "strategist";
    case "test_result":
    case "regression":
    case "swarm":
      return "core";
    case "recalled":
    case "retained":
      return "hindsight";
    default:
      return "overview";
  }
}

const POINT: Record<Exclude<Focus, "overview">, (layout: Layout) => Point> = {
  strategist: (layout) => layout.strategist,
  nemesis: (layout) => layout.nemesis,
  core: (layout) => layout.shield,
  hindsight: (layout) => layout.hindsight,
};

// The camera scales about a point below the middle, so the figures grow upwards and the floor,
// with the dock over it, stays where it is. The same point goes to CSS as the transform origin.
export const ORIGIN: Point = { x: 50, y: 70 };

// How far to translate (percent of the stage) to bring an actor to the middle after scaling about
// the origin, never so far that an edge of the scaled stage comes into view.
function aim(actor: number, origin: number, scale: number): number {
  const wanted = 50 - origin - scale * (actor - origin);
  return Math.max(
    -(scale - 1) * (100 - origin),
    Math.min((scale - 1) * origin, wanted),
  );
}

export function cameraFor(
  beat: Beat | null,
  layout: Layout,
  options: { killing: boolean; still: boolean },
): Camera {
  const focus = options.killing ? "core" : focusOf(beat);
  if (focus === "overview" || options.still)
    return {
      focus: options.still ? "overview" : focus,
      tx: 0,
      ty: 0,
      scale: 1,
    };
  const scale = options.killing ? KILL_SCALE : FOLLOW_SCALE;
  const reach = options.killing ? Infinity : FOLLOW_PAN;
  const point = POINT[focus](layout);
  return {
    focus,
    scale,
    tx: Math.max(
      -reach,
      Math.min(reach, aim((point.x / layout.width) * 100, ORIGIN.x, scale)),
    ),
    ty: aim((point.y / layout.height) * 100, ORIGIN.y, scale),
  };
}
