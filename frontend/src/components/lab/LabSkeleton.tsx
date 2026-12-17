// What the Lab looks like while it loads, and while its code does: the shape of the screen,
// shimmering, with no content to mistake for a measurement.
export function LabSkeleton() {
  return (
    <div className="lab" data-evidence="loading" aria-busy="true">
      <p className="sr-only" role="status">
        Loading the benchmarks
      </p>
      <div className="lab-head" aria-hidden="true">
        <span className="skeleton skeleton-line" />
        <span className="skeleton skeleton-pill" />
      </div>
      <div className="lab-picker" aria-hidden="true">
        <span className="skeleton skeleton-chip" />
        <span className="skeleton skeleton-chip" />
      </div>
      <div className="skeleton skeleton-verdict" aria-hidden="true" />
      <div className="skeleton skeleton-race" aria-hidden="true" />
      <div className="skeleton skeleton-plots" aria-hidden="true" />
    </div>
  );
}
