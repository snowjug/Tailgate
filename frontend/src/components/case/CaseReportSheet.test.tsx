import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../../scripts/plain-language.mjs";
import { longestSentence } from "../../copy/readability";
import { setView } from "../../copy/view";
import { buildCaseReport, caseReportMarkdown } from "../../lib/caseReport";
import { deriveRun } from "../../lib/runView";
import type { RunSession } from "../../session/useRunSession";
import { blocksOf, visibleStrings } from "../../testing/caseScan";
import { caseRunOf } from "../../testing/caseRuns";
import { caseContext } from "../../testing/cases";
import { recordedRun } from "../../testing/legacy";
import { WORLD_DOMAINS } from "../../testing/worldRuns";
import { CaseBanner } from "./CaseBanner";
import { CaseReportSheet } from "./CaseReportSheet";

const record = recordedRun("ticketing");
const view = deriveRun(record, record.events.length)!;
const context = caseContext();
const caseRun = { ...view, case: context };
// Built when the interface speaks Plain; the sheet is in the Technical view in these tests.
const markdown = caseReportMarkdown(
  buildCaseReport(caseRun, context),
  "technical",
);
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

  it("has no report for a run of one of the five worlds", () => {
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

// -- Plain ------------------------------------------------------------------------------------------------

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);
const bannedIn = (texts: string[]) =>
  texts.flatMap((text) =>
    BANNED.filter(({ re }) => re.test(text)).map(
      ({ term }) => `${term}: ${text}`,
    ),
  );

describe("the Case report sheet in Plain words", () => {
  beforeEach(() => setView("plain", { remember: false }));

  const open = (shown: typeof view | null = caseRun) =>
    render(
      <CaseReportSheet run={session(shown)} open onClose={() => undefined} />,
    );
  const body = () => screen.getByTestId("case-report");
  // The Plain report has the Technical one inside its Technical details: look only at the Plain part.
  const sectionOf = (title: string) => {
    const found = within(body())
      .getAllByRole("heading", { level: 3, name: new RegExp(`^${title}`) })
      .filter((heading) => !heading.closest("[data-technical]"));
    expect(found, title).toHaveLength(1);
    return found[0].closest("section") as HTMLElement;
  };
  // The recorded run was played by a fixed script, so what it supposed is the script's.
  const real = { ...caseRun, source: "gemini" as const, model: "gemini-test" };

  it("names its buttons and its five parts in everyday words", () => {
    open();
    expect(
      screen.getByRole("button", { name: "Download the report" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Copy the report" }),
    ).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Markdown/ })).toBeNull();
    for (const title of [
      "How to read this report",
      "Your case",
      "What was checked",
      "What held and what broke",
      "What it means for your case",
      "What a fixed script said",
      "What we could not check",
      "The numbers we used",
      "What to do next",
    ])
      expect(sectionOf(title), title).toBeInTheDocument();
    expect(visibleStrings(body())).not.toContain("PROVED");
    expect(body()).toHaveAttribute("data-words", "plain");
  });

  it("labels the three kinds of statement with an icon and words, and says what each means", () => {
    open();
    const key = sectionOf("How to read this report");
    for (const [label, meaning] of [
      [
        "We tested this",
        "The Referee ran it on a practice world, and the numbers come from that run.",
      ],
      [
        "We compared it with a similar situation",
        "This shows how that kind of problem behaves there, not how your system behaves.",
      ],
      [
        "A script's guess, not tested",
        "It has no numbers, and Memory never saves it.",
      ],
    ]) {
      const tag = within(key).getByText(label);
      expect(tag.querySelector("svg")).not.toBeNull();
      expect(key).toHaveTextContent(meaning);
    }
    expect(
      within(sectionOf("What held and what broke")).getByText("We tested this"),
    ).toBeInTheDocument();
    expect(
      within(sectionOf("What it means for your case")).getByText(
        "We compared it with a similar situation",
      ),
    ).toBeInTheDocument();
    expect(
      within(sectionOf("What a fixed script said")).getByText(
        "A script's guess, not tested",
      ),
    ).toBeInTheDocument();
  });

  it("calls the guesses of a real AI an AI's guess", () => {
    open(real);
    expect(
      within(sectionOf("What an AI guessed")).getByText(
        "An AI's guess, not tested",
      ),
    ).toBeInTheDocument();
    expect(body()).toHaveTextContent(
      "A real AI played the Planner and the Attacker.",
    );
    expect(screen.queryByText("A script's guess, not tested")).toBeNull();
    expect(visibleStrings(body()).join("\n")).not.toMatch(/gemini/i);
  });

  it("never lets an AI's guess wear the tested label, or a tested result sit among the guesses", () => {
    const sentinel = "Sentinel guess about the two seats";
    const guessed = structuredClone(real);
    guessed.rounds[0].hypothesis = sentinel;
    open(guessed);
    const line = screen
      .getAllByText(new RegExp(sentinel))
      .find((element) => !element.closest("[data-technical]"))!;
    // It is marked as written by someone else, and not inside what was tested.
    expect(line.closest("[data-ai-notes]")).not.toBeNull();
    expect(line.closest(".case-proved")).toBeNull();
    expect(line.closest("li")).toHaveTextContent("An AI's guess, not tested.");
    expect(
      within(sectionOf("What held and what broke")).queryByText(
        new RegExp(sentinel),
      ),
    ).toBeNull();
    // And nothing the Referee measured is among the guesses, or inside any words an AI wrote.
    const tested = sectionOf("What held and what broke");
    expect(tested.closest("[data-ai-notes]")).toBeNull();
    expect(tested.querySelector("[data-ai-notes]")).toBeNull();
    for (const mark of body().querySelectorAll('[data-level="proved"]'))
      expect(mark.closest("[data-ai-notes]")).toBeNull();
    for (const mark of body().querySelectorAll("[data-ai-notes] .level"))
      expect(mark).toHaveAttribute("data-level", "hypothetical");
    const guesses = sectionOf("What an AI guessed");
    expect(guesses).toHaveAttribute("data-ai-notes", "true");
    expect(within(guesses).queryByText("We tested this")).toBeNull();
    expect(
      within(guesses).queryByText("Bookings saved for the seat"),
    ).toBeNull();
    expect(guesses.textContent).not.toMatch(/\d/);
  });

  it("puts every measured number next to what it should have been", () => {
    open();
    const tested = sectionOf("What held and what broke");
    const seat = within(tested)
      .getByRole("heading", { level: 4, name: "Two people book the last seat" })
      .closest("li") as HTMLElement;
    expect(seat).toHaveTextContent(
      "The rule: Exactly one customer should get the seat.",
    );
    expect(seat).toHaveTextContent(
      "What broke: 4 bookings were saved for one seat. There should be 1.",
    );
    expect(seat).toHaveTextContent(
      "Broke at first, and held in the final check.",
    );
    const rows = (label: string) =>
      within(seat).getByText(label).closest("div") as HTMLElement;
    const booked = rows("Bookings saved for the seat");
    expect(
      booked.querySelector("dd")?.textContent?.replace(/\s+/g, " ").trim(),
    ).toBe("4 → then 1It should be 1.");
    expect(rows("Customers trying for the seat")).toHaveTextContent(
      "4 (the same in the final check)",
    );
    // Each number the Referee measured, as the report says it, is in what was tested.
    const dup = view.finalRegression.find(
      (result) => result.test_id === "TK-DUP-ALLOCATION",
    )!;
    expect(booked).toHaveTextContent(String(dup.evidence.bookings));
    // A test that held the first time has its numbers and no "then".
    const race = within(tested)
      .getByRole("heading", {
        level: 4,
        name: "A cancel and a new booking collide",
      })
      .closest("li") as HTMLElement;
    expect(race).toHaveTextContent("Held the first time it ran.");
    expect(race.querySelector(".sr-only")).toBeNull();
    expect(race).toHaveTextContent("It should be cancelled.");
  });

  it("says what is not a result: how it compares, what an AI guessed, what could not be checked", () => {
    open();
    expect(sectionOf("What it means for your case")).toHaveTextContent(
      "We compared your case with a similar situation: Booking tickets, which is a partial match. The Referee tested how those kinds of problem behave there. This does not show how your system behaves.",
    );
    const cannot = sectionOf("What we could not check");
    expect(cannot).toHaveTextContent(
      "We have no test for “Too much demand at once” in this practice world.",
    );
    expect(cannot).toHaveTextContent("We never touch your real system.");
    const written = [...body().querySelectorAll("[data-ai-notes]")]
      .map((element) => element.textContent ?? "")
      .join("\n");
    for (const words of [
      "A hospital wants to assign beds without double booking.",
      "Two nurses can take the same bed.",
      "How many beds there are.",
      "Clinical safety.",
      "Scripted event schedule may violate the invariant.",
    ])
      expect(written, words).toContain(words);
    expect(
      sectionOf("What it means for your case").closest("[data-ai-notes]"),
    ).toBeNull();
  });

  it("names the numbers a run was started with, beside the result they changed", () => {
    const { shown } = caseRunOf("ticketing", true);
    const marked = structuredClone(shown);
    for (const round of marked.rounds)
      for (const row of round.tests) {
        for (const result of [row.result, row.rerun])
          if (result?.test_id === "TK-DUP-ALLOCATION")
            result.assumptions = { concurrency: 12 };
      }
    open(marked);
    expect(screen.getByTestId("case-assumptions")).toHaveTextContent(
      "12 at once Set by you",
    );
    expect(screen.getByTestId("case-assumptions")).toHaveTextContent(
      "a payment that confirms after 1.5 times the hold Suggested by the AI from your text",
    );
    expect(sectionOf("What held and what broke")).toHaveTextContent(
      "Tried with: 12 at once.",
    );
    expect(sectionOf("What it means for your case")).toHaveTextContent(
      "They are your assumptions, not measurements of your system.",
    );
    expect(sectionOf("The numbers we used")).toHaveTextContent(
      "You set these numbers.",
    );
  });

  it("says when the run has not finished", () => {
    open({ ...deriveRun(record, 4)!, case: context });
    expect(body()).toHaveTextContent(
      "This run has not finished. The report shows what the Referee has found so far.",
    );
    expect(sectionOf("What it means for your case")).toHaveTextContent(
      "Nothing was tested in this run, so there is nothing to compare.",
    );
  });

  it("keeps the names, ids and raw numbers in Technical details, closed", () => {
    open();
    const details = body().querySelector("details[data-technical]");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(details?.querySelector("summary")).toHaveTextContent(
      "Technical details",
    );
    const raw = details?.textContent ?? "";
    for (const kept of [
      view.id,
      "TK-DUP-ALLOCATION",
      "PROVED",
      "Bookings committed for one seat",
      "the scripted agents (labelled; the Verifier is real)",
      "gemini-test",
    ])
      expect(raw, kept).toContain(kept);
    // None of it is said where a person reads.
    const said = visibleStrings(body()).join("\n");
    expect(said).not.toContain("TK-DUP-ALLOCATION");
    expect(said).not.toContain(view.id);
    expect(said).not.toContain("PROVED");
  });

  it("copies and downloads the same plain report, and says so", async () => {
    const plain = caseReportMarkdown(
      buildCaseReport(caseRun, context),
      "plain",
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Copy the report" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(plain));
    expect(
      await screen.findByText("Copied to the clipboard"),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
    let blob: Blob | null = null;
    URL.createObjectURL = vi.fn((made: Blob | MediaSource) => {
      blob = made as Blob;
      return "blob:report";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      () => undefined,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Download the report" }),
    );
    expect(await readText(blob as unknown as Blob)).toBe(plain);
    expect(plain).not.toBe(markdown);
  });

  it("says when the browser refused to copy, in everyday words", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Copy the report" }));
    expect(
      await screen.findByText("The browser did not allow copying"),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("changes its words with the view, with no reload", () => {
    open();
    expect(
      screen.getByRole("button", { name: "Download the report" }),
    ).toBeInTheDocument();
    act(() => setView("technical", { remember: false }));
    expect(
      screen.getByRole("button", { name: "Download Markdown" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("case-report")).getByRole("heading", {
        level: 3,
        name: /What the Verifier executed/,
      }),
    ).toBeInTheDocument();
    act(() => setView("plain", { remember: false }));
    expect(
      screen.getByRole("button", { name: "Copy the report" }),
    ).toBeInTheDocument();
  });

  it.each(WORLD_DOMAINS)(
    "has none of the builders' words, and no sentence over 25 words, for a run in %s",
    (domain) => {
      const { shown } = caseRunOf(domain, true);
      const { unmount } = open(shown);
      const said = visibleStrings(body());
      expect(said.length).toBeGreaterThan(80);
      expect(bannedIn(said)).toEqual([]);
      expect(
        blocksOf(body()).filter((text) => longestSentence(text).words > 25),
      ).toEqual([]);
      unmount();
    },
  );

  it("can fail: the Technical report does use the builders' words", () => {
    setView("technical", { remember: false });
    open();
    expect(bannedIn(visibleStrings(body())).length).toBeGreaterThan(10);
  });
});

describe("the banner of a run of the visitor's own case", () => {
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

  it("says in everyday words where the case was run, how close a match it is and which numbers were set", () => {
    setView("plain", { remember: false });
    render(<CaseBanner context={stated} />);
    const banner = screen.getByTestId("case-banner");
    expect(banner).toHaveTextContent("Your own case");
    expect(banner).toHaveTextContent(
      "We tested it in the nearest practice world: Booking tickets. It is a partial match. Numbers you set: 12 at once.",
    );
    expect(banner).toHaveTextContent("Read by an AI");
    expect(bannedIn(visibleStrings(banner))).toEqual([]);
    expect(visibleStrings(banner).join("\n")).not.toMatch(/gemini/i);
  });

  it("keeps its old words in the Technical view", () => {
    render(<CaseBanner context={stated} />);
    expect(screen.getByTestId("case-banner")).toHaveTextContent(
      "Your own caseRun in the closest world, Ticket booking. Fit: partial. At 12 at once.Model-written",
    );
  });
});
