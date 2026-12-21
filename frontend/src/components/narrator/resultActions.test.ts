import { describe, expect, it, vi } from "vitest";
import { resultActions, type ResultHandlers } from "./resultActions";

const none: ResultHandlers = {
  onStory: null,
  onChanges: null,
  onRounds: null,
  onOwnCase: null,
  onOther: null,
  onCompare: null,
};

const ids = (handlers: ResultHandlers, memoryWasOn = true) =>
  resultActions(handlers, memoryWasOn, () => undefined).map(
    (action) => action.id,
  );

describe("the buttons under a finished run's result", () => {
  it("offers only what the screen can do, and always the download", () => {
    expect(ids(none)).toEqual(["download"]);
    expect(ids({ ...none, onOther: () => undefined })).toEqual([
      "other",
      "download",
    ]);
  });

  it("offers the case report to a run of the visitor's own case, and to no other", () => {
    const open = vi.fn();
    const report = resultActions(
      { ...none, onRounds: () => undefined, onReport: open },
      true,
      () => undefined,
    );
    expect(report.map((action) => action.id)).toEqual([
      "rounds",
      "report",
      "download",
    ]);
    report.find((action) => action.id === "report")?.onClick();
    expect(open).toHaveBeenCalledTimes(1);
    expect(ids({ ...none, onRounds: () => undefined })).not.toContain("report");
    expect(ids({ ...none, onReport: null })).not.toContain("report");
  });

  it("lets one button lead: the one the screen named, else the first", () => {
    const all = resultActions(
      {
        onStory: () => undefined,
        onChanges: () => undefined,
        onRounds: () => undefined,
        onOwnCase: () => undefined,
        onOther: () => undefined,
        onCompare: () => undefined,
      },
      true,
      () => undefined,
    );
    expect(all.filter((action) => action.primary)).toHaveLength(1);
    expect(all.find((action) => action.primary)?.id).toBe("rounds");
    const first = resultActions(
      { ...none, onStory: () => undefined, onOther: () => undefined },
      true,
      () => undefined,
    );
    expect(first[0]).toMatchObject({ id: "story", primary: true });
    expect(first.filter((action) => action.primary)).toHaveLength(1);
  });

  it("words the comparison by what the run had: Memory on asks to run it off, and the other way", () => {
    const compare = { ...none, onCompare: () => undefined };
    const label = (on: boolean) =>
      resultActions(compare, on, () => undefined).find(
        (action) => action.id === "compare",
      )?.label;
    expect(label(true)).toBe("Run it again with Memory off, to compare");
    expect(label(false)).toBe("Run it again with Memory on, to compare");
  });
});
