import type { RoundView } from "../../lib/runView";
import { testStateOf } from "../../lib/testState";
import { crackPath, hexPath, type Point } from "../hero/geometry";

const STRATEGIST: Point = { x: 44, y: 64 };
const SHIELD: Point = { x: 160, y: 64 };
const NEMESIS: Point = { x: 276, y: 64 };

// The round as a small still of the Arena: the shield with a layer for each plan version, a beam
// for each attack, a crack where the Verifier proved a failure and a green mark where it held or
// was fixed. It is drawn from the round's own record, so it shows nothing that did not happen.
export function RoundThumb({ round }: { round: RoundView }) {
  const layers = Math.min(
    4,
    round.planVersion + (round.added.length > 0 ? 1 : 0),
  );
  const outer = 14 + 11 * layers;
  const rows = round.tests.slice(0, 4);
  return (
    <svg
      className="thumb"
      viewBox="0 0 320 128"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="thumb-link"
        data-tone="cyan"
        d={`M${STRATEGIST.x + 22} ${STRATEGIST.y}H${SHIELD.x - 14}`}
      />
      <path
        className="thumb-link"
        data-tone="rose"
        d={`M${NEMESIS.x - 22} ${NEMESIS.y}H${SHIELD.x + 14}`}
      />
      <path
        className="thumb-core"
        data-tone="cyan"
        d={hexPath(STRATEGIST, 20)}
      />
      <circle
        className="thumb-core"
        data-tone="rose"
        cx={NEMESIS.x}
        cy={NEMESIS.y}
        r="20"
      />
      {Array.from({ length: layers }, (_, index) => (
        <path
          key={index}
          className="thumb-layer"
          d={hexPath(SHIELD, 14 + 11 * (index + 1))}
          style={{ opacity: 0.3 + (0.7 * (index + 1)) / layers }}
        />
      ))}
      <path className="thumb-base" d={hexPath(SHIELD, 14)} />
      {rows.map((row, index) => {
        const state = testStateOf(row);
        const spread = (index - (rows.length - 1) / 2) * 20;
        const at: Point = { x: SHIELD.x + outer * 0.87, y: SHIELD.y + spread };
        return (
          <g key={row.testId} data-state={state}>
            <path
              className="thumb-beam"
              d={`M${NEMESIS.x - 22} ${NEMESIS.y + spread * 0.4}L${at.x} ${at.y}`}
            />
            {(state === "failed" ||
              state === "fixed" ||
              state === "unresolved") && (
              <path className="thumb-crack" d={crackPath(row.testId, at, 22)} />
            )}
            <circle className="thumb-dot" cx={at.x} cy={at.y} r="4" />
          </g>
        );
      })}
    </svg>
  );
}
