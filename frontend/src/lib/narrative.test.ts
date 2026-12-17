import { describe, expect, it } from "vitest";
import { recordedRun } from "../testing/legacy";
import {
  baselineRecord,
  withConvergence,
  withPause,
  withResume,
  withWait,
} from "../testing/records";
import { formatTimeOfDay } from "./format";
import { BASELINE_NOTE, nowStatus, storyProgress } from "./narrative";
import { deriveRun } from "./runView";
import type { RunEvent } from "../types";

const ticketing = recordedRun("ticketing");
const ecommerce = recordedRun("ecommerce");
const at = (record: typeof ticketing, count: number) =>
  nowStatus(deriveRun(record, count));

describe("nowStatus", () => {
  it("treats memory calls as telemetry: they never change what is happening now", () => {
    const memoryCall = (sequence: number): RunEvent => ({
      sequence,
      kind: "memory_op",
      timestamp: "2026-12-17T00:00:00+00:00",
      data: { op: "recall", source: "hindsight", ok: true, latency_ms: 42 },
    });
    const events = [
      ticketing.events[0],
      memoryCall(1),
      memoryCall(2),
      ...ticketing.events.slice(1),
    ].map((event, sequence) => ({ ...event, sequence }));
    const withCalls = { ...ticketing, events };
    expect(nowStatus(deriveRun(withCalls, 3))).toEqual(at(ticketing, 1));
    expect(nowStatus(deriveRun(withCalls, 4))).toEqual(at(ticketing, 2));
    expect(deriveRun(withCalls, events.length)?.rounds).toEqual(
      deriveRun(ticketing, ticketing.events.length)?.rounds,
    );
  });

  it("names the actor and step for every phase of the ticketing story", () => {
    expect(at(ticketing, 1)).toMatchObject({
      actor: "historian",
      headline: "Historian is recalling verified lessons from Hindsight",
    });
    expect(at(ticketing, 2)).toMatchObject({
      actor: "strategist",
      headline: "Strategist is drafting the opening plan",
      outcome: {
        text: "Recalled 3 verified lessons from E-commerce",
      },
    });
    expect(at(ticketing, 3)).toMatchObject({
      actor: "nemesis",
      headline: "Nemesis is choosing an attack against plan v1",
      round: 1,
      rounds: 3,
      step: "attack",
    });
    expect(at(ticketing, 4)).toMatchObject({
      actor: "verifier",
      headline: "Verifier is executing TK-PAY-AFTER-EXPIRY (seed 42)",
      step: "proof",
    });
    const second = at(ticketing, 5);
    expect(second.headline).toBe(
      "Verifier is executing TK-DUP-ALLOCATION (seed 42)",
    );
    expect(second.outcome?.tone).toBe("bad");
    expect(second.outcome?.text).toMatch(
      /^TK-PAY-AFTER-EXPIRY failed: 2 customers hold the same seat/,
    );
    expect(at(ticketing, 6).headline).toBe(
      "Strategist is revising the plan after a verified failure",
    );
    expect(at(ticketing, 9).headline).toBe(
      "Verifier is re-running 2 earlier tests against plan v2",
    );
    expect(at(ticketing, 10)).toMatchObject({
      headline: "Nemesis is choosing an attack against plan v2",
      round: 2,
      rounds: 3,
      outcome: { tone: "good", text: "Plan v2 re-run: 2 of 2 pass" },
    });
  });

  it("shows a clean round as a re-run, not as a revision", () => {
    expect(at(ticketing, 19).headline).toBe(
      "Verifier is re-running 5 earlier tests against plan v3",
    );
  });

  it("counts lessons being stored from the failures the Verifier proved", () => {
    expect(at(ticketing, 20).headline).toBe(
      "Historian is storing a verified lesson in Hindsight (1 of 4)",
    );
    expect(at(ticketing, 23).headline).toBe(
      "Historian is storing a verified lesson in Hindsight (4 of 4)",
    );
    expect(at(ticketing, 24).headline).toBe(
      "Verifier is assembling the final report",
    );
  });

  it("ends with an evidence-based summary, never a bare success", () => {
    const done = at(ticketing, ticketing.events.length);
    expect(done.actor).toBe("done");
    expect(done.headline).toBe(
      "Run complete · plan v3 passes 5 of 5 executed checks",
    );
    expect(done.working).toBe(false);
  });

  it("says memory is off instead of pretending to recall", () => {
    const withoutMemory = {
      ...ecommerce,
      request: { ...ecommerce.request, memory: false },
      events: ecommerce.events.filter((event) => event.kind !== "recalled"),
    };
    expect(at(withoutMemory, 1)).toMatchObject({
      actor: "strategist",
      headline: "Strategist is drafting the opening plan",
    });
  });

  it("handles idle, queued, failed and interrupted runs", () => {
    expect(nowStatus(null).headline).toBe("No simulation running");
    const queued = { ...ticketing, status: "queued" as const, events: [] };
    expect(nowStatus(deriveRun(queued, 0)).headline).toBe(
      "Waiting for the backend to start the run",
    );
    const interrupted = {
      ...ticketing,
      status: "interrupted" as const,
      events: ticketing.events.slice(0, 4),
    };
    expect(nowStatus(deriveRun(interrupted, 4)).actor).toBe("problem");
    expect(nowStatus(deriveRun(interrupted, 4)).detail).toContain("Resume");
  });

  it("says a recorded demo is loading, not that a decision is being sent to a backend", () => {
    expect(nowStatus(null, { starting: true }).headline).toBe(
      "Sending the decision to the backend",
    );
    const loading = nowStatus(null, { starting: true, recorded: true });
    expect(loading.headline).toBe("Loading the recorded demo");
    expect(loading.detail).toContain("Nothing is sent to a backend");
  });
});

describe("nowStatus when the free tier pauses or slows a live run", () => {
  it("calls a quota pause a pause, not a problem, and says when it can go on", () => {
    const view = deriveRun(withPause(baselineRecord("ticketing"), 1, 3600), 99);
    const status = nowStatus(view);
    expect(status.headline).toBe("Paused for the Groq free tier");
    expect(status.actor).toBe("system");
    expect(status.detail).toContain("saved");
    expect(status.detail).toContain(
      `from about ${formatTimeOfDay("2026-12-16T18:00:00.000Z")}`,
    );
  });

  it("does not guess a time when the free tier gave no wait", () => {
    const view = deriveRun(withPause(baselineRecord("ticketing"), 1, null), 99);
    const { detail } = nowStatus(view);
    expect(detail).toContain("Resume once the free tier has refilled");
    expect(detail).not.toMatch(/\d{2}:\d{2}/);
  });

  it("says how long the run is sleeping for the free tier, and that it is still working", () => {
    const record = withWait(baselineRecord("ticketing"), 2, 40);
    const wait = record.events.findIndex((item) => item.kind === "waiting");
    const during = nowStatus(deriveRun(record, wait + 1));
    expect(during.headline).toBe("Waiting 40 s for the Groq free tier");
    expect(during.working).toBe(true);
    expect(nowStatus(deriveRun(record, wait + 2)).headline).not.toMatch(
      /Waiting/,
    );
  });

  it("names Gemini's request limit, and never its free tier, for a Gemini run", () => {
    const gemini = {
      ...baselineRecord("ticketing"),
      source: "gemini" as const,
    };
    const paused = nowStatus(deriveRun(withPause(gemini, 1, 3600), 99));
    expect(paused.headline).toBe("Paused at the Gemini request limit");
    expect(paused.actor).toBe("system");
    expect(paused.detail).toContain("saved");
    const unknown = nowStatus(deriveRun(withPause(gemini, 1, null), 99));
    expect(unknown.detail).toContain("Resume once the request limit allows it");

    const record = withWait(gemini, 2, 40);
    const wait = record.events.findIndex((item) => item.kind === "waiting");
    const during = nowStatus(deriveRun(record, wait + 1));
    expect(during.headline).toBe("Waiting 40 s for the Gemini request limit");
    expect(during.working).toBe(true);
    expect(during.headline + during.detail + paused.detail).not.toMatch(
      /free tier/,
    );
  });
});

describe("nowStatus with the baseline plan", () => {
  const baseline = baselineRecord("ticketing");
  const quiet = {
    ...baseline,
    request: { ...baseline.request, memory: false },
  };
  quiet.events = baseline.events.filter((item) => item.kind !== "recalled");

  it("says the first plan needs no model, instead of waiting for a Strategist", () => {
    expect(at(baseline, 2)).toMatchObject({
      actor: "system",
      headline: BASELINE_NOTE,
      step: "decision",
    });
    expect(BASELINE_NOTE).toBe(
      "Baseline plan: the decision as submitted, no model call",
    );
    expect(at(quiet, 1)).toMatchObject({
      actor: "system",
      headline: BASELINE_NOTE,
      detail: "Memory is OFF for this run.",
    });
  });

  it("still chooses the attack right after the plan, and labels the plan as baseline", () => {
    const after = at(baseline, 3);
    expect(after.headline).toBe(
      "Nemesis is choosing an attack against plan v1",
    );
    expect(after.outcome).toEqual({ tone: "neutral", text: BASELINE_NOTE });
    expect(after.step).toBe("attack");
  });

  it("keeps the Strategist for records that asked for it, or predate the baseline", () => {
    const asked = {
      ...ticketing,
      request: { ...ticketing.request, initial_plan: "strategist" as const },
    };
    expect(at(asked, 2).headline).toBe(
      "Strategist is drafting the opening plan",
    );
    expect(at(ticketing, 2).headline).toBe(
      "Strategist is drafting the opening plan",
    );
  });

  it("reports a failed Strategist step as a baseline fallback, not a model plan", () => {
    const degraded = {
      ...ticketing,
      events: ticketing.events.map((item) =>
        item.kind === "strategy"
          ? { ...item, data: { ...item.data, model: "degraded" } }
          : item,
      ),
    };
    expect(at(degraded, 3).outcome?.text).toMatch(/Strategist step failed/);
  });
});

describe("nowStatus when a run converges or resumes", () => {
  const converged = withConvergence(baselineRecord("ticketing"));
  const last = converged.events.length;
  const at$ = (record: typeof converged, kind: string) =>
    nowStatus(
      deriveRun(
        record,
        record.events.findIndex((item) => item.kind === kind) + 1,
      ),
    );

  it("announces convergence and keeps the story going to the lesson and the report", () => {
    const status = at$(converged, "converged");
    expect(status).toMatchObject({
      round: 3,
      converged: true,
      place: null,
      outcome: {
        tone: "good",
        text: "Converged in round 3: all 5 catalog tests ran and pass",
      },
    });
    expect(status.headline).toBe(
      "Historian is storing a verified lesson in Hindsight (1 of 4)",
    );
    const later = nowStatus(
      deriveRun(
        converged,
        converged.events.findIndex((item) => item.kind === "retained") + 1,
      ),
    );
    expect(later.place).toBe("Converged in round 3");
  });

  it("counts rounds while a run is still going", () => {
    expect(at(ticketing, 3).place).toBe("Round 1 of 3");
    expect(at(ticketing, 10).place).toBe("Round 2 of 3");
  });

  it("finishes cleanly with the convergence stated in the summary", () => {
    const done = nowStatus(deriveRun(converged, last));
    expect(done.headline).toBe(
      "Run complete · plan v3 passes 5 of 5 executed checks",
    );
    expect(done.detail).toBe(
      "Converged in round 3: all 5 catalog tests ran and pass.",
    );
  });

  it("ends a clean run without a converged event as before", () => {
    const plain = nowStatus(deriveRun(baselineRecord("ticketing"), 99));
    expect(plain.detail).toBe(
      "Every failure the Verifier found was fixed and re-verified.",
    );
  });

  it("does not announce a third round once convergence follows the second", () => {
    const early = baselineRecord("ecommerce");
    const events = [...early.events];
    const regression = events.findIndex(
      (item) => item.kind === "regression" && item.data.round === 2,
    );
    events.splice(regression + 1, 0, {
      sequence: 0,
      kind: "converged",
      timestamp: "",
      data: { round: 2, tests: 2 },
    });
    const record = {
      ...early,
      events: events.map((e, i) => ({ ...e, sequence: i })),
    };
    expect(nowStatus(deriveRun(record, regression + 1)).headline).toBe(
      "Nemesis is choosing an attack against plan v3",
    );
    const after = nowStatus(deriveRun(record, regression + 2));
    expect(after).toMatchObject({ converged: true, round: 2 });
    expect(after.headline).toBe(
      "Historian is storing a verified lesson in Hindsight (1 of 2)",
    );
  });

  it("shows a resume as a small marker and carries on with the next round", () => {
    const resumed = withResume(baselineRecord("ticketing"), 1);
    const status = at$(resumed, "resumed");
    expect(status.headline).toBe(
      "Nemesis is choosing an attack against plan v2",
    );
    expect(status.round).toBe(2);
    expect(status.outcome).toEqual({
      tone: "neutral",
      text: "Resumed after round 1: continuing where the run stopped",
    });
  });

  it("shows a friendly reason for a failed run, never the raw step error", () => {
    const failed = {
      ...ticketing,
      status: "failed" as const,
      errors: [
        "Nemesis: openai/gpt-oss-120b: Nemesis Groq free-tier quota is used up; about 3h12m0s until the next request is possible",
      ],
      events: [
        ticketing.events[0],
        {
          sequence: 1,
          kind: "completed",
          timestamp: "",
          data: { status: "failed" },
        },
      ],
    };
    const status = nowStatus(deriveRun(failed, 2));
    expect(status.headline).toBe("The run failed");
    expect(status.detail).toBe(
      "The next model request is possible in about 3 h 12 min.",
    );
  });
});

describe("storyProgress", () => {
  const states = (steps: ReturnType<typeof storyProgress>) =>
    steps.map((step) => `${step.id}:${step.state}`);

  it("starts with nothing done and marks the active step", () => {
    const steps = storyProgress([], "attack");
    expect(states(steps)).toEqual([
      "decision:pending",
      "attack:pending",
      "proof:pending",
      "fix:pending",
      "lesson:pending",
      "reuse:pending",
    ]);
    expect(steps.find((step) => step.current)?.id).toBe("attack");
  });

  it("only credits a fix once the Verifier re-ran the failure and it passed", () => {
    const failing = deriveRun(ecommerce, 6);
    expect(states(storyProgress([failing], null)).slice(2, 4)).toEqual([
      "proof:done",
      "fix:pending",
    ]);
    const fixed = deriveRun(ecommerce, 8);
    const steps = storyProgress([fixed], null);
    expect(states(steps).slice(2, 4)).toEqual(["proof:done", "fix:done"]);
    expect(steps[3].caption).toBe("1 fix verified");
  });

  it("only credits a lesson once a verified one is stored, and reuse once it crosses domains", () => {
    const first = deriveRun(ecommerce, ecommerce.events.length);
    expect(states(storyProgress([first], null))).toEqual([
      "decision:done",
      "attack:done",
      "proof:done",
      "fix:done",
      "lesson:done",
      "reuse:pending",
    ]);
    const second = deriveRun(ticketing, ticketing.events.length);
    const story = storyProgress([first, second], null);
    expect(states(story).every((entry) => entry.endsWith(":done"))).toBe(true);
    expect(story[5].caption).toBe("3 lessons from E-commerce");
    expect(story[4].caption).toBe("7 lessons stored");
  });

  it("does not claim steps a Memory OFF run cannot reach", () => {
    const off = {
      ...ecommerce,
      request: { ...ecommerce.request, memory: false },
      events: ecommerce.events.filter(
        (event) => !["recalled", "retained"].includes(event.kind),
      ),
    };
    const steps = storyProgress([deriveRun(off, off.events.length)], null);
    expect(states(steps).slice(4)).toEqual(["lesson:off", "reuse:off"]);
    expect(steps[4].caption).toBe("Needs Memory ON");
  });

  it("says so when a finished run had nothing to fix or to store", () => {
    const clean = baselineRecord("ticketing");
    const passing = {
      ...clean,
      events: clean.events
        .map((item) =>
          item.kind === "test_result"
            ? {
                ...item,
                data: {
                  ...item.data,
                  result: {
                    ...(item.data.result as object),
                    passed: true,
                    violations: [],
                  },
                },
              }
            : item,
        )
        .filter((item) => item.kind !== "retained"),
    };
    const steps = storyProgress(
      [deriveRun(passing, passing.events.length)],
      null,
    );
    expect(steps[3]).toMatchObject({
      state: "off",
      caption: "Nothing needed fixing",
    });
    expect(steps[4]).toMatchObject({
      state: "off",
      caption: "Nothing to store",
    });
  });
});
