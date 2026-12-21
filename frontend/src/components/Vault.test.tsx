import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TALLEST_BAR } from "../lib/memoryOps";
import { deriveRun } from "../lib/runView";
import { recordedStory as realStory } from "../replay";
import { recordedRun, recordedStory } from "../testing/legacy";
import {
  bankLesson,
  observation,
  reuseRun,
  snapshot,
  withMemoryOps,
} from "../testing/memory";
import type { BankSnapshot } from "../types";
import { Vault } from "./Vault";

const motion = vi.hoisted(() => ({
  revealScene: vi.fn<
    (root: SVGSVGElement, fresh: ReadonlySet<string>) => () => void
  >(() => () => undefined),
  startPulses: vi.fn(() => () => undefined),
  countTo: vi.fn(() => () => undefined),
  growBars: vi.fn(() => () => undefined),
}));
vi.mock("../motion/vault", () => motion);

const story = recordedStory().map((record) =>
  deriveRun(record, record.events.length),
);
const noop = () => undefined;

function stubMedia(reduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") ? reduced : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

beforeEach(() => {
  stubMedia(true);
  vi.clearAllMocks();
});
// Unmount while the stubs still exist: effects that are still pending would otherwise run
// after matchMedia is gone.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderVault(props: Partial<Parameters<typeof Vault>[0]> = {}) {
  const onOpenStep = vi.fn();
  const view = render(
    <Vault
      replay={false}
      online
      view={null}
      views={story}
      onRecorded={noop}
      onStudio={noop}
      onOpenStep={onOpenStep}
      {...props}
    />,
  );
  return { ...view, onOpenStep };
}

function answer(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: status < 400,
      status,
      json: async () => body,
    }),
  );
}

// A bank with one lesson reused by a ticketing run that executed the same failure class again.
function liveBank(): BankSnapshot {
  const first = bankLesson();
  const second = bankLesson({
    document_id: "TK-PAID-NO-SEAT-1",
    domain: "ticketing",
    failure_class: "payment-without-resource",
    test_id: "TK-PAID-NO-SEAT",
    lesson:
      "A payment without its promised resource needs automatic compensation.",
    seed: 7,
    run_id: "run-two",
    facts: [
      { id: "f2", type: "experience", text: "Verifier executed seed 7." },
    ],
    observation_ids: ["obs-1"],
  });
  return snapshot({
    lessons: [first, second],
    observations: [
      observation({
        source_document_ids: [first.document_id],
        tags: ["capacity-overload", "ecommerce", "verified"],
      }),
    ],
    reuse: {
      runs_examined: 2,
      by_document: {
        [first.document_id]: [
          reuseRun({
            tests: [{ test_id: "TK-X", round: 1, failed: true, fixed: true }],
          }),
        ],
        [second.document_id]: [reuseRun({ run_id: "recall-only", tests: [] })],
      },
    },
  });
}

describe("recorded Vault", () => {
  it("draws the recorded lessons as nodes and the recalls that really happened as links", () => {
    renderVault({ replay: true });
    expect(
      screen.getByRole("heading", {
        name: "The lesson outlives the scenario.",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("lesson-node")).toHaveLength(3);
    expect(screen.getAllByTestId("transfer-link")).toHaveLength(2);
    expect(screen.getAllByTestId("recall-link")).toHaveLength(1);
    expect(screen.getByTestId("vault-constellation")).toBeInTheDocument();
  });

  it("labels a recording as recorded with scripted agents, never as live", () => {
    renderVault({ replay: true });
    const recorded = screen.getByTitle(
      /A saved run, replayed here\. Nothing is queried now/,
    );
    expect(recorded).toHaveTextContent(/recorded/i);
    expect(screen.getByTitle(/Scripted agents, not a model/)).toHaveTextContent(
      /scripted/i,
    );
    expect(screen.queryByTitle(/Read from the real Hindsight bank/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /^Directive and missions/ }),
    ).toBeNull();
  });

  it("says a recording's Hindsight calls were real only when it carries them", () => {
    const aboutText = () => {
      fireEvent.click(screen.getByRole("button", { name: "About this view" }));
      return screen.getByTestId("vault-drawer").textContent;
    };
    const old = renderVault({ replay: true, view: story[1] });
    const oldText = aboutText();
    expect(oldText).toContain("Nothing is queried now");
    expect(oldText).not.toContain("were real");
    old.unmount();

    const real = realStory().map((record) =>
      deriveRun(record, record.events.length),
    );
    renderVault({ replay: true, view: real[1], views: real });
    expect(aboutText()).toContain(
      "Its Hindsight calls were real when it was recorded",
    );
  });

  it("says there is no live bank on the static page, not that a backend is offline", () => {
    const page = renderVault({
      replay: false,
      online: false,
      staticPage: true,
    });
    expect(screen.getByText("No lessons yet")).toBeInTheDocument();
    expect(screen.getByText("No live bank on this page")).toBeInTheDocument();
    expect(screen.queryByText("Backend offline")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Open recorded demo" }),
    ).toBeEnabled();
    page.unmount();

    renderVault({ replay: false, online: false });
    expect(screen.getByText("Backend offline")).toBeInTheDocument();
  });

  it("says no lesson exists yet while the first chapter is still playing", () => {
    renderVault({ replay: true, views: [story[0], null] });
    expect(screen.getByText("No lessons yet")).toBeInTheDocument();
    expect(screen.queryAllByTestId("lesson-node")).toHaveLength(0);
  });
});

describe("live Vault states", () => {
  it("invents nothing while the backend is offline", () => {
    renderVault({ online: false });
    expect(screen.getByText("Backend offline")).toBeInTheDocument();
    expect(screen.queryAllByTestId("lesson-node")).toHaveLength(0);
    expect(screen.queryByTitle(/Read from the real Hindsight bank/)).toBeNull();
  });

  it("does not call the backend offline while it is still being asked", () => {
    const { container } = renderVault({ online: false, checking: true });
    expect(screen.queryByText("Backend offline")).toBeNull();
    expect(container.querySelector(".v-skeleton")).not.toBeNull();
    expect(screen.queryAllByTestId("lesson-node")).toHaveLength(0);
  });

  it("says Hindsight did not answer, offers a retry and claims nothing live", async () => {
    answer(503, {
      detail: "Hindsight bank unavailable; nothing was invented.",
    });
    renderVault();
    expect(
      await screen.findByText("Hindsight did not answer"),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Nothing invented/);
    expect(screen.getByRole("button", { name: /Try again/ })).toBeEnabled();
    expect(screen.queryByTitle(/Read from the real Hindsight bank/)).toBeNull();
    expect(screen.queryAllByTestId("lesson-node")).toHaveLength(0);
  });

  it("retries the read when asked", async () => {
    answer(503, { detail: "unavailable" });
    renderVault();
    fireEvent.click(await screen.findByRole("button", { name: /Try again/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("explains missing configuration in the drawer, not on the card", async () => {
    answer(200, { available: false, reason: "HINDSIGHT_API_KEY is absent." });
    renderVault();
    expect(
      await screen.findByText("Memory not configured"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "How to enable" }));
    expect(
      within(screen.getByTestId("vault-drawer")).getByText(".env.example"),
    ).toBeVisible();
  });

  it("tells a bank that does not exist yet from an empty one", async () => {
    answer(200, snapshot({ bank_exists: false, lessons: [] }));
    const first = renderVault();
    expect(await screen.findByText("No bank yet")).toBeInTheDocument();
    first.unmount();
    answer(200, snapshot({ lessons: [] }));
    renderVault();
    expect(await screen.findByText("No lessons yet")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Run with Memory ON" }),
    ).toBeEnabled();
  });
});

describe("the live bank", () => {
  async function open(over: Partial<BankSnapshot> = {}) {
    answer(200, { ...liveBank(), ...over });
    const view = renderVault();
    await screen.findAllByTestId("lesson-node");
    return view;
  }

  it("says which bank it shows, and whether the visitor has one of their own", async () => {
    await open({
      scope: "curated",
      visitor: {
        mode: "per-visitor",
        has_bank: true,
        lessons: 1,
        idle_hours: 24,
      },
    });
    expect(screen.getByTestId("vault-scope")).toHaveTextContent(
      "Showing the curated bank, read-only. Your own bank holds 1 lesson and is not drawn here.",
    );
  });

  it("says a visitor has no bank of their own yet, and that a local server shows its own bank", async () => {
    const { unmount } = await open({
      scope: "curated",
      visitor: {
        mode: "per-visitor",
        has_bank: false,
        lessons: 0,
        idle_hours: 24,
      },
    });
    expect(screen.getByTestId("vault-scope")).toHaveTextContent(
      "Showing the curated bank, read-only. You have no bank of your own yet.",
    );
    unmount();
    await open();
    expect(screen.getByTestId("vault-scope")).toHaveTextContent(
      "Showing this server's bank.",
    );
  });

  it("shows every verified lesson, with totals from the bank", async () => {
    await open();
    expect(screen.getAllByTestId("lesson-node")).toHaveLength(2);
    expect(
      screen.getByTitle(/Read from the real Hindsight bank/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("count-lessons")).toHaveTextContent("2");
    expect(screen.getByTestId("count-observations")).toHaveTextContent("1");
    expect(screen.getByTestId("count-reuses")).toHaveTextContent("2");
    expect(
      screen.getByRole("button", { name: /^Directive and missions/ }),
    ).toHaveTextContent("verified-only");
  });

  it("draws a recall only where a stored run reused a lesson", async () => {
    await open();
    expect(screen.getAllByTestId("transfer-link")).toHaveLength(1);
    expect(screen.getAllByTestId("recall-link")).toHaveLength(1);
    const links = document.querySelectorAll("[data-pulse]");
    expect(links).toHaveLength(2);
    for (const link of links)
      expect(link.querySelector(".v-dot")).not.toBeNull();
  });

  it("opens a drawer with the lesson verbatim and its provenance, and Escape returns focus", async () => {
    await open();
    const node = screen.getByRole("button", {
      name: /Lesson: Bound demand admission to sustainable processing capacity/,
    });
    node.focus();
    fireEvent.click(node);
    const drawer = screen.getByTestId("vault-drawer");
    expect(
      within(drawer).getByText(
        "Bound demand admission to sustainable processing capacity.",
      ),
    ).toBeVisible();
    expect(
      within(drawer).getByText("EC-LOAD-TIMEOUT-f323261338"),
    ).toBeVisible();
    expect(within(drawer).getByText("42")).toBeVisible();
    expect(within(drawer).getByText("capacity-overload")).toBeVisible();
    expect(within(drawer).getByText("Reused by")).toBeVisible();
    expect(drawer).toHaveFocus();
    fireEvent.keyDown(drawer, { key: "Escape" });
    expect(screen.queryByTestId("vault-drawer")).toBeNull();
    expect(node).toHaveFocus();
  });

  it("moves between related nodes from the drawer and copies a document id", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await open();
    fireEvent.click(screen.getAllByTestId("lesson-node")[0]);
    const drawer = screen.getByTestId("vault-drawer");
    fireEvent.click(
      within(drawer).getByRole("button", { name: "Copy document id" }),
    );
    expect(writeText).toHaveBeenCalledWith("EC-LOAD-TIMEOUT-f323261338");
    fireEvent.click(
      within(drawer).getByRole("button", { name: /EC-LOAD-TIMEOUT$/ }),
    );
    expect(screen.getByTestId("vault-drawer")).toHaveTextContent(
      "Verified lessons",
    );
    await act(async () => undefined);
  });

  it("names the rule button by what is written on it, so that speaking its words reaches it", async () => {
    await open();
    const lock = screen.getByRole("button", {
      name: /^Directive and missions/,
    });
    const written = lock.textContent?.trim() ?? "";
    expect(written).not.toBe("");
    expect(lock.getAttribute("aria-label")).toContain(written);
  });

  it("shows the directive and the missions exactly as stored, and says when one is not set", async () => {
    await open();
    fireEvent.click(
      screen.getByRole("button", { name: /^Directive and missions/ }),
    );
    const drawer = screen.getByTestId("vault-drawer");
    expect(within(drawer).getByText("verified-only")).toBeVisible();
    expect(
      within(drawer).getByText(
        "Never present a countermeasure as effective unless it was verified.",
      ),
    ).toBeVisible();
    expect(
      within(drawer).getByText(
        "Answer only from verified synthetic test evidence.",
      ),
    ).toBeVisible();
    expect(within(drawer).getByText("Not set")).toBeVisible();
  });

  it("offers the same bank as a list that opens the same drawer", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "List view" }));
    expect(screen.queryByTestId("vault-constellation")).toBeNull();
    const list = screen.getByTestId("vault-list");
    fireEvent.click(
      within(list).getAllByRole("button", { name: /Bound demand/ })[0],
    );
    expect(screen.getByTestId("vault-drawer")).toHaveTextContent(
      "EC-LOAD-TIMEOUT-f323261338",
    );
  });

  it("raises the map until the node is above the bottom sheet, and lets it down again", async () => {
    await open();
    const node = screen.getAllByTestId("lesson-node")[0];
    // The test DOM has no layout: say where the node is and how tall the sheet is.
    node.getBoundingClientRect = () => ({ bottom: 600 }) as DOMRect;
    const heights = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetHeight",
    );
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get: () => 400,
    });
    try {
      fireEvent.click(node);
      const lifted = 600 - (window.innerHeight - 400 - 16);
      const frame = screen.getByTestId("vault-constellation").parentElement!;
      expect(frame.style.transform).toBe(`translateY(${-lifted}px)`);
      fireEvent.keyDown(screen.getByTestId("vault-drawer"), { key: "Escape" });
      expect(frame.style.transform).toBe("");
    } finally {
      if (heights)
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", heights);
    }
  });

  it("leaves the map where it is when the node is already above the sheet", async () => {
    await open();
    const node = screen.getAllByTestId("lesson-node")[0];
    node.getBoundingClientRect = () => ({ bottom: 120 }) as DOMRect;
    fireEvent.click(node);
    const frame = screen.getByTestId("vault-constellation").parentElement!;
    expect(frame.style.transform).toBe("");
  });

  it("puts the sheet outside the page shell, still closing on Escape", async () => {
    const { container } = await open();
    const node = screen.getAllByTestId("lesson-node")[0];
    node.focus();
    fireEvent.click(node);
    const sheet = screen.getByTestId("vault-drawer");
    expect(container.contains(sheet)).toBe(false);
    expect(sheet.closest(".vault")).not.toBeNull();
    fireEvent.keyDown(sheet, { key: "Escape" });
    expect(screen.queryByTestId("vault-drawer")).toBeNull();
    expect(node).toHaveFocus();
  });

  it("shows the details as a sheet from the bottom edge on a wide screen too, with a scrim that closes it", async () => {
    const { container } = await open();
    fireEvent.click(screen.getAllByTestId("lesson-node")[0]);
    const sheet = screen.getByTestId("vault-drawer");
    expect(container.contains(sheet)).toBe(false);
    const scrim = sheet.parentElement!.querySelector(".v-scrim")!;
    expect(scrim).not.toBeNull();
    fireEvent.click(scrim);
    expect(screen.queryByTestId("vault-drawer")).toBeNull();
  });
});

describe("motion carries meaning", () => {
  it("is skipped entirely when the viewer prefers reduced motion", async () => {
    answer(200, liveBank());
    renderVault();
    await screen.findAllByTestId("lesson-node");
    expect(motion.revealScene).not.toHaveBeenCalled();
    expect(motion.startPulses).not.toHaveBeenCalled();
  });

  it("reveals the scene and sets recalls travelling otherwise", async () => {
    stubMedia(false);
    answer(200, liveBank());
    renderVault();
    await screen.findAllByTestId("lesson-node");
    await waitFor(() => expect(motion.revealScene).toHaveBeenCalled());
    const fresh = motion.revealScene.mock.calls.at(-1)![1];
    expect(fresh.size).toBeGreaterThan(5);
    expect(motion.startPulses).toHaveBeenCalled();
  });
});

describe("this run's memory activity", () => {
  const memoryOn = (source: "hindsight" | "scripted" = "hindsight") =>
    deriveRun(
      withMemoryOps(recordedRun("ticketing"), source),
      withMemoryOps(recordedRun("ticketing"), source).events.length,
    );

  async function strip(props: Partial<Parameters<typeof Vault>[0]> = {}) {
    answer(200, snapshot({ lessons: [] }));
    const view = renderVault(props);
    await screen.findByText("No lessons yet");
    return view;
  }

  it("shows one glyph per recorded call, in order, with bars as tall as the calls were slow", async () => {
    await strip({ view: memoryOn() });
    const glyphs = screen.getAllByTestId("op-glyph");
    expect(glyphs.map((g) => g.getAttribute("data-op"))).toEqual([
      "create_bank",
      "recall",
      "reflect",
      "retain",
      "retain",
      "retain",
      "retain",
    ]);
    const heights = glyphs.map((g) =>
      parseInt(g.querySelector<HTMLElement>(".v-op-bar")!.style.height, 10),
    );
    const slowest = heights.indexOf(Math.max(...heights));
    expect(glyphs[slowest].getAttribute("data-op")).toBe("reflect");
    expect(Math.max(...heights)).toBe(TALLEST_BAR);
    expect(screen.getByTestId("ops-strip")).toBeInTheDocument();
    // The run's memory state is said in words beside it, as on every screen that shows a run.
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      /^Memory ON, recalled \d+, stored \d+$/,
    );
  });

  it("labels a scripted fixture and never draws it as a Hindsight call", async () => {
    await strip({ view: memoryOn("scripted") });
    for (const glyph of screen.getAllByTestId("op-glyph")) {
      expect(glyph).toHaveAttribute("data-source", "scripted");
      expect(glyph).toHaveClass("is-scripted");
      expect(glyph.querySelector<HTMLElement>(".v-op-bar")!.style.height).toBe(
        "",
      );
    }
    expect(
      screen.getAllByTitle(/no Hindsight call was made/).length,
    ).toBeGreaterThan(0);
  });

  it("opens a call in the drawer and links to the step it fed", async () => {
    const view = memoryOn();
    const { onOpenStep } = await strip({ view });
    fireEvent.click(screen.getAllByTestId("op-glyph")[3]);
    const drawer = screen.getByTestId("vault-drawer");
    expect(drawer).toHaveTextContent("Retain");
    expect(within(drawer).getByText("tg-test-ui")).toBeVisible();
    fireEvent.click(
      within(drawer).getByRole("button", { name: /Open TK-PAY-AFTER-EXPIRY/ }),
    );
    expect(onOpenStep).toHaveBeenCalledWith({
      screen: "arena",
      nodeId: "test-1-TK-PAY-AFTER-EXPIRY",
      label: "TK-PAY-AFTER-EXPIRY",
    });
  });

  it("says Memory is off for a run that used no memory", async () => {
    const off = deriveRun(recordedRun("ticketing"), 99)!;
    await strip({
      view: { ...off, request: { ...off.request, memory: false } },
    });
    expect(screen.getByText("Memory is off")).toBeInTheDocument();
    expect(screen.queryByTestId("ops-strip")).toBeNull();
    expect(screen.getByTestId("memory-state")).toHaveTextContent(
      "Memory OFF, nothing recalled",
    );
  });

  it("says an old record has no log instead of inventing one", async () => {
    await strip({ view: deriveRun(recordedRun("ticketing"), 99) });
    expect(screen.getByText("Older record, no log")).toBeInTheDocument();
    expect(screen.queryAllByTestId("op-glyph")).toHaveLength(0);
  });

  it("says there is no run yet before any run exists", async () => {
    await strip({ view: null });
    expect(screen.getByText("No run yet")).toBeInTheDocument();
  });
});
