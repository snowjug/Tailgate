import { describe, expect, it } from "vitest";
import { ApiError, detailOf } from "../api";
import { describeError, describeRunError } from "./errors";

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
