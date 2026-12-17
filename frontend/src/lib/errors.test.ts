import { describe, expect, it } from "vitest";
import { ApiError, detailOf } from "../api";
import { describeError, describeRunError, readableWait } from "./errors";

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
    expect(groq.hint).toMatch(/scripted agents/);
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
