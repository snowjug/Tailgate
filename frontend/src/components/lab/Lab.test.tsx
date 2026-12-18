import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reducedMotion, stubApi } from "../../testing/labApi";
import {
  analysis,
  available,
  entry,
  invalid,
  partial,
  racing,
  trio,
  unavailable,
  verification,
} from "../../testing/manifests";
import { Lab } from "../Lab";
import LabScreen from "./LabScreen";

beforeEach(() => {
  localStorage.clear();
  reducedMotion(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// The placeholder the owner retired: it must not be in the page, hidden text and tooltips included.
const noTbd = () => expect(document.body).not.toHaveTextContent(/\bTBD\b/);
const chip = (name: RegExp) => screen.getByRole("radio", { name });
const headline = analysis().verdict.headline;

describe("the benchmark picker and the verdict", () => {
  it("shows the server's headline word for word, and one pill per registered metric", async () => {
    stubApi({ evidence: available() });
    render(<LabScreen />);
    expect(await screen.findByText(headline)).toBeVisible();
    const strip = screen.getByRole("list", { name: "Outcome of each metric" });
    const pills = within(strip).getAllByRole("img");
    expect(pills).toHaveLength(7);
    expect(pills[0]).toHaveAccessibleName(
      "Known failure modes discovered: Memory ON was worse",
    );
    expect(pills[3]).toHaveAccessibleName(
      "Valid executable tests: Memory ON was better",
    );
    // A metric that was not compared says how many repetitions finished in each arm, no bars.
    expect(pills[5]).toHaveAccessibleName("Rounds required: not compared");
    expect(
      pills.map((pill) =>
        pill.querySelector(".seg")?.getAttribute("data-tone"),
      ),
    ).toEqual([
      "rose",
      "rose",
      "slate",
      "emerald",
      "slate",
      "muted",
      "emerald",
    ]);
    expect(within(pills[5]).getByText("0 of 5 finished")).toBeVisible();
    expect(within(pills[5]).getByText("3 of 5 finished")).toBeVisible();
    expect(pills[5].querySelectorAll(".seg-bar")).toHaveLength(0);
    expect(pills[0].querySelectorAll(".seg-bar")).toHaveLength(2);
    // Hovering the tile says both arms in full, the median included.
    fireEvent.mouseEnter(pills[5]);
    expect(document.querySelector(".tip")).toHaveTextContent(
      "Rounds required: not compared. Memory OFF 0 of 5 finished, ON 3 of 5 finished, median 3.",
    );
    fireEvent.mouseLeave(pills[5]);
    expect(screen.queryByText(/Incomplete/i)).toBeNull();
    expect(screen.getByRole("img", { name: /^5 pairs/ })).toHaveTextContent(
      "5",
    );
    noTbd();
  });

  it("opens on the newest finished benchmark and lists the newest one first", async () => {
    stubApi({ evidence: racing() });
    render(<LabScreen />);
    await screen.findByText(headline);
    const group = screen.getByRole("radiogroup", { name: "Benchmark" });
    const chips = within(group).getAllByRole("radio");
    expect(chips[0]).toHaveTextContent("v2");
    expect(chips[1]).toHaveTextContent("v1");
    expect(chip(/^v1/)).toHaveAttribute("aria-checked", "true");
    expect(chip(/^v2/)).toHaveAttribute("aria-checked", "false");
  });

  it("lists a Gemini benchmark with the other two, newest first, and opens on it", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    await screen.findByText(headline);
    const group = screen.getByRole("radiogroup", { name: "Benchmark" });
    const chips = within(group).getAllByRole("radio");
    expect(chips.map((node) => node.textContent)).toEqual([
      "v3gemini-3.5-flash-lite",
      "v2gpt-oss-120b",
      "v1gpt-oss-120b",
    ]);
    expect(chips.map((node) => node.getAttribute("aria-checked"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    // The newest is the one on screen: both of its arms finished some repetitions.
    const verdict = screen.getByRole("region", { name: "Verdict" });
    expect(
      within(verdict).getByRole("img", { name: "v3, pre-registered" }),
    ).toBeVisible();
    const rounds = within(verdict).getByRole("img", {
      name: "Rounds required: not compared",
    });
    expect(within(rounds).getAllByText("4 of 5 finished")).toHaveLength(2);

    fireEvent.click(chip(/^v1/));
    expect(
      within(
        screen.getByRole("img", { name: "Rounds required: not compared" }),
      ).getByText("0 of 5 finished"),
    ).toBeVisible();
  });

  it("keeps a finished benchmark on screen while a newer Gemini one is still being measured", async () => {
    const [first, second, third] = trio().benchmarks!;
    stubApi({
      evidence: {
        ...trio(),
        benchmarks: [first, second, { ...third, state: "partial" }],
      },
    });
    render(<LabScreen />);
    await screen.findByText(headline);
    expect(chip(/^v3/)).toHaveAttribute("aria-checked", "false");
    expect(chip(/^v3/)).toHaveAccessibleName(/Incomplete, 5 of 5 pairs/);
    expect(chip(/^v2/)).toHaveAttribute("aria-checked", "true");
  });

  it("says what a Gemini benchmark's repetitions did in words, where both arms finished some and neither has a mean", async () => {
    stubApi({ evidence: trio() });
    render(<LabScreen />);
    await screen.findByText(headline);
    const rounds = screen.getByRole("group", { name: "Rounds" });
    const means = Array.from(rounds.querySelectorAll(".mean-value")).map(
      (node) => node.textContent,
    );
    expect(means).toEqual([
      "4 of 5 finished, median 4.5",
      "4 of 5 finished, median 3",
    ]);
    expect(
      within(rounds).getByRole("img", { name: "Not compared" }),
    ).toBeVisible();
    // The dots of the repetitions that did not finish are drawn; no mean tick and no line.
    expect(rounds.querySelectorAll(".pt-missing")).toHaveLength(2);
    expect(rounds.querySelectorAll(".mean")).toHaveLength(0);
    noTbd();
  });

  it("names the repetitions of an invalid Gemini record by their id, not by the provider", async () => {
    stubApi({
      evidence: {
        ...trio(),
        benchmarks: [
          ...trio().benchmarks!,
          invalid(undefined, "gemini-00000000000000000000000000000bad"),
        ],
      },
    });
    render(<LabScreen />);
    await screen.findByText(headline);
    const bad = chip(/Invalid/);
    expect(bad).toHaveTextContent("00000000");
    expect(bad).not.toHaveTextContent("gemini");
  });

  it("labels a benchmark that is still being measured as incomplete next to its verdict and its chip", async () => {
    stubApi({ evidence: racing() });
    render(<LabScreen />);
    await screen.findByText(headline);
    fireEvent.click(chip(/^v2/));
    const verdict = screen.getByRole("region", { name: "Verdict" });
    expect(within(verdict).getByText("Incomplete")).toBeVisible();
    expect(verdict).toHaveTextContent("3/5");
    expect(
      within(verdict).getByText(analysis(3).verdict.headline),
    ).toBeVisible();
    expect(
      within(verdict).getByRole("img", { name: "v2, pre-registered" }),
    ).toBeVisible();
    // On the chip the word is the ring and n/target; the name carries it for readers.
    expect(chip(/^v2/)).toHaveTextContent("3/5");
    expect(chip(/^v2/)).toHaveAccessibleName(/Incomplete, 3 of 5 pairs/);
    expect(screen.queryByRole("img", { name: /^3 pairs/ })).toBeNull();
  });

  it("moves between benchmarks with the arrow keys, one tab stop for the whole group", async () => {
    stubApi({ evidence: racing() });
    render(<LabScreen />);
    await screen.findByText(headline);
    expect(chip(/^v1/)).toHaveAttribute("tabindex", "0");
    expect(chip(/^v2/)).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(chip(/^v1/), { key: "ArrowLeft" });
    expect(chip(/^v2/)).toHaveAttribute("aria-checked", "true");
    expect(chip(/^v2/)).toHaveFocus();
  });

  it("shows an invalid record as Invalid, with the server's reason, and no numbers", async () => {
    stubApi({ evidence: { ...racing(), benchmarks: [entry(), invalid()] } });
    render(<LabScreen />);
    await screen.findByText(headline);
    const bad = chip(/Invalid/);
    expect(bad).toHaveTextContent("Invalid");
    fireEvent.mouseEnter(bad.parentElement!);
    expect(document.querySelector(".tip")).toHaveTextContent(
      "SHA-256 mismatch for 1-on-ticketing.json",
    );
    fireEvent.click(bad);
    const verdict = screen.getByRole("region", { name: "Verdict" });
    expect(verdict).toHaveTextContent(
      "SHA-256 mismatch for 1-on-ticketing.json",
    );
    expect(screen.queryByText(headline)).toBeNull();
    expect(screen.getByText("Nothing measured yet.")).toBeVisible();
    noTbd();
    expect(screen.queryByRole("group", { name: "Repetition" })).toBeNull();
  });

  it("puts the live pulse on the chip of the benchmark being measured, with the wait in its tooltip", async () => {
    const waiting =
      "waiting 4m24s for Groq quota (15 of 100 daily requests left, 15 kept in reserve)";
    stubApi({ evidence: racing(waiting) });
    render(<LabScreen />);
    await screen.findByText(headline);
    expect(chip(/^v2/)).toHaveAttribute("data-live", "true");
    expect(chip(/^v1/)).toHaveAttribute("data-live", "false");
    fireEvent.mouseEnter(chip(/^v2/).parentElement!);
    const bubble = document.querySelector(".tip");
    expect(bubble).toHaveTextContent(waiting);
    expect(bubble).toHaveTextContent("Being measured right now.");
  });

  it("never turns a scripted or mock record the server sends into numbers", async () => {
    stubApi({ evidence: available({ evidence: "mock-transport" }) });
    render(<LabScreen />);
    expect(await screen.findByRole("radio", { name: /Invalid/ })).toBeVisible();
    expect(screen.queryByText(headline)).toBeNull();
    expect(screen.getByText("Nothing measured yet.")).toBeVisible();
    noTbd();
  });
});

describe("states", () => {
  it("shows a skeleton while the first answer is on its way, with nothing that looks measured", async () => {
    let release: () => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () =>
              resolve({ ok: true, status: 200, json: async () => available() });
          }),
      ),
    );
    const { container } = render(<LabScreen />);
    expect(
      container.querySelector('.lab[data-evidence="loading"]'),
    ).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("Nothing measured yet.")).toBeNull();
    noTbd();
    await act(async () => release());
    expect(await screen.findByText(headline)).toBeVisible();
  });

  it("explains an unreachable backend, shows no number at all, and retries when asked", async () => {
    const api = { evidence: available(), offline: true };
    const { fetchMock } = stubApi(api);
    const { container } = render(<LabScreen />);
    expect(await screen.findByText("Can’t reach the backend")).toBeVisible();
    expect(container.querySelector(".lab")).toHaveAttribute(
      "data-evidence",
      "error",
    );
    expect(screen.getByText("Nothing measured yet.")).toBeVisible();
    expect(
      container.querySelectorAll(".mean-value, .lab-outcome"),
    ).toHaveLength(0);
    noTbd();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    const calls = fetchMock.mock.calls.length;

    api.offline = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(headline)).toBeVisible();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls);
    expect(screen.queryByText("Can’t reach the backend")).toBeNull();
    expect(screen.queryByText("Nothing measured yet.")).toBeNull();
  });

  it("says nothing was measured, with the server's reason, when there are no benchmarks", async () => {
    stubApi({ evidence: unavailable() });
    const { container } = render(<LabScreen />);
    expect(await screen.findByText(/No benchmark yet/)).toHaveTextContent(
      "No validated real-model benchmark is published under results/.",
    );
    expect(container.querySelector(".lab")).toHaveAttribute(
      "data-evidence",
      "unavailable",
    );
    expect(screen.getAllByText("Nothing measured yet.")).toHaveLength(1);
    expect(
      container.querySelectorAll(".mean-value, .lab-outcome"),
    ).toHaveLength(0);
    noTbd();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("keeps the numbers it has when a later check fails, and says so", async () => {
    vi.useFakeTimers();
    const api = { evidence: available(), offline: false };
    stubApi(api);
    render(<LabScreen />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText(headline)).toBeVisible();
    api.offline = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(screen.getByText("Can’t reach the backend")).toBeVisible();
    expect(screen.getByText(headline)).toBeVisible();
  });

  it("checks again every ten seconds, and a benchmark that finishes turns complete by itself", async () => {
    vi.useFakeTimers();
    let evidence = racing();
    const { fetchMock } = stubApi({ evidence: () => evidence });
    render(<LabScreen />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(chip(/^v2/));
    expect(screen.getAllByRole("button", { name: /^Repetition/ })).toHaveLength(
      3,
    );
    const asked = () =>
      fetchMock.mock.calls.filter(([url]) => String(url) === "/api/evidence")
        .length;
    expect(asked()).toBe(1);

    evidence = {
      ...racing(),
      benchmarks: [entry(), { ...partial(5), state: "complete" }],
      running: null,
    };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_999);
    });
    expect(asked()).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(asked()).toBe(2);
    expect(screen.getAllByRole("button", { name: /^Repetition/ })).toHaveLength(
      5,
    );
    expect(chip(/^v2/)).not.toHaveAccessibleName(/Incomplete/);
    expect(chip(/^v2/)).toHaveAttribute("data-live", "false");
    expect(screen.getByRole("img", { name: /^5 pairs/ })).toBeVisible();
  });

  it("has no way to start a benchmark: no buttons for it, no lookup box, nothing stored, only GET requests", async () => {
    const { calls } = stubApi({
      evidence: racing(),
      verify: { status: 200, body: verification() },
    });
    render(<LabScreen />);
    await screen.findByText(headline);
    fireEvent.click(screen.getByRole("button", { name: "Data" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify in browser" }));
    await screen.findByText(/records match the manifest/);
    fireEvent.click(screen.getByRole("button", { name: "Verify on server" }));
    await screen.findByText(/The server's checks pass/);
    expect(
      screen.queryByRole("button", { name: /run .*benchmark/i }),
    ).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(localStorage.length).toBe(0);
    expect(calls.length).toBeGreaterThan(15);
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });
});

describe("the lazy wrapper", () => {
  it("shows the Lab once its code has loaded", async () => {
    stubApi({ evidence: racing() });
    render(<Lab />);
    expect(await screen.findByText(headline)).toBeVisible();
    expect(chip(/^v2/)).toHaveAttribute("data-live", "true");
  });
});
