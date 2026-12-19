import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCaseReport, caseReportMarkdown } from "../../lib/caseReport";
import { deriveRun } from "../../lib/runView";
import type { RunSession } from "../../session/useRunSession";
import { caseContext } from "../../testing/cases";
import { recordedRun } from "../../testing/legacy";
import { CaseReportSheet } from "./CaseReportSheet";

const record = recordedRun("ticketing");
const view = deriveRun(record, record.events.length)!;
const context = caseContext();
const caseRun = { ...view, case: context };
const markdown = caseReportMarkdown(buildCaseReport(caseRun, context));
const session = (shown: typeof view | null) =>
  ({ view: shown }) as unknown as RunSession;
// The test DOM has no Blob.text().
const readText = (made: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(made);
  });

afterEach(() => vi.restoreAllMocks());

describe("the Case report sheet", () => {
  it("shows the report of a run of the visitor's own case", () => {
    render(
      <CaseReportSheet run={session(caseRun)} open onClose={() => undefined} />,
    );
    expect(screen.getByTestId("case-report")).toHaveTextContent(
      context.restatement,
    );
    expect(
      screen.getByRole("button", { name: "Download Markdown" }),
    ).toBeEnabled();
  });

  it("has no report for a run of one of the three worlds", () => {
    render(
      <CaseReportSheet run={session(view)} open onClose={() => undefined} />,
    );
    expect(screen.queryByTestId("case-report")).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy Markdown" })).toBeNull();
  });

  it("names the numbers a run was started with, beside the result they changed", () => {
    const stated = caseContext({
      assumptions: [
        {
          knob: "concurrency",
          label: "Concurrent actors",
          value: 12,
          phrase: "12 at once",
          source: "visitor",
        },
      ],
    });
    const mark = <T extends { test_id: string } | null>(result: T): T =>
      result && result.test_id === "TK-DUP-ALLOCATION"
        ? { ...result, assumptions: { concurrency: 12 } }
        : result;
    const marked = structuredClone(view);
    for (const round of marked.rounds)
      for (const row of round.tests) {
        row.result = mark(row.result);
        row.rerun = mark(row.rerun);
      }
    marked.finalRegression = marked.finalRegression.map(mark);
    render(
      <CaseReportSheet
        run={session({ ...marked, case: stated })}
        open
        onClose={() => undefined}
      />,
    );
    const body = screen.getByTestId("case-report");
    expect(screen.getByTestId("case-assumptions")).toHaveTextContent(
      "Assumptions: 12 at once (set by you). Every other value is the simulator’s own default.",
    );
    expect(body).toHaveTextContent("Run at 12 at once.");
    expect(body.textContent?.match(/Run at/g)).toHaveLength(1);
  });

  it("copies the same Markdown the report is built from, and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(
      <CaseReportSheet run={session(caseRun)} open onClose={() => undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy Markdown" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(markdown));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("says when the browser refused to copy", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    render(
      <CaseReportSheet run={session(caseRun)} open onClose={() => undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy Markdown" }));
    expect(await screen.findByText("Copy failed")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("downloads a Markdown file named for the run, with the same text", async () => {
    let blob: Blob | null = null;
    URL.createObjectURL = vi.fn((made: Blob | MediaSource) => {
      blob = made as Blob;
      return "blob:report";
    });
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    render(
      <CaseReportSheet run={session(caseRun)} open onClose={() => undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Download Markdown" }));
    expect(names).toEqual([`tailgate-case-report-${view.id.slice(0, 8)}.md`]);
    expect((blob as Blob | null)?.type).toBe("text/markdown;charset=utf-8");
    expect(await readText(blob as unknown as Blob)).toBe(markdown);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:report");
  });
});
