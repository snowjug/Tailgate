import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../../scripts/plain-language.mjs";
import { HOME_LEAD, SHEET } from "../../copy/home";
import { setView } from "../../copy/view";
import { DEFAULT_CONSTRAINTS } from "../../lib/scenarios";
import { providersHealth } from "../../testing/health";
import type { Connection, Health } from "../../types";
import { Studio } from "./Studio";

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

function mediaQuery(narrow: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: narrow && /max-width/.test(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderHome(
  health: Health | null,
  connection: Connection = health ? "ready" : "offline",
  extra: { onExample?: () => void } = {},
) {
  const handlers = {
    onLaunch: vi.fn(),
    onLaunchPair: vi.fn(),
    onRecorded: vi.fn(),
    onLiveStory: vi.fn(),
  };
  const view = render(
    <Studio
      health={health}
      connection={connection}
      busy={false}
      onRetryConnection={() => undefined}
      liveUrl=""
      {...handlers}
      {...extra}
    />,
  );
  return { ...handlers, ...view };
}

// What a stranger reads: everything but the pieces marked as technical or as an AI's notes.
function visibleText(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  copy
    .querySelectorAll("[data-technical], [data-ai-notes], dialog")
    .forEach((node) => node.remove());
  return `${copy.textContent ?? ""} ${[
    ...copy.querySelectorAll("[title], [aria-label]"),
  ]
    .map(
      (node) =>
        `${node.getAttribute("title") ?? ""} ${node.getAttribute("aria-label") ?? ""}`,
    )
    .join(" ")}`;
}

const live = () => providersHealth({ gemini: 40 });

beforeEach(() => {
  setView("plain", { remember: false });
  mediaQuery(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("the Home in the Plain view", () => {
  it("says what the app is in one plain sentence, and why to trust it", () => {
    renderHome(live());
    expect(screen.getByText(HOME_LEAD)).toBeInTheDocument();
    const trust = screen.getByRole("region", { name: "Why trust it?" });
    expect(within(trust).getAllByRole("listitem")).toHaveLength(3);
    expect(trust).toHaveTextContent("It is not an AI");
    expect(trust).toHaveTextContent("a practice world");
  });

  it("shows the four steps of a run beside the picture of it", () => {
    renderHome(live());
    const how = screen.getByRole("region", { name: "How it works" });
    const steps = within(how).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringContaining("Plan"),
      expect.stringContaining("Attack"),
      expect.stringContaining("Prove"),
      expect.stringContaining("Remember"),
    ]);
  });

  it("folds the four steps on a phone and opens them on request", () => {
    mediaQuery(true);
    renderHome(live());
    const how = screen.getByRole("region", { name: "How it works" });
    expect(within(how).queryByRole("list")).toBeNull();
    fireEvent.click(
      within(how).getByRole("button", { name: "Show how it works" }),
    );
    expect(within(how).getAllByRole("listitem")).toHaveLength(4);
  });

  it("names every situation for what happens in it and describes the one picked", () => {
    renderHome(live());
    const group = screen.getByRole("radiogroup", {
      name: "Choose a situation",
    });
    const names = within(group)
      .getAllByRole("radio")
      .map((radio) => radio.textContent);
    expect(names).toEqual([
      "A flash sale",
      "Booking tickets",
      "Releasing software",
      "Moving money",
      "Shipping stock",
      "Your own situation",
    ]);
    expect(
      screen.getByText(/a huge crowd tries to pay at the same moment/),
    ).toBeInTheDocument();
    fireEvent.click(within(group).getByRole("radio", { name: /Moving money/ }));
    expect(
      screen.getByText(/the same instruction can arrive twice/),
    ).toBeInTheDocument();
  });

  it("starts the situation that was picked", () => {
    const { onLaunch } = renderHome(live());
    fireEvent.click(screen.getByRole("radio", { name: /Moving money/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onLaunch).toHaveBeenCalledTimes(1);
    expect(onLaunch.mock.calls[0][0]).toMatchObject({ domain: "banking" });
  });

  it("plays the recorded example from its own button, and falls back to the saved run", () => {
    const onExample = vi.fn();
    const first = renderHome(live(), "ready", { onExample });
    fireEvent.click(screen.getByRole("button", { name: /Watch an example/ }));
    expect(onExample).toHaveBeenCalledTimes(1);
    expect(first.onRecorded).not.toHaveBeenCalled();
    first.unmount();
    const second = renderHome(live());
    fireEvent.click(screen.getByRole("button", { name: /Watch an example/ }));
    expect(second.onRecorded).toHaveBeenCalledTimes(1);
  });

  it("keeps how it runs and who plays under Options, with a line on what each does", () => {
    renderHome(live());
    const options = screen.getByText("Options").closest("details")!;
    expect(options).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("Options"));
    expect(options).toHaveAttribute("open");
    expect(
      within(options).getByRole("radiogroup", { name: "How to run it" }),
    ).toBeInTheDocument();
    const who = within(options).getByRole("radiogroup", {
      name: "Who plays the Planner and the Attacker",
    });
    expect(
      within(who).getByRole("radio", { name: /A fixed script/ }),
    ).toBeInTheDocument();
    expect(within(who).getByRole("radio", { name: /A real AI/ })).toBeChecked();
    expect(
      within(who).getByText(/A fixed script plays both sides instead of AIs/),
    ).toBeInTheDocument();
  });

  it("starts a run with a fixed script when that is picked, and a real AI otherwise", () => {
    const { onLaunch } = renderHome(live());
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onLaunch.mock.calls[0][0]).toMatchObject({ provider: "gemini" });
    fireEvent.click(screen.getByText("Options"));
    fireEvent.click(screen.getByRole("radio", { name: /A fixed script/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onLaunch.mock.calls[1][0]).toMatchObject({ provider: "scripted" });
  });

  it("keeps Memory visible as two plain switches that stand for Off, On and Both", () => {
    const { onLaunch, onLaunchPair } = renderHome(live());
    const learn = screen.getByRole("switch", {
      name: "Learn from earlier runs",
    });
    const compare = screen.getByRole("checkbox", {
      name: /Compare with and without/,
    });
    expect(learn).toBeChecked();
    expect(compare).not.toBeChecked();
    fireEvent.click(learn);
    expect(learn).not.toBeChecked();
    expect(compare).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onLaunch.mock.calls[0][0]).toMatchObject({ memory: false });
    fireEvent.click(learn);
    fireEvent.click(compare);
    expect(compare).toBeChecked();
    expect(
      screen.getByText(
        /It uses about 10 to 20 AI requests from the shared allowance/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onLaunchPair).toHaveBeenCalledTimes(1);
  });

  it("says why nothing can start, in words, when the server is not there", () => {
    renderHome(null, "offline");
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
    expect(screen.getByText(/A saved run, played back/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("explains a replay page and points to the live site", () => {
    render(
      <Studio
        health={null}
        connection="static"
        busy={false}
        onLaunch={vi.fn()}
        onLaunchPair={vi.fn()}
        onRecorded={vi.fn()}
        onLiveStory={vi.fn()}
        onRetryConnection={() => undefined}
        liveUrl="https://example.test/"
      />,
    );
    expect(screen.getByText(/This page plays saved runs/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open the live site" }),
    ).toHaveAttribute("href", "https://example.test/");
  });

  it("opens the details sheet with plain labels", () => {
    renderHome(live());
    fireEvent.click(screen.getByText("Options"));
    fireEvent.click(screen.getByRole("button", { name: "Edit the details" }));
    expect(screen.getByLabelText("The decision")).toBeInTheDocument();
    expect(
      screen.getByLabelText("What success looks like"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Rules you must keep")).toBeInTheDocument();
  });

  it("starts the rules in words a stranger knows, and keeps the recorded sentence for the Technical view", () => {
    renderHome(live());
    fireEvent.click(screen.getByText("Options"));
    fireEvent.click(screen.getByRole("button", { name: "Edit the details" }));
    const rules = screen.getByLabelText("Rules you must keep");
    expect(rules).toHaveValue(SHEET.defaultRules);
    expect(
      BANNED.filter(({ re }) => re.test((rules as HTMLTextAreaElement).value)),
    ).toEqual([]);
    // What the recordings were asked is what the Technical view starts with.
    expect(DEFAULT_CONSTRAINTS).toBe(
      "Prefer existing infrastructure. Every recommendation must survive an executable test.",
    );
  });

  it("lets an untouched rules sentence follow the view, but never one that was edited", () => {
    renderHome(live());
    fireEvent.click(screen.getByText("Options"));
    fireEvent.click(screen.getByRole("button", { name: "Edit the details" }));
    act(() => setView("technical", { remember: false }));
    expect(screen.getByLabelText("Guardrails")).toHaveValue(
      DEFAULT_CONSTRAINTS,
    );
    fireEvent.change(screen.getByLabelText("Guardrails"), {
      target: { value: "Only on weekends." },
    });
    act(() => setView("plain", { remember: false }));
    expect(screen.getByLabelText("Rules you must keep")).toHaveValue(
      "Only on weekends.",
    );
  });

  it.each([
    ["a server with a real AI", () => renderHome(live())],
    [
      "a server with no AI",
      () =>
        renderHome({
          ...live(),
          real_model_configured: false,
          providers: undefined,
          models: [],
          quota: null,
        }),
    ],
    ["a server that cannot be reached", () => renderHome(null, "offline")],
    ["a server being asked", () => renderHome(null, "checking")],
    ["a replay page", () => renderHome(null, "static")],
    ["a low allowance", () => renderHome(providersHealth({ gemini: 390 }))],
  ])("uses none of the builders' words for %s", (_name, draw) => {
    const { container } = draw();
    fireEvent.click(screen.getByText("Options"));
    const found = BANNED.filter(({ re }) =>
      re.test(visibleText(container)),
    ).map(({ term }) => term);
    expect(found).toEqual([]);
  });
});
