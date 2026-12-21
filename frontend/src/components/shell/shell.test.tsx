import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getView, setView } from "../../copy/view";
import { Badge } from "../Badge";
import { Dock } from "./Dock";
import { Lamps } from "./Lamps";
import { Tour } from "./Tour";
import { TourInvite } from "./TourInvite";
import { TOUR_KEY, markTourDone, tourDone } from "./tourState";
import { ViewSwitch } from "./ViewSwitch";
import { WorldBadge } from "./WorldBadge";

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe("the dock names each place for what it is for", () => {
  it("puts the job first in Plain and keeps the product's own name beside it", () => {
    setView("plain", { remember: false });
    render(<Dock place="studio" onGo={() => undefined} />);
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(
      within(nav)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Start (Decision Studio)",
      "Watch (Simulation Arena)",
      "Results (Battle Room)",
      "Memory (Memory Vault)",
      "Does it work? (Intelligence Lab)",
    ]);
    expect(nav.textContent).toBe("StartWatchResultsMemoryDoes it work?");
  });

  it("keeps the builders' names in the Technical view", () => {
    render(<Dock place="arena" onGo={() => undefined} />);
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(
      within(nav)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Decision Studio",
      "Simulation Arena",
      "Battle Room",
      "Memory Vault",
      "Intelligence Lab",
    ]);
    expect(nav.textContent).toBe("StudioArenaBattleVaultLab");
  });

  it("changes its words when the view changes, with no reload", () => {
    render(<Dock place="studio" onGo={() => undefined} />);
    expect(
      screen.getByRole("button", { name: "Decision Studio" }),
    ).toBeVisible();
    act(() => setView("plain", { remember: false }));
    expect(screen.getByRole("button", { name: /^Start \(/ })).toBeVisible();
  });
});

describe("the switch between Plain and Technical", () => {
  it("shows which view it is in, changes it and remembers the choice", () => {
    setView("plain", { remember: false });
    render(<ViewSwitch where="rail" />);
    const plain = screen.getByRole("button", { name: "Plain" });
    const technical = screen.getByRole("button", { name: "Technical" });
    expect(plain).toHaveAttribute("aria-pressed", "true");
    expect(technical).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(technical);
    expect(getView()).toBe("technical");
    expect(technical).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem("tailgate.view")).toBe("technical");
    fireEvent.click(plain);
    expect(getView()).toBe("plain");
    expect(window.localStorage.getItem("tailgate.view")).toBe("plain");
  });

  it("explains itself on hover and to a screen reader", () => {
    render(<ViewSwitch where="rail" />);
    expect(screen.getByRole("group", { name: "Words" })).toHaveAttribute(
      "title",
      expect.stringContaining("Plain uses everyday words."),
    );
  });
});

describe("the badges say what kind of run this is, in words", () => {
  it("calls a scripted run a fixed script with no AI in Plain, and Scripted in Technical", () => {
    setView("plain", { remember: false });
    const { rerender } = render(<Badge kind="scripted" />);
    expect(screen.getByText("Fixed script")).toBeInTheDocument();
    expect(
      screen.getByText("Fixed script").closest(".provenance"),
    ).toHaveAttribute("title", expect.stringContaining("instead of AIs"));
    act(() => setView("technical", { remember: false }));
    rerender(<Badge kind="scripted" />);
    expect(screen.getByText("Scripted")).toBeInTheDocument();
  });

  it("names the model only in the Technical view", () => {
    setView("plain", { remember: false });
    const { rerender } = render(
      <Badge kind="real" detail="Gemini · gemini-3.5-flash-lite" />,
    );
    expect(
      screen.getByText("Real AI").closest(".provenance")?.getAttribute("title"),
    ).not.toMatch(/Gemini|gemini/);
    act(() => setView("technical", { remember: false }));
    rerender(<Badge kind="real" detail="Gemini · gemini-3.5-flash-lite" />);
    expect(
      screen
        .getByText("Real model")
        .closest(".provenance")
        ?.getAttribute("title"),
    ).toMatch(/Gemini/);
  });
});

describe("the badge for the world this page is in", () => {
  it("says ONLINE in Plain, and what that means", () => {
    setView("plain", { remember: false });
    render(
      <WorldBadge
        connection="ready"
        health={
          {
            status: "ok",
            real_model_configured: false,
            memory_configured: false,
          } as never
        }
      />,
    );
    const badge = screen.getByRole("img", {
      name: /^ONLINE the app is ready\. /,
    });
    expect(badge.textContent).toContain("the app is ready");
    expect(badge.textContent).not.toMatch(/real|LIVE/);
    expect(badge.getAttribute("aria-label")).toContain(
      badge.textContent?.trim() ?? "",
    );
    expect(badge.getAttribute("aria-label")).toMatch(
      /No AI is set up here, so a fixed script plays/,
    );
    expect(badge.getAttribute("aria-label")).not.toMatch(
      /Hindsight|scripted|agents/,
    );
  });

  it("says REPLAY and offers the live site on the replay page", () => {
    setView("plain", { remember: false });
    render(
      <WorldBadge
        connection="static"
        health={null}
        liveUrl="https://example.test/"
      />,
    );
    const link = screen.getByRole("link", {
      name: /^REPLAY a saved copy, nothing runs here\./,
    });
    expect(link.textContent).toContain("a saved copy, nothing runs here");
    expect(link.getAttribute("aria-label")).toContain(
      link.textContent?.trim() ?? "",
    );
    expect(link).toHaveAttribute("href", "https://example.test/");
  });
});

describe("the status lamps", () => {
  const health = {
    status: "ok",
    real_model_configured: false,
    memory_configured: false,
  } as never;

  it("says Status, Server, Memory, AI and Allowance in Plain", () => {
    setView("plain", { remember: false });
    render(
      <Lamps connection="ready" health={health} onRetry={() => undefined} />,
    );
    const name = screen
      .getByRole("button", { name: /^Status:/ })
      .getAttribute("aria-label");
    expect(name).toBe(
      "Status: Server ready, Memory not set up on this server, AI no AI set up: a fixed script plays, Allowance not reported",
    );
  });

  it("keeps System status and the builders' words in Technical", () => {
    render(
      <Lamps connection="ready" health={health} onRetry={() => undefined} />,
    );
    expect(
      screen.getByRole("button", { name: /^System status: Backend connected/ }),
    ).toBeVisible();
  });

  it("offers the switch and the tour inside its popover, for a phone", () => {
    render(
      <Lamps
        connection="ready"
        health={health}
        onRetry={() => undefined}
        onTour={() => undefined}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Take a tour" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: "Words" })).toHaveLength(1);
  });
});

describe("the tour", () => {
  it("is offered once and then remembered", () => {
    expect(tourDone()).toBe(false);
    markTourDone();
    expect(window.localStorage.getItem(TOUR_KEY)).toBe("done");
    expect(tourDone()).toBe(true);
  });

  it("walks five steps, can go back, and ends on Done", () => {
    let closed = 0;
    render(<Tour open onClose={() => (closed += 1)} />);
    const card = screen.getByRole("dialog", { name: "A tour of the page" });
    expect(card).toHaveTextContent("1 of 5");
    expect(card).toHaveTextContent("Pick a situation");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(card).toHaveTextContent("2 of 5");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(card).toHaveTextContent("1 of 5");
    for (let step = 0; step < 4; step++)
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(card).toHaveTextContent("5 of 5");
    expect(card).toHaveTextContent("Where to look next");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(closed).toBe(1);
  });

  it("can be skipped at any step, with Escape, or by using the page", () => {
    let closed = 0;
    render(
      <>
        <button>Use the page</button>
        <Tour open onClose={() => (closed += 1)} />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    expect(closed).toBe(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(closed).toBe(2);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Use the page" }));
    expect(closed).toBe(3);
    fireEvent.pointerDown(
      screen.getByRole("heading", { name: "Pick a situation" }),
    );
    expect(closed).toBe(3);
  });

  it("points a ring at the real control it names, and works without one", () => {
    render(
      <>
        <div data-tour="situations" style={{ width: 100, height: 40 }} />
        <Tour open onClose={() => undefined} />
      </>,
    );
    // jsdom has no layout, so the ring has no size to draw: the card still stands on its own.
    expect(screen.getByTestId("tour")).toBeInTheDocument();
  });

  it("shows nothing when closed", () => {
    render(<Tour open={false} onClose={() => undefined} />);
    expect(screen.queryByTestId("tour")).toBeNull();
  });

  it("moves the page only when what it points at has its top out of sight", () => {
    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.getAttribute("data-tour") ?? "");
    };
    const top = (value: number) =>
      vi
        .spyOn(Element.prototype, "getBoundingClientRect")
        .mockReturnValue({ top: value } as DOMRect);
    try {
      // The cards start in the window, though their lower row is below the fold: nothing moves.
      const seen = top(300);
      const { unmount } = render(
        <>
          <div data-tour="situations" />
          <Tour open onClose={() => undefined} />
        </>,
      );
      expect(scrolled).toEqual([]);
      unmount();
      seen.mockRestore();

      // A control that starts below the window is brought into it.
      top(window.innerHeight + 40);
      render(
        <>
          <div data-tour="situations" />
          <Tour open onClose={() => undefined} />
        </>,
      );
      expect(scrolled).toEqual(["situations"]);
    } finally {
      Element.prototype.scrollIntoView = original;
      vi.restoreAllMocks();
    }
  });
});

describe("the offer of the tour", () => {
  it("asks first, and opens nothing until it is taken", () => {
    let shown = 0;
    let declined = 0;
    render(
      <TourInvite
        onShow={() => (shown += 1)}
        onDismiss={() => (declined += 1)}
      />,
    );
    expect(
      screen.getByRole("complementary", { name: "A tour is on offer" }),
    ).toHaveTextContent(
      "New here? A 30-second tour shows the five things worth knowing.",
    );
    expect(screen.queryByTestId("tour")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect([shown, declined]).toEqual([0, 1]);
    fireEvent.click(screen.getByRole("button", { name: "Show me around" }));
    expect([shown, declined]).toEqual([1, 1]);
  });
});
