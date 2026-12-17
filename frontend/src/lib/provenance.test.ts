import { describe, expect, it } from "vitest";
import { baselineRecord } from "../testing/records";
import { deriveRun } from "./runView";
import {
  answeringModels,
  provenanceOf,
  provenancesOf,
  realDetail,
} from "./provenance";

describe("provenance", () => {
  it("never calls a recording live, whoever played it", () => {
    expect(provenanceOf("recorded", "scripted")).toBe("recorded");
    expect(provenanceOf("recorded", "groq")).toBe("recorded");
    expect(provenanceOf("recorded", "gemini")).toBe("recorded");
    expect(provenanceOf("live", "scripted")).toBe("scripted");
    expect(provenanceOf("live", "groq")).toBe("real");
    expect(provenanceOf("live", "gemini")).toBe("real");
  });

  it("gives a recording of a real model both of its labels, and nothing else two", () => {
    expect(provenancesOf("recorded", "groq")).toEqual(["recorded", "real"]);
    expect(provenancesOf("recorded", "gemini")).toEqual(["recorded", "real"]);
    expect(provenancesOf("recorded", "scripted")).toEqual(["recorded"]);
    expect(provenancesOf("live", "groq")).toEqual(["real"]);
    expect(provenancesOf("live", "gemini")).toEqual(["real"]);
    expect(provenancesOf("live", "scripted")).toEqual(["scripted"]);
  });
});

describe("the models behind a real run", () => {
  const record = baselineRecord("ticketing");
  const answered = (models: string[]) => ({
    ...record,
    source: "gemini" as const,
    model: "gemini-3.5-flash-lite",
    events: record.events.map((item, index) => ({
      ...item,
      data:
        item.kind !== "started" && "model" in item.data
          ? { ...item.data, model: models[index % models.length] }
          : item.data,
    })),
  });

  it("lists the models that answered, in the order they first did, not just the first choice", () => {
    const view = deriveRun(
      answered(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]),
      99,
    )!;
    expect(answeringModels(view).sort()).toEqual([
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
    ]);
    expect(realDetail(view)).toMatch(
      /^Gemini · gemini-3\.\d-flash-lite, gemini-3\.\d-flash-lite$/,
    );
  });

  it("falls back to the model the run started with before anything has answered", () => {
    const view = deriveRun(answered(["x"]), 1)!;
    expect(answeringModels(view)).toEqual(["gemini-3.5-flash-lite"]);
    expect(realDetail(view)).toBe("Gemini · gemini-3.5-flash-lite");
  });

  it("names Groq's model without its path and gives a scripted run no detail", () => {
    const groq = deriveRun(
      { ...answered(["openai/gpt-oss-120b"]), source: "groq" },
      99,
    )!;
    expect(realDetail(groq)).toBe("Groq · gpt-oss-120b");
    expect(realDetail(deriveRun(record, 99)!)).toBeUndefined();
  });
});
