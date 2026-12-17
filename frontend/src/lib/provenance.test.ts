import { describe, expect, it } from "vitest";
import { provenanceOf, provenancesOf } from "./provenance";

describe("provenance", () => {
  it("never calls a recording live, whoever played it", () => {
    expect(provenanceOf("recorded", "scripted")).toBe("recorded");
    expect(provenanceOf("recorded", "groq")).toBe("recorded");
    expect(provenanceOf("live", "scripted")).toBe("scripted");
    expect(provenanceOf("live", "groq")).toBe("real");
  });

  it("gives a recording of a real model both of its labels, and nothing else two", () => {
    expect(provenancesOf("recorded", "groq")).toEqual(["recorded", "real"]);
    expect(provenancesOf("recorded", "scripted")).toEqual(["recorded"]);
    expect(provenancesOf("live", "groq")).toEqual(["real"]);
    expect(provenancesOf("live", "scripted")).toEqual(["scripted"]);
  });
});
