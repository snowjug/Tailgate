// The Pages build has no backend: it replays the committed recorded runs and reads the evidence
// that `python -m tailgate.evidence --export-static` wrote next to the page.
export const STATIC = import.meta.env.VITE_STATIC === "1";

// A file shipped with the page, correct under any base path (the Pages site lives in /Tailgate/).
export const publicUrl = (path: string): string =>
  `${import.meta.env.BASE_URL}${path}`;
