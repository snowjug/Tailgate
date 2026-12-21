export const TOUR_KEY = "tailgate.tour";

// Whether the first-visit tour has been done. It is kept apart from the tour itself, which is only
// loaded when it is shown.
export function tourDone(): boolean {
  try {
    return window.localStorage.getItem(TOUR_KEY) === "done";
  } catch {
    return false;
  }
}

export function markTourDone() {
  try {
    window.localStorage.setItem(TOUR_KEY, "done");
  } catch {
    // Without storage the tour simply offers itself again next time.
  }
}
