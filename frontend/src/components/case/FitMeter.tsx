import type { Fit } from "../../types";

const LIT: Record<Fit, number> = { weak: 1, partial: 2, strong: 3 };

// How close a match, as three bars that fill up: one for a loose match, two for a partial one, three
// for a close one. It only adds to the words beside it, which always say the same thing.
export function FitMeter({ fit }: { fit: Fit }) {
  return (
    <span className="fit-meter" data-fit={fit} aria-hidden="true">
      {[1, 2, 3].map((step) => (
        <i key={step} data-on={step <= LIT[fit]} />
      ))}
    </span>
  );
}
