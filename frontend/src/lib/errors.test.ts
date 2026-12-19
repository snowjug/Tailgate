import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ApiError, detailOf } from "../api";
import {
  describeError,
  describeRunError,
  readableWait,
  waitWords,
} from "./errors";

// The server's own list of the codes it refuses with (tailgate/public.py REFUSAL_CODES).
function serverCodes(): string[] {
  const source = readFileSync(
    resolve(__dirname, "../../../tailgate/public.py"),
    "utf8",
  );
  const block = /REFUSAL_CODES = \{([^}]*)\}/.exec(source)?.[1] ?? "";
  return [...block.matchAll(/"([a-z_]+)":/g)].map((match) => match[1]);
}

describe("a refusal's code becomes this interface's own sentence", () => {
  // These three are worded by the status and detail rules further down (they name a key or a wait
  // the server writes itself); every other code has its own copy.
  const worded = new Set([
    "provider_unconfigured",
    "memory_unconfigured",
    "provider_paused",
  ]);

  it("covers every code the server can refuse with", () => {
    const codes = serverCodes();
    expect(codes.length).toBeGreaterThanOrEqual(13);
    for (const code of codes) {
      if (worded.has(code)) continue;
      const friendly = describeError(
        new ApiError(429, "SERVER SENTENCE", code, 600),
        "run",
      );
      expect(friendly.title, code).not.toMatch(
        /backend reported an error|Request failed/,
      );
      expect(friendly.message, code).not.toContain("SERVER SENTENCE");
      expect(friendly.title.length, code).toBeGreaterThan(8);
    }
  });

  it("says when the memory searches and the access-code tries open up again", () => {
    const searches = describeError(
      new ApiError(429, "SERVER SENTENCE", "memory_query_limit", 1_800),
      "memory",
    );
    expect(searches.title).toBe("That is a lot of different memory searches");
    expect(searches.message).toContain(
      "The next one opens in about 30 minutes",
    );
    expect(searches.hint).toContain("Memory Vault");
    const codes = describeError(
      new ApiError(429, "SERVER SENTENCE", "too_many_attempts", 3_600),
      "run",
    );
    expect(codes.message).toContain("can try again in about 60 minutes");
    expect(codes.message).not.toContain("SERVER SENTENCE");
  });

  it("says when the next reading of a case opens, and what to do when a reading is gone", () => {
    const limit = describeError(
      new ApiError(429, "SERVER SENTENCE", "case_hourly_limit", 1_800),
      "run",
    );
    expect(limit.title).toBe("That is this hour's limit for reading cases");
    expect(limit.message).toContain("The next one opens in about 30 minutes");
    expect(limit.hint).toContain("three worlds need no reading");
    const daily = describeError(
      new ApiError(429, "SERVER SENTENCE", "case_daily_limit", 10_800),
      "run",
    );
    expect(daily.title).toBe(
      "That is today's limit for reading cases with a real model",
    );
    expect(daily.message).toContain("The next one opens in about 3 hours");
    expect(daily.hint).toContain("scripted analyst reads a case with no model");
    expect(daily.message).not.toContain("SERVER SENTENCE");
    const gone = describeError(
      new ApiError(410, "SERVER SENTENCE", "case_gone"),
      "run",
    );
    expect(gone.title).toBe("That reading of your case is no longer available");
    expect(gone.message).toContain("lasts an hour");
    expect(gone.hint).toContain("Read the case again");
    expect(gone.message).not.toContain("SERVER SENTENCE");
  });

  it("says when the next real-model run opens, in words", () => {
    const hourly = describeError(
      new ApiError(429, "x", "real_hourly_limit", 720),
      "run",
    );
    expect(hourly.title).toBe("That is this hour's real-model limit");
    expect(hourly.message).toContain("in about 12 minutes");
    expect(hourly.hint).toMatch(/scripted agents and the recorded real run/);
    const budget = describeError(
      new ApiError(503, "x", "real_budget_used", 18_000),
      "run",
    );
    expect(budget.message).toContain("in about 5 hours");
    expect(budget.hint).toBe(
      "The recording of a real run is available meanwhile.",
    );
    expect(
      describeError(new ApiError(429, "x", "real_daily_limit", 45), "run")
        .message,
    ).toContain("in about 45 seconds");
    expect(
      describeError(new ApiError(429, "x", "real_daily_limit"), "run").message,
    ).toContain("in a little while");
  });

  it("keeps the old words for a server that sends no code", () => {
    expect(
      describeError(
        new ApiError(429, "The Groq free tier needs a moment"),
        "run",
      ).title,
    ).toBe("The free tier needs a moment");
    expect(
      describeError(new ApiError(429, "x", "constructor"), "run").title,
    ).toBe("The free tier needs a moment");
  });

  it("words a wait the way a person says it", () => {
    expect(
      [null, 0, 5, 600, 3700, 7200].map((seconds) => waitWords(seconds)),
    ).toEqual([
      "a little while",
      "a little while",
      "about 5 seconds",
      "about 10 minutes",
      "about 62 minutes",
      "about 2 hours",
    ]);
  });

  it("names a restart and a time limit in the run's own errors", () => {
    expect(
      describeRunError(
        "Server restarted before this run finished; resume it or submit a new run.",
      ).title,
    ).toBe("The server restarted during this run");
    expect(
      describeRunError(
        "run: The run reached its time limit; what it proved so far is saved.",
      ).title,
    ).toBe("The run reached its time limit");
  });
});

describe("describeError", () => {
  it("explains an unreachable backend and points to the offline demo", () => {
    const friendly = describeError(new ApiError(0, "x"), "run");
    expect(friendly.offline).toBe(true);
    expect(friendly.title).toBe("Can’t reach the backend");
    expect(friendly.hint).toMatch(/recorded demo/);
  });

  it("turns configuration refusals into actions instead of raw detail", () => {
    const groq = describeError(
      new ApiError(
        503,
        "GROQ_API_KEY is absent; choose the labelled scripted provider.",
      ),
      "run",
    );
    expect(groq.title).toBe("The real model is unavailable");
    expect(groq.message).toBe(
      "This server has no Groq key, so the real model cannot run.",
    );
    expect(groq.hint).toMatch(/scripted agents/);
    expect(groq.hint).toMatch(/set GROQ_API_KEY and restart/);
    const gemini = describeError(
      new ApiError(
        503,
        "GEMINI_API_KEY is absent; choose the labelled scripted provider.",
      ),
      "run",
    );
    expect(gemini.title).toBe("The real model is unavailable");
    expect(gemini.message).toBe(
      "This server has no Gemini key, so the real model cannot run.",
    );
    expect(gemini.hint).toMatch(/set GEMINI_API_KEY and restart/);
    const memory = describeError(
      new ApiError(
        503,
        "HINDSIGHT_API_KEY is absent; Memory ON is unavailable.",
      ),
      "run",
    );
    expect(memory.title).toBe("Memory is unavailable");
  });

  it("shows the backend's own wait when the free tier refuses a resume", () => {
    const friendly = describeError(
      new ApiError(
        429,
        "The Groq free tier needs about 3 h 12 min before the next request. Nothing was lost: resume then.",
      ),
      "run",
    );
    expect(friendly.title).toBe("The free tier needs a moment");
    expect(friendly.message).toContain("3 h 12 min");
    expect(friendly.hint).toBe("");
    expect(friendly.offline).toBe(false);
  });

  it("does not call Gemini's request limit a free tier", () => {
    const friendly = describeError(
      new ApiError(
        429,
        "The Gemini request limit needs about 23h59m0s before the next request. Nothing was lost: resume then.",
      ),
      "run",
    );
    expect(friendly.title).toBe("The request limit needs a moment");
    expect(friendly.message).toContain("Gemini request limit");
    expect(friendly.title + friendly.message).not.toMatch(/free tier/);
    expect(describeError(new ApiError(429, ""), "run").message).toBe(
      "The Groq free tier is used up for now.",
    );
  });

  it("distinguishes an unreachable memory service from a missing benchmark", () => {
    expect(
      describeError(new ApiError(503, "Hindsight recall unavailable"), "memory")
        .title,
    ).toBe("Hindsight did not answer");
    expect(
      describeError(new ApiError(404, "Benchmark not found"), "benchmark"),
    ).toMatchObject({
      title: "Benchmark not found",
    });
  });

  it("never leaks a stack trace for unknown failures", () => {
    const friendly = describeError(new TypeError("boom\n    at x.js:1"), "run");
    expect(friendly.message).not.toMatch(/boom|x\.js/);
    expect(friendly.title).toBe("The backend reported an error");
  });
});

describe("describeRunError", () => {
  it("names the failing stage and the consequence", () => {
    expect(describeRunError("memory recall: StepError").title).toBe(
      "Hindsight recall failed",
    );
    expect(describeRunError("memory retain: StepError").title).toBe(
      "A lesson could not be stored",
    );
    expect(describeRunError("Nemesis: invalid JSON").title).toBe(
      "A step reported a problem",
    );
  });
});

describe("detailOf", () => {
  it("flattens FastAPI validation errors", () => {
    expect(
      detailOf(
        {
          detail: [
            {
              loc: ["body", "decision"],
              msg: "String should have at least 8 characters",
            },
          ],
        },
        422,
      ),
    ).toBe("decision: String should have at least 8 characters");
    expect(detailOf(null, 500)).toBe("Request failed (500)");
    expect(detailOf({ detail: "Run not found" }, 404)).toBe("Run not found");
  });
});

describe("quota and rate-limit run errors", () => {
  const exhausted =
    "Nemesis: openai/gpt-oss-120b: Nemesis Groq free-tier quota is used up; about 3h12m0s until the next request is possible";

  it("explains an exhausted free tier in plain words with the wait", () => {
    const friendly = describeRunError(exhausted);
    expect(friendly.title).toBe("The Groq free-tier quota is used up");
    expect(friendly.message).toBe(
      "The next model request is possible in about 3 h 12 min.",
    );
    expect(friendly.hint).toMatch(/scripted agents/);
    expect(friendly.message).not.toMatch(/openai|Nemesis/);
  });

  it("still explains it without a wait estimate", () => {
    expect(
      describeRunError("Strategist: Groq free-tier quota is used up").message,
    ).toBe("No model request is possible right now.");
  });

  it("recognises repeated rate limiting and an unusable model", () => {
    expect(
      describeRunError("Nemesis: still rate limited after repeated waits")
        .title,
    ).toBe("The model kept rate limiting the run");
    expect(
      describeRunError(
        "Nemesis: openai/gpt-oss-20b is not available to this key",
      ).title,
    ).toBe("The model is not available to this API key");
  });

  it("names the provider that was rate limiting, as the run's source says", () => {
    const message = "Nemesis: still rate limited after repeated waits";
    expect(describeRunError(message, "groq").message).toMatch(/^Groq refused/);
    expect(describeRunError(message, "gemini").message).toMatch(
      /^Gemini refused/,
    );
    expect(describeRunError(message).message).toMatch(/^The provider refused/);
  });

  it("explains each way Gemini's limit can stop a run, with the wait", () => {
    const stopped = (cause: string, wait = "; about 5h12m0s until") =>
      describeRunError(
        `Nemesis: gemini-3.5-flash-lite: Nemesis Gemini request limit reached (${cause})${wait} the next request is possible`,
        "gemini",
      );
    const daily = stopped("daily cap of 400 requests");
    expect(daily.title).toBe("The Gemini request limit is reached");
    expect(daily.message).toBe(
      "The app's daily cap of 400 requests is used up. The next model request is possible in about 5 h 12 min.",
    );
    expect(daily.hint).toMatch(/resume it once the limit allows/);
    expect(daily.message).not.toMatch(/Nemesis|gemini-3/);
    expect(stopped("20 requests per minute", "; about 12s until").message).toBe(
      "The limit of 20 requests per minute is reached. The next model request is possible in about 12 s.",
    );
    expect(stopped("asked to pause by the provider").message).toMatch(
      /^Google asked this app to pause\./,
    );
    expect(
      describeRunError(
        "Strategist: Gemini request limit reached (daily cap of 5 requests)",
      ).message,
    ).toMatch(/No model request is possible right now\.$/);
    expect(daily.title + daily.message + daily.hint).not.toMatch(/free tier/);
  });

  it("says a refused key is the key, and which variable to check", () => {
    const friendly = describeRunError(
      "run: Gemini rejected the API key (HTTP 400); check GEMINI_API_KEY and restart the backend",
      "gemini",
    );
    expect(friendly.title).toBe("Gemini rejected the API key");
    expect(friendly.message).toBe(
      "The provider refused the key, so no model request could run.",
    );
    expect(friendly.hint).toBe(
      "Check GEMINI_API_KEY in .env and restart the backend. Nothing was invented; the scripted agents need no key.",
    );
  });

  it("keeps long unknown messages short", () => {
    expect(describeRunError("x".repeat(500)).message).toHaveLength(280);
  });

  it("reads the backend's wait format", () => {
    expect(readableWait("3h12m0s")).toBe("3 h 12 min");
    expect(readableWait("45s")).toBe("45 s");
    expect(readableWait("5m0s")).toBe("5 min");
    expect(readableWait("1h0m5s")).toBe("1 h");
    expect(readableWait("soon")).toBe("soon");
  });
});
