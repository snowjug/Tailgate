import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../scripts/plain-language.mjs";
import { setView } from "../copy/view";
import { wordsFor } from "../copy/words";
import { resultOfRun } from "../lib/result";
import { deriveRun } from "../lib/runView";
import type { RunSession } from "../session/useRunSession";
import { worldRun, WORLD_DOMAINS } from "../testing/worldRuns";
import { Battle } from "./Battle";

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => vi.unstubAllGlobals());

function renderBattle(domain = "ecommerce" as (typeof WORLD_DOMAINS)[number]) {
  const record = worldRun(domain);
  const view = deriveRun(record, record.events.length);
  const run = {
    view,
    views: [view],
    chapter: null,
    session: { origin: "recorded" },
    startRecorded: vi.fn(),
    status: { headline: "" },
  } as unknown as RunSession;
  const handlers = {
    onStudio: vi.fn(),
    onLab: vi.fn(),
    onWatch: vi.fn(),
    onOwnCase: vi.fn(),
  };
  const utils = render(<Battle run={run} {...handlers} />);
  return { ...utils, view, handlers, run };
}

// The words a stranger reads: everything except what is marked as technical or as an AI's notes,
// and except the Memory block, which has its own tests.
function visibleText(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  copy
    .querySelectorAll(
      "[data-technical], [data-ai-notes], .memory-block, dialog",
    )
    .forEach((node) => node.remove());
  return copy.textContent ?? "";
}

describe("the Results screen in the Plain view", () => {
  beforeEach(() => setView("plain", { remember: false }));

  it("opens with the result card and then tells one story per round", () => {
    const { view } = renderBattle();
    const card = resultOfRun(view!, wordsFor("plain"));
    expect(
      screen.getByRole("heading", { name: card.headline, level: 2 }),
    ).toBeInTheDocument();
    const stories = screen.getAllByTestId("round-story");
    expect(stories).toHaveLength(view!.rounds.length);
    stories.forEach((story, index) =>
      expect(
        within(story).getByRole("heading", { name: `Round ${index + 1}` }),
      ).toBeInTheDocument(),
    );
  });

  it("keeps ids and plan versions inside the technical details of a round", () => {
    const { view } = renderBattle();
    const ids = view!.rounds.flatMap((round) =>
      round.tests.map((row) => row.testId),
    );
    const stories = screen.getAllByTestId("round-story");
    for (const story of stories) {
      const technical = story.querySelector("[data-technical]");
      expect(technical).not.toBeNull();
      expect(technical?.textContent).toMatch(/v\d/);
    }
    const shown = visibleText(document.body);
    for (const id of ids) expect(shown).not.toContain(id);
  });

  it.each(WORLD_DOMAINS)(
    "uses none of the builders' words in the %s world",
    (domain) => {
      const { container } = renderBattle(domain);
      const text = visibleText(container);
      const found = BANNED.filter(({ re }) => re.test(text)).map(
        ({ term }) => term,
      );
      expect(found).toEqual([]);
    },
  );

  it("offers what to do next as buttons, and the replay goes back to the Watch screen", () => {
    const { handlers } = renderBattle();
    for (const name of [
      "See the story again",
      "Try your own situation",
      "Try another situation",
      "Save the summary as a file",
    ])
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    screen.getByRole("button", { name: "See the story again" }).click();
    expect(handlers.onWatch).toHaveBeenCalledTimes(1);
  });

  it("has a designed empty state before any run", () => {
    const run = {
      view: null,
      views: [],
      chapter: null,
      session: {},
    } as unknown as RunSession;
    render(
      <Battle run={run} onStudio={() => undefined} onLab={() => undefined} />,
    );
    expect(
      screen.getByRole("heading", { name: "No results yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Watch an example" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Go to Start" }),
    ).toBeInTheDocument();
  });
});

describe("the Results screen in the Technical view", () => {
  beforeEach(() => setView("technical", { remember: false }));

  it("keeps the scoreboard and the booth, and has no result card", () => {
    renderBattle();
    expect(screen.getByLabelText("Scoreboard")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Rounds" })).toBeInTheDocument();
    expect(screen.queryByTestId("battle-result")).toBeNull();
    expect(screen.queryByTestId("round-story")).toBeNull();
  });
});
