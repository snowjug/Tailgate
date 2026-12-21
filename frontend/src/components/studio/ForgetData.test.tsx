import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannedPatterns } from "../../../scripts/plain-language.mjs";
import { setView } from "../../copy/view";
import { providersHealth } from "../../testing/health";
import type { Health } from "../../types";
import { Studio } from "./Studio";

const BANNED = bannedPatterns(
  readFileSync(resolve(process.cwd(), "../docs/PLAIN_LANGUAGE.md"), "utf8"),
);

const publicHealth = (overrides: Partial<Health> = {}): Health => ({
  ...providersHealth({ gemini: 12 }),
  public_mode: true,
  memory_mode: "per-visitor",
  limits: {
    retention_days: 14,
    visitor_bank_idle_hours: 24,
  } as Health["limits"],
  ...overrides,
});

function renderHome(health: Health | null, onAccessChanged = vi.fn()) {
  render(
    <Studio
      health={health}
      connection={health ? "ready" : "offline"}
      busy={false}
      onRetryConnection={() => undefined}
      liveUrl=""
      onLaunch={() => undefined}
      onLaunchPair={() => undefined}
      onRecorded={() => undefined}
      onLiveStory={() => undefined}
      onAccessChanged={onAccessChanged}
    />,
  );
  return onAccessChanged;
}

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const opener = () => screen.queryByRole("button", { name: "Forget my data" });
const confirm = () => screen.getByRole("button", { name: "Delete my data" });
// The dialog is loaded when it is first asked for.
async function open() {
  fireEvent.click(opener()!);
  return screen.findByRole("dialog", { name: "Forget my data" });
}

beforeEach(() => setView("plain", { remember: false }));
afterEach(() => vi.unstubAllGlobals());

describe("the Forget my data button", () => {
  it("sits beside the line that says how long the site keeps what you wrote", () => {
    renderHome(publicHealth());
    const button = opener();
    expect(button).not.toBeNull();
    expect(button?.closest("p")).toHaveTextContent(
      /Your text is sent to .* kept 14 days\./,
    );
  });

  it("is not offered where it would delete nothing of a visitor's", () => {
    renderHome(publicHealth({ public_mode: false }));
    expect(opener()).toBeNull();
    document.body.innerHTML = "";
    renderHome(publicHealth({ access: { enabled: true, valid: true } }));
    expect(opener()).toBeNull();
    document.body.innerHTML = "";
    renderHome(null);
    expect(opener()).toBeNull();
  });

  it("says first what it deletes and what it does not, in words a stranger knows", async () => {
    renderHome(publicHealth());
    const text = (await open()).textContent ?? "";
    expect(text).toContain("your own notebook");
    expect(text).toContain("the runs you started");
    expect(text).toContain("does not touch the shared notebook");
    expect(text).toContain("cannot be undone");
    expect(
      BANNED.filter(({ re }) => re.test(text)).map(({ term }) => term),
    ).toEqual([]);
  });

  it("keeps the technical names in the Technical view", async () => {
    setView("technical", { remember: false });
    renderHome(publicHealth());
    const text = (await open()).textContent;
    expect(text).toContain("your own bank");
    expect(text).toContain("curated bank");
  });

  it("deletes nothing when you keep it, and asks the server only when you confirm", async () => {
    const fetcher = vi.fn(async () =>
      answer(200, { notebook: "deleted", runs: 2, analyses: 1 }),
    );
    vi.stubGlobal("fetch", fetcher);
    const changed = renderHome(publicHealth());
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(fetcher).not.toHaveBeenCalled();

    await open();
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Done."),
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/visitor/data");
    expect(init.method).toBe("DELETE");
    const done = screen.getByRole("status").textContent ?? "";
    expect(done).toContain("Your notebook was deleted.");
    expect(done).toContain("2 saved runs were deleted.");
    expect(done).toContain("1 case you wrote was deleted.");
    expect(changed).toHaveBeenCalled();
  });

  it("says plainly when there was nothing to delete", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answer(200, { notebook: "none", runs: 0, analyses: 0 }),
      ),
    );
    renderHome(publicHealth());
    await open();
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "There was nothing to delete.",
      ),
    );
  });

  it("tells a notebook that could not be deleted from one that was, and offers another try", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        answer(200, { notebook: "failed", runs: 1, analyses: 0 }),
      )
      .mockResolvedValueOnce(
        answer(200, { notebook: "deleted", runs: 0, analyses: 0 }),
      );
    vi.stubGlobal("fetch", fetcher);
    renderHome(publicHealth());
    await open();
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "could not be deleted just now",
      ),
    );
    expect(screen.getByRole("status")).not.toHaveTextContent("Done.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Your notebook was deleted.",
      ),
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("tells a visitor whose run is still going to wait, in the server's own terms", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answer(409, {
          detail: "One of your runs is still going.",
          code: "run_in_progress",
          retry_after: null,
        }),
      ),
    );
    renderHome(publicHealth());
    await open();
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "One of your runs is still going. Wait for it to finish, then try again.",
      ),
    );
  });

  it("says how long to wait when it was asked for too often", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answer(429, {
          detail: "That is a lot of requests to delete data for one hour.",
          code: "forget_rate_limited",
          retry_after: 1_800,
        }),
      ),
    );
    renderHome(publicHealth());
    await open();
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    const text = screen.getByRole("alert").textContent ?? "";
    expect(text).toMatch(/30 minutes/);
    expect(
      BANNED.filter(({ re }) => re.test(text)).map(({ term }) => term),
    ).toEqual([]);
  });
});
