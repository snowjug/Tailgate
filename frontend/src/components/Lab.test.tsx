import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  available,
  manifest,
  running,
  unavailable,
} from "../testing/manifests";
import type { Evidence, Health } from "../types";
import { Lab } from "./Lab";

const health: Health = {
  status: "ok",
  real_model_configured: true,
  memory_configured: true,
  models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  quota: {
    limit: 100,
    remaining: 78,
    tokens_per_minute: 8000,
    as_of: 1797443468,
  },
};

interface Api {
  evidence: Evidence | (() => Evidence);
  offline?: boolean;
  records?: Record<string, unknown>;
}

function stubApi(api: Api) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (api.offline) return Promise.reject(new TypeError("Failed to fetch"));
    const reply = (body: unknown, status = 200) =>
      Promise.resolve({ ok: status < 400, status, json: async () => body });
    if (url.endsWith("/api/evidence"))
      return reply(
        typeof api.evidence === "function" ? api.evidence() : api.evidence,
      );
    if (url.endsWith("/api/health")) return reply(health);
    const record = Object.entries(api.records ?? {}).find(([id]) =>
      url.endsWith(`/api/benchmark/${id}`),
    );
    return record
      ? reply(record[1])
      : reply({ detail: "Benchmark not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const cells = () => screen.queryAllByText("TBD", { exact: true });

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Intelligence Lab: evidence gating", () => {
  it("keeps every cell TBD and shows the server's reason while nothing is validated", async () => {
    stubApi({ evidence: unavailable() });
    const { container } = render(<Lab health={health} />);
    expect(
      await screen.findByText(/No validated real-model benchmark/),
    ).toBeVisible();
    expect(container.querySelector(".lab")).toHaveAttribute(
      "data-evidence",
      "unavailable",
    );
    expect(cells()).toHaveLength(14);
    expect(screen.getByText("Awaiting evidence")).toBeVisible();
    expect(screen.queryByText("Measured")).toBeNull();
  });

  it("shows validated numbers with their caption right beside them", async () => {
    stubApi({ evidence: available() });
    const { container } = render(<Lab health={health} />);
    expect(await screen.findByText("Measured")).toBeVisible();
    expect(container.querySelector(".lab")).toHaveAttribute(
      "data-evidence",
      "available",
    );
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");
    const known = rows.find((row) =>
      within(row).queryByText("Known failure modes discovered"),
    );
    expect(known).toHaveTextContent("3.4 [3, 4]");
    expect(known).toHaveTextContent("3.8 [3, 4]");
    // A metric the validated record leaves null stays TBD, never a made-up number.
    expect(cells()).toHaveLength(1);

    const caption = screen
      .getByText(/Measured, not estimated/)
      .closest("figcaption")!;
    expect(caption).toHaveTextContent(
      "openai/gpt-oss-120b (primary), openai/gpt-oss-20b (fallback)",
    );
    expect(caption).toHaveTextContent(
      "100 requests per day, 8,000 tokens per minute",
    );
    expect(caption).toHaveTextContent(
      "5 paired repetitions (1 infrastructure retry recorded)",
    );
    expect(caption).toHaveTextContent("Cells are mean [min, max]");
    expect(caption).toHaveTextContent(
      "Small sample: indicative, not conclusive.",
    );
    expect(caption).toHaveTextContent(
      "A cell that reads TBD has no value in at least one repetition",
    );
    expect(caption).toHaveTextContent(
      "results/groq-0123456789abcdef0123456789abcdef/",
    );
    const protocol = within(caption).getByRole("list", {
      name: "How it was measured",
    });
    expect(protocol).toHaveTextContent(
      "Both arms start from the unmodified baseline plan.",
    );
    expect(protocol).toHaveTextContent(
      "Swarm narration and LLM reflection are off.",
    );
    expect(protocol).toHaveTextContent(
      "differ only in the recalled-lessons section",
    );
  });

  it("never turns a mock or scripted record the server sends into numbers", async () => {
    stubApi({ evidence: available({ evidence: "mock-transport" }) });
    render(<Lab health={health} />);
    expect(
      await screen.findByText(/not validated real-model evidence/),
    ).toBeVisible();
    expect(cells()).toHaveLength(14);
    expect(screen.queryByText("3.4 [3, 4]")).toBeNull();
  });

  it("explains an unreachable backend instead of loading forever", async () => {
    stubApi({ evidence: unavailable(), offline: true });
    const { container } = render(<Lab health={null} />);
    expect(await screen.findByText("Can’t reach the backend")).toBeVisible();
    expect(container.querySelector(".lab")).toHaveAttribute(
      "data-evidence",
      "error",
    );
    expect(cells()).toHaveLength(14);
    expect(
      screen.getByRole("button", { name: /Run real benchmark/ }),
    ).toBeDisabled();
    expect(
      screen.getByText(/Both buttons need the backend, which is offline/),
    ).toBeVisible();
  });
});

describe("Intelligence Lab: a benchmark is running", () => {
  it("shows live progress and passes a rate-limit wait through verbatim as normal", async () => {
    const waiting =
      "waiting 1h2m3s for Groq quota (61 of 100 daily requests left, 15 kept in reserve)";
    stubApi({ evidence: unavailable(running({ waiting })) });
    render(<Lab health={health} />);
    const card = (await screen.findByText("Benchmark running")).closest(
      "section",
    )!;
    expect(card).toHaveTextContent("2 of 5 repetitions measured");
    expect(card).toHaveTextContent("49 model requests so far");
    expect(within(card).getByText(waiting)).toBeVisible();
    expect(card).toHaveTextContent("which is normal on the free tier");
    expect(within(card).queryByRole("alert")).toBeNull();
    const bar = within(card).getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "2");
    expect(bar).toHaveAttribute("aria-valuemax", "5");
    // The table is still honest while the run is in flight.
    expect(cells()).toHaveLength(14);
    expect(
      screen.getByText(/numbers appear here when it finishes/i),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: /Run real benchmark/ }),
    ).toBeDisabled();
    expect(screen.getByText(/already running on this server/)).toBeVisible();
  });

  it("shows a paused benchmark as paused with how to continue", async () => {
    stubApi({ evidence: unavailable(running({ status: "paused" })) });
    render(<Lab health={health} />);
    expect(await screen.findByText("Benchmark paused")).toBeVisible();
    expect(
      screen.getByText(/running the same benchmark command again/),
    ).toBeVisible();
  });

  it("keeps validated numbers on screen while the next benchmark runs", async () => {
    stubApi({ evidence: { ...available(), running: running() } });
    render(<Lab health={health} />);
    expect(await screen.findByText("Benchmark running")).toBeVisible();
    expect(screen.getByText("Measured")).toBeVisible();
  });

  it("checks again every ten seconds while the Lab is open", async () => {
    vi.useFakeTimers();
    let done = 2;
    const fetchMock = stubApi({
      evidence: () => unavailable(running({ pairs_done: done })),
    });
    render(<Lab health={health} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText(/2 of 5 repetitions measured/)).toBeVisible();
    const calls = () =>
      fetchMock.mock.calls.filter(([url]) =>
        String(url).endsWith("/api/evidence"),
      ).length;
    expect(calls()).toBe(1);

    done = 3;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_999);
    });
    expect(calls()).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(calls()).toBe(2);
    expect(screen.getByText(/3 of 5 repetitions measured/)).toBeVisible();
  });
});

describe("Intelligence Lab: quota and the scripted path", () => {
  it("shows the free-tier estimate next to the experiment controls", async () => {
    stubApi({ evidence: unavailable() });
    render(<Lab health={health} />);
    expect(
      await screen.findByText(
        /Groq free tier: about 78 of 100 requests left today/,
      ),
    ).toBeVisible();
    expect(screen.getByText("(estimate)")).toBeVisible();
  });

  it("looks up a recorded scripted run by ID without ever putting its numbers in the table", async () => {
    stubApi({
      evidence: unavailable(),
      records: {
        "scripted-fixture": {
          id: "scripted-fixture",
          source: "scripted",
          status: "completed",
          memory_backend: "scripted",
          summary: {
            off: { known_failure_modes: { mean: 99, min: 99, max: 99 } },
            on: {},
          },
        },
      },
    });
    render(<Lab health={health} />);
    await screen.findByText(/No validated real-model benchmark/);
    fireEvent.change(screen.getByLabelText("Recorded benchmark ID"), {
      target: { value: "scripted-fixture" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load record" }));
    expect(await screen.findByText(/SCRIPTED harness record/)).toBeVisible();
    expect(cells()).toHaveLength(14);
    expect(screen.queryByText("99 [99, 99]")).toBeNull();
  });

  it("does not let a real-model record looked up by ID bypass validation either", async () => {
    stubApi({
      evidence: unavailable(),
      records: { "groq-unchecked": manifest({ id: "groq-unchecked" }) },
    });
    render(<Lab health={health} />);
    await screen.findByText(/No validated real-model benchmark/);
    fireEvent.change(screen.getByLabelText("Recorded benchmark ID"), {
      target: { value: "groq-unchecked" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load record" }));
    expect(
      await screen.findByText(/never a record looked up by ID/),
    ).toBeVisible();
    expect(cells()).toHaveLength(14);
  });
});
