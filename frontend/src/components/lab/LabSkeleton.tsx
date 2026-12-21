import { LAB } from "../../copy/lab";
import { useView } from "../../copy/view";

// What the Lab looks like while it loads: the shape of the screen, shimmering, with no content to
// mistake for a measurement. The Plain view's screen starts with the answer and the list of what was
// measured, so those are the shapes it shows.
export function LabSkeleton() {
  const view = useView();
  return (
    <div className="lab" data-evidence="loading" aria-busy="true">
      <p className="sr-only" role="status">
        {LAB[view].loading}
      </p>
      <div className="lab-head" aria-hidden="true">
        <span className="skeleton skeleton-line" />
        <span className="skeleton skeleton-pill" />
      </div>
      <div className="lab-picker" aria-hidden="true">
        <span className="skeleton skeleton-chip" />
        <span className="skeleton skeleton-chip" />
      </div>
      {view === "plain" ? (
        <>
          <div className="skeleton skeleton-answer" aria-hidden="true" />
          <div className="skeleton skeleton-measures" aria-hidden="true" />
        </>
      ) : (
        <div className="skeleton skeleton-verdict" aria-hidden="true" />
      )}
      <div className="skeleton skeleton-race" aria-hidden="true" />
      <div className="skeleton skeleton-plots" aria-hidden="true" />
    </div>
  );
}
