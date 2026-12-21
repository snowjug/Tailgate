// What the interface says when something goes wrong, in the Plain view: what happened, whether
// anything was lost, and the one thing to do next. A placeholder ({wait}, {n}) is filled from the
// server's own answer. The Technical view keeps the wording of lib/errors.ts.

export interface PlainError {
  title: string;
  message: string;
  hint: string;
}

const MEANWHILE =
  "A fixed script and the recorded example are open meanwhile. Nothing was lost.";

// Every `code` the server refuses with.
export const PLAIN_CODES: Record<string, PlainError> = {
  real_hourly_limit: {
    title: "You have used this hour's runs with a real AI",
    message:
      "This site gives each visitor a few real-AI runs an hour, and you have used them. The next one opens in {wait}.",
    hint: MEANWHILE,
  },
  real_daily_limit: {
    title: "You have used today's runs with a real AI",
    message:
      "This site gives each visitor a few real-AI runs a day, and you have used them. The next one opens in {wait}.",
    hint: MEANWHILE,
  },
  scripted_hourly_limit: {
    title: "That is a lot of runs for one hour",
    message: "The next run with a fixed script opens in {wait}.",
    hint: "The recorded example needs no run, so you can watch it now.",
  },
  real_budget_used: {
    title: "The shared AI allowance is used up for now",
    message:
      "Everyone shares one allowance of AI requests, and it is spent. It frees up again in {wait}.",
    hint: "The recorded run of a real AI is open meanwhile.",
  },
  busy: {
    title: "Many runs are going right now",
    message: "The line is full, so this run could not start. Nothing was lost.",
    hint: "Try again in a minute, or use the fixed script.",
  },
  benchmark_disabled: {
    title: "Running the tests is for the site's owner",
    message: "A test run uses a great deal of the shared allowance.",
    hint: "The published results are on the page called Does it work?",
  },
  provider_disabled: {
    title: "That AI is not offered here",
    message: "This site offers one AI service and the fixed script.",
    hint: "Pick A real AI or A fixed script.",
  },
  body_too_large: {
    title: "That text is too long to send",
    message: "A run request cannot be this big. Nothing was sent.",
    hint: "Shorten the decision, what success looks like, or the rules.",
  },
  rate_limited: {
    title: "Too many requests at once",
    message: "Wait {wait} and try again. Nothing was lost.",
    hint: "",
  },
  unavailable: {
    title: "The server is restarting",
    message: "It will be back in a few seconds.",
    hint: "A run that was going is saved. Reload the page to find it.",
  },
  too_many_attempts: {
    title: "Too many access codes were tried",
    message:
      "This network tried several codes that did not match. It can try again in {wait}.",
    hint: "Everything that needs no code still works.",
  },
  memory_query_limit: {
    title: "That is a lot of different notebook searches",
    message:
      "This site lets a visitor try a few different searches an hour, and they are used. The next one opens in {wait}.",
    hint: "The Memory page shows the whole notebook without a search.",
  },
  not_your_run: {
    title: "That run belongs to another visitor",
    message: "Only the visitor who started a run can carry it on.",
    hint: "Start a run of your own from the Start page.",
  },
  case_hourly_limit: {
    title: "You have used this hour's readings of your own case",
    message:
      "This site reads a few cases an hour for each visitor. The next one opens in {wait}.",
    hint: "A case that was already read can still be run, and the five situations need no reading.",
  },
  case_daily_limit: {
    title: "You have used today's readings by a real AI",
    message:
      "This site lets a real AI read a few cases a day for each visitor. The next one opens in {wait}.",
    hint: "The fixed reader needs no AI. A case that was already read can still be run.",
  },
  case_gone: {
    title: "That reading of your case is no longer there",
    message:
      "A reading lasts an hour and belongs to the visit that asked for it.",
    hint: "Read the case again. Your text is still in the box.",
  },
  forget_rate_limited: {
    title: "That is a lot of requests to delete data",
    message: "Wait {wait} and try again. Nothing was deleted this time.",
    hint: "",
  },
  run_in_progress: {
    title: "A run of yours is still going",
    message: "Wait for it to finish, then delete your data.",
    hint: "Nothing was deleted.",
  },
  not_a_visitor: {
    title: "There is nothing of yours to delete here",
    message: "Deleting your data is for visitors of the public site.",
    hint: "",
  },
};

// What to do after a restart, by what the visitor was doing: a run that was going is saved, and
// the text of a case, or a request to delete, was never lost or done.
export const RESTART_HINT: Record<string, string> = {
  case: "Your text is still in the box. Try again in a few seconds.",
  forget: "Nothing was deleted. Try again in a few seconds.",
  other: "Nothing was lost. Try again in a few seconds.",
};

// What a failed request says when the server gave no code we know.
export const PLAIN_STATUS = {
  unreachable: {
    title: "The server is not answering",
    message:
      "Tailgate could not reach its server, so nothing can run right now. Nothing was lost.",
    hint: "Watch the recorded example, which works without the server, or try again in a moment.",
  },
  slowDown: {
    title: "The AI service needs a moment",
    message: "The AI service is busy and asked this app to slow down.",
    hint: "Wait a little and try again, or use the fixed script.",
  },
  noAiKey: {
    title: "No AI is set up here",
    message:
      "This server has no key for a real AI, so only the fixed script can play.",
    hint: "Pick A fixed script.",
  },
  noMemoryKey: {
    title: "Memory is not set up here",
    message:
      "This server has no Memory service, so a run cannot learn from earlier runs.",
    hint: "Turn Memory off, then start again.",
  },
  memoryDown: {
    title: "Memory did not answer",
    message:
      "The notebook service could not be reached, or no notebook exists yet. Nothing was made up.",
    hint: "Run once with Memory on to start a notebook, or try again in a moment.",
  },
  evidenceMissing: {
    title: "The test results are not available",
    message: "This server is older than this page, so it cannot show them.",
    hint: "Ask the site's owner to update the server.",
  },
  notFound: {
    title: "That record was not found",
    message: "The server has no record with that ID.",
    hint: "Start a new run from the Start page.",
  },
  rejected: {
    title: "That input cannot be tried",
    message: "The server did not accept it.",
    hint: "Change the field it points to and try again.",
  },
  other: {
    title: "The server reported a problem",
    message: "Something went wrong while talking to the server.",
    hint: "Try again in a moment. Nothing was lost.",
  },
};

// The errors a run reports about one of its own steps.
export const PLAIN_RUN = {
  restarted: {
    title: "The server restarted during this run",
    message:
      "Everything it proved before the restart is saved and still counts.",
    hint: "Carry on from there. Nothing that was already proved runs again.",
  },
  timeLimit: {
    title: "The run reached its time limit",
    message:
      "Runs on this site have a time limit. What it proved before then is saved below.",
    hint: "Start a new run, or use the fixed script, which takes seconds.",
  },
  recallFailed: {
    title: "Memory could not look anything up",
    message:
      "The run went on without earlier lessons, so Memory had no effect on it.",
    hint: "The checks that ran are still valid.",
  },
  saveFailed: {
    title: "A lesson could not be saved",
    message: "The notebook did not accept a lesson that was proven.",
    hint: "The proof above is not affected. Try again with Memory on.",
  },
  setupFailed: {
    title: "The run could not start",
    hint: "Try again. If it keeps happening, tell the site's owner.",
  },
  keyRefused: {
    title: "The AI service refused this app's key",
    message: "The key was refused, so no request to the AI could run.",
    hint: "Use the fixed script, which needs no key. The site's owner can fix the key.",
  },
  allowanceUsed: {
    title: "The AI allowance is used up",
    messageWait: "The next request is possible in {wait}.",
    messageNone: "No request to the AI is possible right now.",
    hint: "Nothing was made up. Use the fixed script, or try again later.",
  },
  limitReached: {
    title: "The AI request limit is reached",
    hint: "Nothing was made up. The run is saved: carry it on when the limit allows, or use the fixed script.",
    daily: "The app's daily limit of {n} requests is used up.",
    perMinute: "The limit of {n} requests per minute is reached.",
    paused: "The AI service asked this app to pause.",
    next: "The next request is possible in {wait}.",
    none: "No request to the AI is possible right now.",
  },
  slowedDown: {
    title: "The AI kept slowing the run down",
    message:
      "The AI service refused the requests again and again, so this step could not finish.",
    hint: "Wait a little and try again, or use the fixed script.",
  },
  notAvailable: {
    title: "That AI is not available to this app",
    hint: "The site's owner needs to check the settings.",
  },
  step: {
    title: "A step reported a problem",
    hint: "The checks that did run are still valid.",
  },
};

// The panels above a run that stopped or lost its connection.
export const RUN_PROBLEMS = {
  failed: "The run failed before it finished",
  interrupted: "The run was interrupted",
  evidence:
    "Everything proved before the stop is still shown and still counts. Nothing from an unfinished run is saved as a lesson.",
  resume: "Carry on",
  example: "Watch an example",
  lostTitle: "The connection to the server was lost",
  lostText: "The run is saved on the server. Reconnect to keep following it.",
  reconnect: "Reconnect",
};
