import { describe, expect, it } from "vitest";
import { CHIPS_INSET, TALL, WIDE } from "../components/hero/geometry";
import { recordedRun } from "../replay";
import {
  cameraFor,
  focusOf,
  FOLLOW_PAN,
  FOLLOW_SCALE,
  KILL_SCALE,
  killOf,
  ORIGIN,
} from "./camera";
import { deriveRun } from "./runView";
import { sceneOf, type Beat, type BeatKind } from "./scene";

const beat = (kind: BeatKind): Beat => ({
  kind,
  sequence: 1,
  round: 1,
  testIds: [],
  testId: null,
  passed: null,
  added: [],
  items: 0,
});

describe("the camera", () => {
  it("follows whoever acted in the event that was just revealed", () => {
    expect(focusOf(beat("attack"))).toBe("nemesis");
    expect(focusOf(beat("revision"))).toBe("strategist");
    expect(focusOf(beat("strategy"))).toBe("strategist");
    expect(focusOf(beat("test_result"))).toBe("core");
    expect(focusOf(beat("regression"))).toBe("core");
    expect(focusOf(beat("retained"))).toBe("hindsight");
    expect(focusOf(beat("recalled"))).toBe("hindsight");
    expect(focusOf(beat("completed"))).toBe("overview");
    expect(focusOf(null)).toBe("overview");
  });

  it("looks at the whole scene when nothing is being followed", () => {
    expect(
      cameraFor(beat("completed"), WIDE, { killing: false, still: false }),
    ).toEqual({ focus: "overview", tx: 0, ty: 0, scale: 1 });
  });

  it("moves toward the actor but never far enough to show the edge of the stage", () => {
    const strategist = cameraFor(beat("revision"), WIDE, {
      killing: false,
      still: false,
    });
    expect(strategist.scale).toBe(FOLLOW_SCALE);
    // The Strategist is on the left, so the scene slides right, and no further than the room
    // that the zoom gives (50 * (scale - 1) percent).
    expect(strategist.tx).toBeGreaterThan(0);
    expect(strategist.tx).toBeLessThanOrEqual(50 * (FOLLOW_SCALE - 1) + 1e-9);
    const nemesis = cameraFor(beat("attack"), WIDE, {
      killing: false,
      still: false,
    });
    expect(nemesis.tx).toBeLessThan(0);
    expect(Math.abs(nemesis.tx)).toBeLessThanOrEqual(
      50 * (FOLLOW_SCALE - 1) + 1e-9,
    );
  });

  it("keeps both figures and the attacker's test chips on screen at the farthest it follows", () => {
    const options = { killing: false, still: false };
    const strategist = cameraFor(beat("revision"), WIDE, options);
    const nemesis = cameraFor(beat("attack"), WIDE, options);
    expect(Math.abs(strategist.tx)).toBeLessThanOrEqual(FOLLOW_PAN);
    expect(Math.abs(nemesis.tx)).toBeLessThanOrEqual(FOLLOW_PAN);
    // Where a point of the stage (percent across) lands on screen once the camera has moved.
    const seen = (x: number, tx: number) =>
      ORIGIN.x + FOLLOW_SCALE * (x - ORIGIN.x) + tx;
    // A figure with its label reaches this far from its centre, as a percentage of the stage.
    const reach = 4.5;
    const left = (WIDE.strategist.x / WIDE.width) * 100 - reach;
    const right = (WIDE.nemesis.x / WIDE.width) * 100 + reach;
    // The stage slides right to follow the Strategist, so the right side is what leaves first.
    expect(seen(right, strategist.tx)).toBeLessThanOrEqual(100);
    expect(seen(100 - CHIPS_INSET, strategist.tx)).toBeLessThanOrEqual(100);
    expect(seen(left, nemesis.tx)).toBeGreaterThanOrEqual(0);
  });

  it("zooms to the broken shield on a proved failure, whatever the last beat was", () => {
    const kill = cameraFor(beat("test_result"), WIDE, {
      killing: true,
      still: false,
    });
    expect(kill).toMatchObject({ focus: "core", scale: KILL_SCALE });
    // The shield is at the centre of the wide stage across: the zoom needs no sideways shift.
    expect(kill.tx).toBeCloseTo(0);
  });

  it("never lets an edge of the stage come into view, whoever it follows", () => {
    const kinds: BeatKind[] = [
      "attack",
      "strategy",
      "revision",
      "test_result",
      "regression",
      "retained",
      "recalled",
    ];
    for (const layout of [WIDE, TALL]) {
      for (const kind of kinds) {
        for (const killing of [false, true]) {
          const camera = cameraFor(beat(kind), layout, {
            killing,
            still: false,
          });
          for (const [origin, shift] of [
            [ORIGIN.x, camera.tx],
            [ORIGIN.y, camera.ty],
          ]) {
            const near = origin + camera.scale * (0 - origin) + shift;
            const far = origin + camera.scale * (100 - origin) + shift;
            expect(near).toBeLessThanOrEqual(1e-9);
            expect(far).toBeGreaterThanOrEqual(100 - 1e-9);
          }
        }
      }
    }
  });

  it("stays still when motion is not wanted", () => {
    expect(
      cameraFor(beat("attack"), WIDE, { killing: true, still: true }),
    ).toEqual({ focus: "overview", tx: 0, ty: 0, scale: 1 });
  });
});

describe("the kill cam", () => {
  const ecommerce = recordedRun("ecommerce");
  const ticketing = recordedRun("ticketing");
  const sceneAt = (record: typeof ecommerce, count: number) => {
    const view = deriveRun(record, count);
    if (!view) throw new Error("no view");
    return sceneOf(view);
  };
  const failing = ecommerce.events.findIndex(
    (event) => event.kind === "test_result",
  );

  it("is the failure the Verifier just proved, with the number its evidence recorded", () => {
    const kill = killOf(sceneAt(ecommerce, failing + 1), "run-1");
    expect(kill).toMatchObject({
      testId: "EC-LOAD-TIMEOUT",
      failureClass: "capacity-overload",
      glyph: { value: "90%" },
    });
    expect(kill?.key).toContain("run-1");
    const later = ecommerce.events.findIndex(
      (event, index) => index > failing && event.kind === "test_result",
    );
    expect(killOf(sceneAt(ecommerce, later + 1), "run-1")).toMatchObject({
      testId: "EC-RESERVATION-EXPIRY",
      glyph: { value: "2" },
    });
  });

  it("is over as soon as the next event is revealed, and has not begun before the result", () => {
    expect(killOf(sceneAt(ecommerce, failing + 2), "run-1")).toBeNull();
    expect(killOf(sceneAt(ecommerce, failing), "run-1")).toBeNull();
    expect(killOf(null, "run-1")).toBeNull();
  });

  it("is not a kill when the test passed", () => {
    const passed = ticketing.events.findIndex(
      (event) =>
        event.kind === "test_result" &&
        (event.data.result as { passed: boolean }).passed,
    );
    expect(passed).toBeGreaterThan(0);
    expect(killOf(sceneAt(ticketing, passed + 1), "run-1")).toBeNull();
  });
});
