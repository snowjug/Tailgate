import { TOUR_COPY } from "../../copy/ui";

// What a first visit is offered in place of a tour that opens over the page: a line under the
// headline, in the flow, so that nothing the visitor came to read is covered. It is the visitor's to
// take or leave, and leaving it is remembered like finishing the tour.
export function TourInvite({
  onShow,
  onDismiss,
}: {
  onShow: () => void;
  onDismiss: () => void;
}) {
  return (
    <aside
      className="tour-invite"
      aria-label={TOUR_COPY.inviteRegion}
      data-testid="tour-invite"
    >
      <p>
        <strong>{TOUR_COPY.inviteTitle}</strong>{" "}
        <span className="tour-invite-body">{TOUR_COPY.inviteBody}</span>
      </p>
      <div className="tour-invite-actions">
        <button type="button" className="primary compact" onClick={onShow}>
          {TOUR_COPY.inviteShow}
        </button>
        <button type="button" className="link-button" onClick={onDismiss}>
          {TOUR_COPY.inviteNo}
        </button>
      </div>
    </aside>
  );
}
