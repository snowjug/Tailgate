import type { ViewMode } from "./view";

// What the "Forget my data" button says, in both views: exactly what is deleted, what is not, and
// what happened. The words are the same in the two views except for the name of the notebook, which
// the Technical view still calls a bank (under the key `technical`).

interface Specific {
  items: string[];
  keeps: string;
  notebook: { deleted: string; none: string; failed: string };
}

const PLAIN: Specific = {
  items: [
    "your own notebook, the lessons that your runs saved",
    "the runs you started",
    "the cases you wrote for it to read",
  ],
  keeps:
    "It does not touch the shared notebook, the recorded runs or the published test results. For up to two days the site keeps a note that you started a run, and from which network address. This keeps its limits working, and the note no longer says what the run was. The web server's own log holds network addresses and page names, never your text, and is kept for 14 days.",
  notebook: {
    deleted: "Your notebook was deleted.",
    none: "You had no notebook of your own.",
    failed:
      "Your notebook could not be deleted just now. It is still there, so you can try again in a moment.",
  },
};

const TECHNICAL: Specific = {
  items: [
    "your own bank, the lessons that your runs stored",
    "the runs you started",
    "the cases you wrote for it to read",
  ],
  keeps:
    "It does not touch the curated bank, the recorded runs or the published benchmark evidence. For two days the server keeps a ledger row for each run you started: a hash of your cookie, your network address and the time, with its link to the run cut. The request log holds salted hashes only, and nginx's own access log keeps addresses for 14 days. The cookie itself is not cleared.",
  notebook: {
    deleted: "Your bank was deleted.",
    none: "You had no bank of your own.",
    failed:
      "Your bank could not be deleted just now. It is still registered, so you can try again in a moment.",
  },
};

export const FORGET = {
  open: "Forget my data",
  title: "Forget my data",
  intro: "This deletes what this site keeps for you:",
  cannotUndo: "This cannot be undone.",
  confirm: "Delete my data",
  cancel: "Keep it",
  close: "Close",
  working: "Deleting…",
  done: "Done.",
  nothing: "There was nothing to delete.",
  retry: "Try again",
  inProgress:
    "One of your runs is still going. Wait for it to finish, then try again.",
  notAVisitor:
    "This is for visitors of the public site. There is nothing of yours to delete here.",
  runs: (count: number): string =>
    count === 0
      ? "You had no saved runs."
      : `${count} saved ${count === 1 ? "run was" : "runs were"} deleted.`,
  analyses: (count: number): string =>
    count === 0
      ? "You had no cases waiting."
      : `${count} ${count === 1 ? "case" : "cases"} you wrote ${count === 1 ? "was" : "were"} deleted.`,
  technical: TECHNICAL,
  plain: PLAIN,
};

export const forgetWords = (view: ViewMode): Specific =>
  view === "plain" ? FORGET.plain : FORGET.technical;
