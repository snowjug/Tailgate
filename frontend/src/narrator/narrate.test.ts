import { afterEach, describe, expect, it, vi } from "vitest";
import { START } from "../copy/home";
import { EVENT_WHY, wordsFor } from "../copy/words";
import { gradeOf, longestSentence } from "../copy/readability";
import { dwell } from "../lib/pacing";
import { WORLD_DOMAINS, worldRun } from "../testing/worldRuns";
import type { Domain, RunEvent } from "../types";
import { narrate, readingTime } from "./narrate";

const plain = wordsFor("plain");
const technical = wordsFor("technical");

const eventsOf = (domain: Domain): RunEvent[] => worldRun(domain).events;

afterEach(() => vi.restoreAllMocks());

const event = (
  kind: string,
  data: Record<string, unknown>,
  sequence = 99,
): RunEvent => ({
  sequence,
  kind,
  timestamp: "2026-12-21T10:00:00+00:00",
  data,
});

describe.each(WORLD_DOMAINS)("the story of a run in %s", (domain) => {
  const events = eventsOf(domain);
  const story = narrate(events, plain);

  it("tells every step, from the situation to the end, in order", () => {
    const kinds = story.lines.map((line) => line.kind);
    expect(kinds[0]).toBe("started");
    expect(kinds.at(-1)).toBe("completed");
    expect(kinds).toContain("attack");
    expect(kinds).toContain("test_result");
    expect(kinds).toContain("revision");
    expect(kinds).toContain("regression");
    const sequences = story.lines.map((line) => line.sequence);
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b));
    expect(new Set(story.lines.map((line) => line.id)).size).toBe(
      story.lines.length,
    );
  });

  it("gives every line a reason, a time to read it and the round it is in", () => {
    for (const line of story.lines) {
      expect(line.why.length, `${line.kind} has a reason`).toBeGreaterThan(20);
      expect(line.readMs).toBeGreaterThanOrEqual(2000);
      expect(line.readMs).toBeLessThanOrEqual(6500);
    }
    expect(story.rounds).toBe(3);
    expect(story.round).toBeGreaterThanOrEqual(1);
    const attack = story.lines.find((line) => line.kind === "attack");
    expect(attack?.round).toBe(1);
  });

  it("names what the Referee proved in words, never in test ids or code", () => {
    const text = story.lines
      .map((line) => `${line.text} ${line.why} ${line.now ?? ""}`)
      .join("\n");
    expect(text).not.toMatch(/[A-Z]{2}-[A-Z]+-[A-Z]/);
    expect(text).not.toMatch(/\b[a-z]+_[a-z]+\b/);
    expect(text).not.toMatch(
      /\bplan v\d|\bseed\b|Strategist|Nemesis|Verifier|Hindsight|Swarm/,
    );
    expect(text).toContain("the Referee");
  });

  it("is easy to read: short sentences and a low grade", () => {
    const texts = story.lines.flatMap((line) => [line.text, line.why]);
    const average =
      texts.reduce((total, text) => total + gradeOf(text), 0) / texts.length;
    expect(average).toBeLessThanOrEqual(8);
    for (const text of texts)
      expect(longestSentence(text).words).toBeLessThanOrEqual(25);
  });

  it("uses only numbers that are in the run's events, or that the test's own rule states", () => {
    const rule = JSON.stringify(wordsFor("plain").test("EC-LOAD-TIMEOUT")); // a sample of authored numbers
    void rule;
    const arrays = (value: unknown): number[] =>
      Array.isArray(value)
        ? [value.length, ...value.flatMap(arrays)]
        : value && typeof value === "object"
          ? Object.values(value).flatMap(arrays)
          : [];
    for (const line of story.lines) {
      const upTo = events.filter((entry) => entry.sequence <= line.sequence);
      const supplied = new Set<string>([
        ...(JSON.stringify(upTo).match(/\d[\d,.]*/g) ?? []).map((n) =>
          n.replace(/,/g, ""),
        ),
        ...arrays(upTo).map(String),
      ]);
      const said = (line.text.match(/\d[\d,.]*\d|\d/g) ?? []).map((n) =>
        n.replace(/,/g, ""),
      );
      for (const number of said) {
        // "1" and "1%" are the rule's own ("only 1 should"); every other number must come from the run.
        if (number === "1") continue;
        expect(supplied, `"${number}" in "${line.text}"`).toContain(number);
      }
    }
  });
});

describe("the narrator cannot invent what the events do not say", () => {
  it("changes a sentence when the number in the Referee's evidence changes", () => {
    const events = eventsOf("ecommerce");
    const original = narrate(events, plain).lines.find(
      (line) => line.kind === "test_result",
    );
    const changed = structuredClone(events);
    for (const entry of changed)
      if (entry.kind === "test_result")
        (entry.data.result as { violations: string[] }).violations = (
          entry.data.result as { violations: string[] }
        ).violations.map((violation) => violation.replace("90.0%", "37.5%"));
    const after = narrate(changed, plain).lines.find(
      (line) => line.kind === "test_result",
    );
    expect(original?.text).toContain("90.0%");
    expect(after?.text).toContain("37.5%");
    expect(after?.text).not.toContain("90.0%");
  });

  it("says the plan held only for a test that passed, and broke only for one that failed", () => {
    for (const domain of WORLD_DOMAINS) {
      const events = eventsOf(domain);
      const lines = narrate(events, plain).lines.filter(
        (line) => line.kind === "test_result",
      );
      const results = events.filter((entry) => entry.kind === "test_result");
      expect(lines).toHaveLength(results.length);
      lines.forEach((line, index) => {
        const passed = (results[index].data.result as { passed: boolean })
          .passed;
        expect(line.tone).toBe(passed ? "good" : "bad");
        expect(line.text.includes("The plan broke")).toBe(!passed);
        expect(line.text.includes("the plan survives it")).toBe(passed);
      });
    }
  });

  it("calls no model and does not touch the network", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    for (const domain of WORLD_DOMAINS) narrate(eventsOf(domain), plain);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("never quotes what an AI wrote: the Planner's reasons, the Attacker's guesses, the Crowd's feelings", () => {
    const events = eventsOf("ecommerce");
    const said = narrate(events, plain)
      .lines.map((line) => `${line.text} ${line.why}`)
      .join("\n");
    const written: string[] = [];
    for (const entry of events) {
      const data = entry.data as Record<string, unknown>;
      const plan = (data.plan ?? {}) as Record<string, unknown>;
      const attack = (data.attack ?? {}) as Record<string, unknown>;
      const impact = (data.impact ?? {}) as {
        stakeholders?: { consequence: string }[];
      };
      for (const text of [
        plan.rationale,
        plan.plan_summary,
        attack.rationale,
        attack.hypothesis,
        ...(impact.stakeholders ?? []).map((entryOf) => entryOf.consequence),
      ])
        if (typeof text === "string" && text.length > 25) written.push(text);
    }
    expect(written.length).toBeGreaterThan(3);
    for (const text of written) expect(said).not.toContain(text.slice(0, 40));
  });
});

describe("every kind of event has a line and a reason", () => {
  it("covers each kind the orchestrator emits", () => {
    const ecommerce = eventsOf("ecommerce");
    const sample = (kind: string) =>
      ecommerce.find((entry) => entry.kind === kind);
    const synthetic: Record<string, RunEvent> = {
      waiting: event("waiting", { seconds: 12, reason: "provider limits" }),
      paused: event("paused", {
        reason: "quota",
        wait_seconds: 600,
        rounds_done: 1,
        message: "x",
      }),
      resumed: event("resumed", { rounds_done: 1 }),
      error: event("error", {
        stage: "Strategist",
        message: "Strategist: StepError",
      }),
      memory_readonly: event("memory_readonly", { discovered: 2 }),
    };
    const start = sample("started");
    expect(start).toBeDefined();
    for (const kind of Object.keys(EVENT_WHY)) {
      const subject = sample(kind) ?? synthetic[kind];
      expect(subject, `no sample event for ${kind}`).toBeDefined();
      const out = narrate([start as RunEvent, subject], plain);
      expect(out.caption, `${kind} has no line`).not.toBeNull();
      expect(out.caption?.kind).toBe(kind);
      expect(out.caption?.why.length, `${kind} has no reason`).toBeGreaterThan(
        20,
      );
    }
  });

  it("keeps a wait or a call to Memory out of the story, and shows it as the caption", () => {
    const events = [
      ...eventsOf("ecommerce").slice(0, 3),
      event("waiting", { seconds: 12 }, 50),
    ];
    const out = narrate(events, plain);
    expect(out.caption?.kind).toBe("waiting");
    expect(out.caption?.passing).toBe(true);
    expect(out.lines.some((line) => line.kind === "waiting")).toBe(false);
    expect(out.caption?.text).toMatch(/Waiting/);
  });

  it("counts lessons saved in a row, and Crowd reactions in a row, as one line each", () => {
    const events = eventsOf("ecommerce");
    const retained = narrate(events, plain).lines.filter(
      (line) => line.kind === "retained",
    );
    expect(retained).toHaveLength(1);
    expect(retained[0].text).toMatch(/saves 3 lessons/);
    const banking = narrate(eventsOf("banking"), plain).lines.filter(
      (line) => line.kind === "swarm",
    );
    expect(banking.length).toBeLessThan(
      eventsOf("banking").filter((entry) => entry.kind === "swarm").length,
    );
    expect(banking[0].text).toMatch(/each broken situation/);
  });
});

describe("what a newcomer asked about, said in the line itself", () => {
  const firstFailure = (
    words: typeof plain,
    mutate?: (text: string) => string,
  ) => {
    const events = structuredClone(eventsOf("ecommerce"));
    if (mutate)
      for (const entry of events)
        if (entry.kind === "test_result") {
          const result = entry.data.result as { violations: string[] };
          result.violations = result.violations.map(mutate);
        }
    return narrate(events, words).lines.find(
      (line) => line.kind === "test_result" && line.tone === "bad",
    );
  };

  it("says what else went wrong, in plain words, instead of counting it", () => {
    const line = firstFailure(plain);
    expect(line?.text).toContain("Something else went wrong too:");
    expect(line?.text).toContain("Shoppers tried again 9,000 times");
    expect(line?.text).not.toMatch(/1 more thing/);
  });

  it("counts what it has no plain words for, and keeps the builders' sentence in Technical", () => {
    const unknown = firstFailure(plain, (text) =>
      text.replace("customer retries re-entered the system", "an odd thing"),
    );
    expect(unknown?.text).toContain("1 more thing went wrong too.");
    expect(firstFailure(technical)?.text).toContain(
      "Also: 9,000 customer retries re-entered the system",
    );
  });

  it("says who the Crowd is where it first acts, and calls the first plan the decision as written", () => {
    const story = narrate(eventsOf("ecommerce"), plain);
    const acting = story.lines.find(
      (line) => line.kind === "test_result" && line.tone === "bad",
    );
    expect(acting?.now).toContain("pretend customers, played by an AI");
    const first = story.lines.find((line) => line.kind === "strategy");
    expect(first?.text).toBe(
      "The first plan is the decision as it was written. It has no protections yet.",
    );
  });

  it("says who plays where the story begins, in Plain only", () => {
    const first = (words: typeof plain) =>
      narrate(eventsOf("ecommerce"), words).lines[0].text;
    expect(first(plain)).toContain(
      "A fixed script plays the Planner and the Attacker here, instead of AIs.",
    );
    expect(first(technical)).not.toMatch(/fixed script|instead of AIs/);
  });

  it("says that a case of your own is tried on the nearest practice world, in Plain only", () => {
    const first = (words: typeof plain, context?: { caseTests: number }) =>
      narrate(eventsOf("ecommerce"), words, context).lines[0].text;
    const world = plain.world("ecommerce");
    expect(first(plain, { caseTests: 1 })).toContain(
      `Your own situation is being tried on the nearest practice world, ${world.title}. ${world.situation}`,
    );
    expect(first(plain)).toContain(`Here is the situation: ${world.situation}`);
    expect(first(technical, { caseTests: 1 })).not.toMatch(
      /Your own situation/,
    );
  });

  it("says what the check found in words that fit one situation, two or many, and that nothing stopped breaking", () => {
    const [load, expiry, duplicate] = [
      "EC-LOAD-TIMEOUT",
      "EC-RESERVATION-EXPIRY",
      "EC-DUPLICATE-CALLBACK",
    ];
    const check = (outcomes: [string, boolean][]) =>
      narrate(
        [
          event(
            "regression",
            {
              round: 1,
              results: outcomes.map(([test_id, passed]) => ({
                test_id,
                passed,
                evidence: {},
                trace: [],
                violations: [],
              })),
            },
            1,
          ),
        ],
        plain,
      ).lines[0].text;
    expect(check([[load, true]])).toBe(
      "Same situation again, with the new plan. This time it does not break the plan.",
    );
    expect(check([[load, false]])).toBe(
      "Same situation again, with the new plan. It still breaks the plan.",
    );
    expect(
      check([
        [load, false],
        [expiry, false],
      ]),
    ).toBe(
      "Same situations again, with the new plan. Both still break the plan.",
    );
    expect(
      check([
        [load, false],
        [expiry, false],
        [duplicate, false],
      ]),
    ).toBe(
      "Same situations again, with the new plan. All 3 still break the plan.",
    );
    expect(
      check([
        [load, true],
        [expiry, false],
        [duplicate, false],
      ]),
    ).toBe(
      "Same situations again, with the new plan. 1 of 3 no longer breaks the plan. Still breaking: A payment arrives after the item was given away and The same payment is counted more than once.",
    );
  });

  it("says that every situation was tried in words that fit one, two or many", () => {
    const converged = (tests: number) =>
      narrate([event("converged", { round: 2, tests }, 1)], plain).lines[0]
        .text;
    expect(converged(1)).toBe(
      "The only situation on the list has now been tried, and it does not break the plan. The run can stop early, after round 2.",
    );
    expect(converged(2)).toBe(
      "Both situations on the list have now been tried, and neither breaks the plan. The run can stop early, after round 2.",
    );
    expect(converged(5)).toBe(
      "All 5 situations on the list have now been tried, and none of them breaks the plan. The run can stop early, after round 2.",
    );
  });

  it("says that Memory held no lessons when the recording was made, not now", () => {
    const empty = (recorded: boolean) =>
      narrate(eventsOf("ecommerce"), plain, { recorded }).lines.find(
        (line) => line.kind === "recalled",
      )?.text;
    expect(empty(true)).toBe(
      "Memory looked in its notebook when this was recorded, but it held no lessons for this yet. The run started from scratch.",
    );
    expect(empty(false)).toBe(
      "Memory looks in its notebook, but it holds no lessons for this yet. The run starts from scratch.",
    );
  });
});

describe("what is going on now", () => {
  it("says what the next step is while a run is in the middle, and nothing at the end", () => {
    const events = eventsOf("ecommerce");
    const upToAttack = events.slice(
      0,
      events.findIndex((entry) => entry.kind === "attack") + 1,
    );
    const mid = narrate(upToAttack, plain);
    expect(mid.caption?.kind).toBe("attack");
    expect(mid.caption?.now).toMatch(/Referee is trying/);
    expect(narrate(events, plain).caption?.now).toBeNull();
  });

  it("knows the round and the limit", () => {
    const events = eventsOf("ecommerce");
    const second = events.findIndex(
      (entry) => entry.kind === "attack" && entry.data.round === 2,
    );
    const out = narrate(events.slice(0, second + 1), plain);
    expect(out.round).toBe(2);
    expect(out.rounds).toBe(3);
  });

  it("reads a long line for longer, within bounds", () => {
    expect(readingTime("Short.")).toBe(2500);
    expect(
      readingTime(Array.from({ length: 60 }, () => "word").join(" ")),
    ).toBe(6500);
    expect(
      readingTime(Array.from({ length: 14 }, () => "word").join(" ")),
    ).toBe(3920);
  });

  it("tells each of the five examples in under two minutes at reading pace, as the button says", () => {
    expect(START.exampleNote).toMatch(/Under two minutes/);
    for (const domain of WORLD_DOMAINS) {
      const events = eventsOf(domain);
      const reading = new Map(
        narrate(events, plain, { recorded: true }).lines.map((line) => [
          line.sequence,
          line.readMs,
        ]),
      );
      const total = events
        .slice(0, -1)
        .reduce(
          (sum, event, index) =>
            sum +
            Math.max(
              dwell(event, events[index + 1]),
              reading.get(event.sequence) ?? 0,
            ),
          0,
        );
      expect(total, `the ${domain} example`).toBeLessThan(120_000);
      expect(total, `the ${domain} example`).toBeGreaterThan(60_000);
    }
  });
});

describe("the Technical view keeps the builders' names", () => {
  it("says Verifier and the test id, and the Referee's own sentence", () => {
    const out = narrate(eventsOf("ecommerce"), technical);
    const text = out.lines.map((line) => line.text).join("\n");
    expect(text).toContain("Verifier executed EC-LOAD-TIMEOUT");
    expect(text).toContain("90.0% of 10,000 payments timed out (limit 1%)");
    expect(text).toContain("Nemesis picks EC-LOAD-TIMEOUT");
    expect(text).not.toContain("the Referee");
  });
});
