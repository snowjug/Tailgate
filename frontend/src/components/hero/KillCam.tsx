import { useEffect, useState } from "react";
import { PICTURE } from "../../copy/picture";
import { useView } from "../../copy/view";
import { wordsFor } from "../../copy/words";
import type { Kill } from "../../lib/camera";
import { failureClassLabel } from "../../lib/labels";
import { Count } from "../Count";

// What the broken invariant's number counts, by failure class (the same keys the glyph reads).
// The Plain view names the situation under the number instead, so it needs no unit.
const UNIT: Record<string, string> = {
  "capacity-overload": "timeouts",
  "async-payment-after-reservation-expiry": "holders",
  "duplicate-event": "claims",
  "concurrent-allocation": "bookings",
};

const asPercent = (n: number) => `${Math.round(n)}%`;
const asWhole = (n: number) => Math.round(n).toLocaleString("en-US");
const COUNT_MS = 900;

// The kill cam: when the Verifier proves a failure, the camera slows and moves in on the broken
// shield and the number that broke counts up to the value it was measured at. Nothing here is
// invented: the number is the evidence of the executed test, and without one there is no number.
export function KillCam({ kill }: { kill: Kill | null }) {
  return (
    <div className="killcam" data-on={kill !== null} aria-hidden="true">
      <div className="killcam-vignette" />
      {kill && <Reading key={kill.key} kill={kill} />}
    </div>
  );
}

function Reading({ kill }: { kill: Kill }) {
  const view = useView();
  const plain = view === "plain";
  const raw = kill.glyph?.value ?? null;
  const target = raw === null ? null : Number(raw.replace(/[%,]/g, ""));
  const [shown, setShown] = useState(0);
  // Mounted at zero, then sent to the measured value, so the count is seen.
  useEffect(() => {
    if (target === null || Number.isNaN(target)) return;
    const frame = requestAnimationFrame(() => setShown(target));
    return () => cancelAnimationFrame(frame);
  }, [target]);
  const unit =
    !plain && kill.failureClass ? UNIT[kill.failureClass] : undefined;
  return (
    <div className="killcam-reading">
      {target !== null && !Number.isNaN(target) ? (
        <>
          <Count
            value={shown}
            format={raw?.endsWith("%") ? asPercent : asWhole}
            className="killcam-number"
            duration={COUNT_MS}
          />
          {unit && <span className="killcam-unit">{unit}</span>}
        </>
      ) : (
        <span className="killcam-class">
          {plain
            ? PICTURE.plain.broke
            : kill.failureClass
              ? failureClassLabel(kill.failureClass)
              : PICTURE.technical.broke}
        </span>
      )}
      <span className={plain ? "killcam-test" : "killcam-test mono"}>
        {wordsFor(view).test(kill.testId).title}
      </span>
    </div>
  );
}
