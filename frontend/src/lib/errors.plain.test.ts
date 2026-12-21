import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bannedPatterns } from "../../scripts/plain-language.mjs";
import { ApiError } from "../api";
import { PLAIN_CODES } from "../copy/errors";
import { longestSentence } from "../copy/readability";
import {
  ERROR_CODES,
  describeError,
  describeRunError,
  type FriendlyError,
} from "./errors";

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

const words = (error: FriendlyError) =>
  `${error.title} ${error.message} ${error.hint}`;

const hits = (text: string) =>
  BANNED.filter(({ re }) => re.test(text)).map(({ term }) => term);

describe("refusals and errors in the Plain view", () => {
  it("has plain words for every code the server refuses with, and for no other", () => {
    expect(Object.keys(PLAIN_CODES).sort()).toEqual([...ERROR_CODES()].sort());
  });

  it.each(ERROR_CODES())(
    "says what happened, what to do and never speaks in code: %s",
    (code) => {
      const friendly = describeError(
        new ApiError(429, "x", code, 750),
        "run",
        "plain",
      );
      expect(friendly.title.length).toBeGreaterThan(8);
      expect(friendly.message.length).toBeGreaterThan(8);
      expect(words(friendly)).not.toMatch(/\{|\}/);
      expect(hits(words(friendly))).toEqual([]);
      for (const part of [friendly.title, friendly.message, friendly.hint])
        expect(longestSentence(part).words).toBeLessThanOrEqual(25);
    },
  );

  it("changes the words of a refusal between the two views", () => {
    const refusal = new ApiError(429, "x", "real_hourly_limit", 750);
    expect(describeError(refusal, "run", "technical").title).toBe(
      "That is this hour's real-model limit",
    );
    expect(describeError(refusal, "run", "plain").title).toBe(
      "You have used this hour's runs with a real AI",
    );
  });

  it("fills the wait from the server's own number", () => {
    const hour = describeError(
      new ApiError(429, "x", "real_hourly_limit", 1200),
      "run",
      "plain",
    );
    expect(hour.message).toContain("about 20 minutes");
    const none = describeError(
      new ApiError(429, "x", "real_hourly_limit"),
      "run",
      "plain",
    );
    expect(none.message).toContain("a little while");
  });

  it("reassures that nothing was lost when the server cannot be reached", () => {
    const friendly = describeError(new ApiError(0, "x"), "run", "plain");
    expect(friendly.offline).toBe(true);
    expect(friendly.message).toMatch(/Nothing was lost/);
    expect(friendly.hint).toMatch(/recorded example/);
  });

  it("turns configuration refusals into a next step without names of keys or services", () => {
    const ai = describeError(
      new ApiError(
        503,
        "GROQ_API_KEY is absent; choose the labelled scripted provider.",
      ),
      "run",
      "plain",
    );
    expect(ai.title).toBe("No AI is set up here");
    expect(hits(words(ai))).toEqual([]);
    const memory = describeError(
      new ApiError(503, "HINDSIGHT_API_KEY is absent."),
      "run",
      "plain",
    );
    expect(memory.title).toBe("Memory is not set up here");
    expect(hits(words(memory))).toEqual([]);
  });

  it.each([
    "Server restarted before this run finished; resume it or submit a new run.",
    "run: The run reached its time limit; what it proved so far is saved.",
    "memory recall: StepError",
    "memory retain: StepError",
    "Gemini rejected the API key (check GEMINI_API_KEY).",
    "Groq free-tier quota is used up; about 1h2m0s until a request is possible.",
    "Gemini request limit reached (daily cap of 400 requests); about 3h0m0s until the next one.",
    "Gemini request limit reached (20 requests per minute); about 30s until the next one.",
    "Groq is still rate limited after several tries.",
    "The model gpt-oss-120b is not available to this key.",
    "something unexpected went wrong in a step",
  ])("says a problem of a run in plain words: %s", (message) => {
    const friendly = describeRunError(message, "gemini", "plain");
    expect(friendly.title.length).toBeGreaterThan(8);
    // The sentences the app writes are plain; the server's own words inside them are only repeated
    // for a step this copy does not know.
    const written = `${friendly.title} ${friendly.hint}`;
    expect(hits(written)).toEqual([]);
    expect(friendly.message).not.toMatch(/\{|\}/);
  });

  it("tells a restart apart by what was being done: a run is saved, a case or a delete is not lost or done", () => {
    const restart = new ApiError(503, "x", "unavailable");
    const hint = (context: Parameters<typeof describeError>[1]) =>
      describeError(restart, context, "plain").hint;
    expect(hint("run")).toBe(
      "A run that was going is saved. Reload the page to find it.",
    );
    expect(hint("case")).toBe(
      "Your text is still in the box. Try again in a few seconds.",
    );
    expect(hint("forget")).toBe(
      "Nothing was deleted. Try again in a few seconds.",
    );
    expect(hint("memory")).toBe(
      "Nothing was lost. Try again in a few seconds.",
    );
    for (const context of ["run", "case", "forget", "memory"] as const)
      expect(hits(words(describeError(restart, context, "plain")))).toEqual([]);
  });

  it("keeps the Technical wording of a run's problems", () => {
    expect(
      describeRunError("memory recall: StepError", undefined, "technical")
        .title,
    ).toBe("Hindsight recall failed");
  });
});
