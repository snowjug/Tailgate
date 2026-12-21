import { describe, expect, it } from "vitest";
import { recordedStory } from "../replay";
import { CHAPTER_HOLD_MS, dwell, KILL_HOLD_MS, revealDelay } from "./pacing";
import {
  emptySession,
  isFinished,
  mergeEvents,
  newChapter,
  sessionReducer,
  type Session,
} from "./session";

const [ecommerce, ticketing] = recordedStory();

function started(): Session {
  return sessionReducer(emptySession, {
    type: "begin",
    origin: "recorded",
    story: true,
    chapters: [
      newChapter("ecommerce", "E-commerce", { record: ecommerce }),
      newChapter("ticketing", "Ticket booking", { record: ticketing }),
    ],
  });
}

describe("pacing", () => {
  const events = ecommerce.events;

  it("holds each step for roughly 600-900 ms and never longer than a beat, except a proved failure", () => {
    for (const event of events.slice(0, -1)) {
      const failure =
        event.kind === "test_result" &&
        (event.data.result as { passed: boolean }).passed === false;
      const held = dwell(event, undefined);
      // The kill cam moves in on a proved failure, so that one beat is held longer on purpose.
      expect(held).toBeLessThanOrEqual(failure ? KILL_HOLD_MS : 900);
      if (failure) expect(held).toBe(KILL_HOLD_MS);
      expect(held).toBeGreaterThanOrEqual(0);
    }
    expect(CHAPTER_HOLD_MS).toBeGreaterThan(900);
  });

  it("waits out the remaining hold for a burst but never delays a late event", () => {
    const first = events.findIndex((event) => event.kind === "test_result");
    const revealed = first + 1;
    const hold = dwell(events[first], events[first + 1]);
    expect(revealDelay(events, revealed, 1000, 1000)).toBe(hold);
    expect(revealDelay(events, revealed, 1000, 1000 + hold - 200)).toBe(200);
    expect(revealDelay(events, revealed, 1000, 60_000)).toBe(0);
  });

  it("shows the first event immediately and has nothing to wait for at the end", () => {
    expect(revealDelay(events, 0, 0, 5)).toBe(0);
    expect(revealDelay(events, events.length, 0, 5)).toBe(0);
  });

  it("holds an event for as long as its line needs to be read, when that is longer than its beat", () => {
    const shown = events[0];
    const beat = dwell(shown, events[1]);
    const long = new Map([[shown.sequence, beat + 4000]]);
    const short = new Map([[shown.sequence, beat - 100]]);
    expect(revealDelay(events, 1, 1000, 1000, long)).toBe(beat + 4000);
    expect(revealDelay(events, 1, 1000, 3000, long)).toBe(beat + 2000);
    expect(revealDelay(events, 1, 1000, 1000, short)).toBe(beat);
    expect(revealDelay(events, 1, 1000, 1000)).toBe(beat);
  });
});

describe("sessionReducer", () => {
  it("reveals one paced step at a time and never past what has arrived", () => {
    let state = started();
    state = sessionReducer(state, { type: "reveal", index: 0, upTo: 3 });
    expect(state.chapters[0].revealed).toBe(3);
    state = sessionReducer(state, { type: "reveal", index: 0, upTo: 2 });
    expect(state.chapters[0].revealed).toBe(3);
    state = sessionReducer(state, { type: "reveal", index: 0, upTo: 9999 });
    expect(state.chapters[0].revealed).toBe(ecommerce.events.length);
    expect(isFinished(state.chapters[0])).toBe(true);
    expect(isFinished(state.chapters[1])).toBe(false);
  });

  it("skip jumps a recorded story straight to the end of the last chapter", () => {
    const state = sessionReducer(
      sessionReducer(started(), { type: "pause", paused: true }),
      { type: "skip" },
    );
    expect(state.fast).toBe(true);
    expect(state.paused).toBe(false);
    expect(state.active).toBe(1);
    expect(state.chapters.every(isFinished)).toBe(true);
  });

  it("skip on a live run only fast-forwards the chapter being watched", () => {
    let state = sessionReducer(emptySession, {
      type: "begin",
      origin: "live",
      story: true,
      chapters: [
        newChapter("a", "A", { record: { ...ecommerce, status: "running" } }),
        newChapter("b", "B"),
      ],
    });
    state = sessionReducer(state, { type: "skip" });
    expect(state.fast).toBe(true);
    expect(state.active).toBe(0);
    expect(state.chapters[0].revealed).toBe(ecommerce.events.length);
    expect(state.chapters[1].revealed).toBe(0);
  });

  it("merges streamed events by sequence without duplicates", () => {
    const head = ecommerce.events.slice(0, 3);
    const merged = mergeEvents(head, [
      head[2],
      ...ecommerce.events.slice(3, 5),
    ]);
    expect(merged.map((event) => event.sequence)).toEqual([0, 1, 2, 3, 4]);

    let state = sessionReducer(emptySession, {
      type: "begin",
      origin: "live",
      story: false,
      chapters: [newChapter("run", "Run")],
    });
    state = sessionReducer(state, {
      type: "attach",
      index: 0,
      record: { ...ecommerce, status: "queued", events: [] },
    });
    expect(state.chapters[0].liveId).toBe(ecommerce.id);
    state = sessionReducer(state, {
      type: "events",
      index: 0,
      events: [ecommerce.events[1], ecommerce.events[0]],
    });
    expect(state.chapters[0].record?.events.map((e) => e.sequence)).toEqual([
      0, 1,
    ]);
  });

  it("only selects chapters that exist and have started", () => {
    let state = sessionReducer(emptySession, {
      type: "begin",
      origin: "live",
      story: true,
      chapters: [
        newChapter("a", "A", { record: ecommerce }),
        newChapter("b", "B"),
      ],
    });
    state = sessionReducer(state, { type: "select", index: 1 });
    expect(state.active).toBe(0);
    state = sessionReducer(state, { type: "starting", index: 1 });
    state = sessionReducer(state, { type: "select", index: 1 });
    expect(state.active).toBe(1);
    state = sessionReducer(state, { type: "pause", paused: true });
    expect(state.paused).toBe(true);
  });

  it("auto-play follows the story forward but browsing back never drags the viewer on", () => {
    let state = started();
    expect(state.frontier).toBe(0);
    state = sessionReducer(state, { type: "advance", index: 1 });
    expect([state.active, state.frontier]).toEqual([1, 1]);
    state = sessionReducer(state, { type: "select", index: 0 });
    expect([state.active, state.frontier]).toEqual([0, 1]);
    state = sessionReducer(state, { type: "skip" });
    expect([state.active, state.frontier]).toEqual([1, 1]);
  });

  it("seeks exactly, backwards too, pausing the reveal and leaving fast mode", () => {
    let state = started();
    const total = state.chapters[0].record?.events.length ?? 0;
    state = sessionReducer(state, { type: "skip" });
    expect(state.fast).toBe(true);
    expect(state.chapters[0].revealed).toBe(total);
    state = sessionReducer(state, { type: "seek", index: 0, upTo: 7 });
    expect(state.chapters[0].revealed).toBe(7);
    expect([state.paused, state.fast]).toEqual([true, false]);
    state = sessionReducer(state, { type: "seek", index: 0, upTo: -3 });
    expect(state.chapters[0].revealed).toBe(0);
    state = sessionReducer(state, { type: "seek", index: 0, upTo: 10_000 });
    expect(state.chapters[0].revealed).toBe(total);
    expect(
      sessionReducer(state, { type: "seek", index: 9, upTo: 1 }).chapters,
    ).toEqual(state.chapters);
  });

  it("keeps the chosen speed across new runs", () => {
    let state = sessionReducer(emptySession, { type: "speed", speed: 2 });
    expect(state.speed).toBe(2);
    state = sessionReducer(state, {
      type: "begin",
      origin: "recorded",
      story: false,
      chapters: [newChapter("a", "A", { record: ecommerce })],
    });
    expect(state.speed).toBe(2);
  });
});
