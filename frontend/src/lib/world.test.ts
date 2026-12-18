import { describe, expect, it } from "vitest";
import { providersHealth } from "../testing/health";
import { worldOf } from "./world";

const LIVE_URL = "https://live.example/";

describe("which world the page is in", () => {
  it("is REPLAY on the Pages build, and says nothing runs there and where the live site is", () => {
    const world = worldOf("static", null, LIVE_URL);
    expect(world.kind).toBe("replay");
    expect(world.word).toBe("REPLAY");
    expect(world.sentence).toContain("nothing runs here");
    expect(world.sentence).toContain("The live site runs a real model");
    // A replay with nowhere to send you does not promise a live site.
    expect(worldOf("static", null, "").sentence).not.toContain("live site");
  });

  it("is LIVE against a backend, naming the model and the memory it has", () => {
    const health = {
      ...providersHealth({ gemini: 12 }),
      memory_mode: "per-visitor" as const,
    };
    const world = worldOf("ready", health, "");
    expect(world.kind).toBe("live");
    expect(world.word).toBe("LIVE");
    expect(world.sentence).toContain(
      "Real model: Gemini · gemini-3.5-flash-lite.",
    );
    expect(world.sentence).toContain(
      "the curated bank (read-only) and your own",
    );
  });

  it("is still LIVE without a model key, and says the agents are scripted", () => {
    const world = worldOf("ready", providersHealth({}), "");
    expect(world.word).toBe("LIVE");
    expect(world.sentence).toContain("the agents are scripted");
  });

  it("says why it is neither when the backend is offline or still being asked", () => {
    expect(worldOf("offline", null, "").word).toBe("OFFLINE");
    expect(worldOf("offline", null, "").sentence).toContain(
      "Recordings still play",
    );
    expect(worldOf("checking", null, "").word).toBe("CONNECTING");
    // A backend that is said to be ready but has not answered yet is not called live.
    expect(worldOf("ready", null, "").kind).toBe("checking");
  });
});
