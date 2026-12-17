import {
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reducedMotion, stubApi } from "../../testing/labApi";
import { V1_ID, entry, partial, verification } from "../../testing/manifests";
import { Data } from "./Data";

// jsdom renders the 15 progress updates of a verification slowly on a small machine.
configure({ asyncUtilTimeout: 5000 });

beforeEach(() => reducedMotion(true));
afterEach(() => vi.unstubAllGlobals());

const open = () => {
  fireEvent.click(screen.getByRole("button", { name: "Data" }));
  return screen.getByRole("dialog", { name: "Data" });
};
const fact = (dialog: HTMLElement, label: string) =>
  within(dialog).getByText(label).closest("div") as HTMLElement;
const FILES = 15;

describe("the data drawer", () => {
  it("opens a labelled dialog, takes focus, and shows how the benchmark was measured", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={partial()} />);
    const dialog = open();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveFocus();
    expect(fact(dialog, "Git revision")).toHaveTextContent(
      "373616638fb7 · clean tree",
    );
    expect(fact(dialog, "Pre-registration")).toHaveTextContent("4176a2cb4f1e");
    expect(fact(dialog, "Pre-registration")).not.toHaveTextContent(
      "4176a2cb4f1e7",
    );
    expect(fact(dialog, "Temperature")).toHaveTextContent("0.6");
    expect(fact(dialog, "Protocol")).toHaveTextContent("v2");
    expect(fact(dialog, "Seeds")).toHaveTextContent("42, 43, 44");
    expect(fact(dialog, "Models")).toHaveTextContent(
      "openai/gpt-oss-120b (primary), openai/gpt-oss-20b (fallback)",
    );
    expect(within(fact(dialog, "Finished")).getByText("TBD")).toBeVisible();
  });

  it("links every raw record to the file the server serves", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={entry()} />);
    const dialog = open();
    const links = within(dialog).getAllByRole("link");
    expect(links).toHaveLength(FILES);
    expect(
      within(dialog).getByRole("link", { name: "0-off-ticketing.json" }),
    ).toHaveAttribute(
      "href",
      `/api/evidence/${V1_ID}/files/0-off-ticketing.json`,
    );
  });

  it("lists every repetition: Memory OFF, Memory ON and the difference, with TBD where nothing was measured", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={entry()} />);
    const table = within(open()).getByRole("table");
    const body = (name: string) =>
      Array.from(table.querySelectorAll("tbody")).find((tbody) =>
        tbody.textContent?.startsWith(name),
      ) as HTMLElement;
    const failures = within(body("Failures found")).getAllByRole("row");
    expect(failures.map((r) => r.textContent)).toEqual([
      "Failures foundhigher is better",
      "OFF44344" + "3.8",
      "ON23223" + "2.4",
      "Δ−2−1−1−2−1" + "−1.4",
    ]);
    const rounds = within(body("Rounds needed")).getAllByRole("row");
    expect(within(rounds[1]).getAllByText("TBD")).toHaveLength(6);
    expect(within(rounds[2]).getAllByText("TBD")).toHaveLength(3);
  });

  it("closes with Escape and gives focus back to the button that opened it", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={entry()} />);
    const button = screen.getByRole("button", { name: "Data" });
    open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();

    open();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();

    open();
    fireEvent.click(document.querySelector(".drawer-scrim")!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps Tab inside the drawer and makes the page behind it inert", () => {
    stubApi({ evidence: { available: true } });
    const { container } = render(
      <div>
        <Data entry={entry()} />
        <button>Outside</button>
      </div>,
    );
    const dialog = open();
    expect(container.inert).toBe(true);

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>("a[href], button, [tabindex='0']"),
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    expect(first).toBe(screen.getByRole("button", { name: "Close" }));
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.inert).toBe(false);
  });

  it("keeps the reproduce commands inside the drawer and nowhere else", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={entry()} />);
    expect(screen.queryByText("make bench")).toBeNull();
    const dialog = open();
    expect(within(dialog).getByText("make bench")).toBeVisible();
    expect(within(dialog).getByText("make bench-v2")).toBeVisible();
  });

  it("still offers the commands when no benchmark has been published", () => {
    stubApi({ evidence: { available: true } });
    render(<Data entry={null} />);
    const dialog = open();
    expect(within(dialog).getByText("make bench-v2")).toBeVisible();
    expect(
      within(dialog).queryByRole("button", { name: /verify/i }),
    ).toBeNull();
  });
});

describe("verify in the browser", () => {
  it("fetches every raw record, hashes it in the browser and confirms all of them match", async () => {
    const { calls } = stubApi({ evidence: { available: true } });
    render(<Data entry={entry()} />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Verify in browser" }),
    );
    expect(
      await within(dialog).findByText(
        `All ${FILES} records match the manifest`,
      ),
    ).toBeVisible();
    expect(
      within(dialog).getAllByLabelText("Matches the manifest"),
    ).toHaveLength(FILES);
    const fetched = calls.filter((call) => call.url.includes("/files/"));
    expect(fetched).toHaveLength(FILES);
    expect(new Set(fetched.map((call) => call.url)).size).toBe(FILES);
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it("fails clearly, naming the file, when one record was changed after the manifest was written", async () => {
    stubApi({
      evidence: { available: true },
      tamper: { "1-on-ticketing.json": '{"record":"edited"}' },
    });
    render(<Data entry={entry()} />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Verify in browser" }),
    );
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(
      `Verification failed: ${FILES - 1} of ${FILES} records match`,
    );
    expect(
      within(dialog).getAllByLabelText("Matches the manifest"),
    ).toHaveLength(FILES - 1);
    const bad = within(dialog).getByLabelText("Does not match the manifest");
    expect(bad.closest("li")).toHaveTextContent("1-on-ticketing.json");
    expect(bad.closest("li")).toHaveTextContent("Hash differs");
  });

  it("fails a record the server no longer has, instead of skipping it", async () => {
    stubApi({
      evidence: { available: true },
      gone: ["2-off-ticketing.json"],
    });
    render(<Data entry={entry()} />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Verify in browser" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      `${FILES - 1} of ${FILES} records match`,
    );
    expect(
      within(dialog).getByText("2-off-ticketing.json").closest("li"),
    ).toHaveTextContent("Not found");
  });

  it("fails every record when the backend does not answer", async () => {
    stubApi({ evidence: { available: true }, offline: true });
    render(<Data entry={entry()} />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Verify in browser" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      `0 of ${FILES} records match`,
    );
    expect(within(dialog).getAllByText("Could not load")).toHaveLength(FILES);
  });

  it("keeps its result when the drawer is closed and opened again, and does not show it for another benchmark", async () => {
    stubApi({ evidence: { available: true } });
    const { rerender } = render(<Data entry={entry()} />);
    fireEvent.click(
      within(open()).getByRole("button", { name: "Verify in browser" }),
    );
    await screen.findByText(`All ${FILES} records match the manifest`);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(
      within(open()).getByText(`All ${FILES} records match the manifest`),
    ).toBeVisible();

    rerender(<Data entry={partial()} />);
    expect(screen.queryByText(/records match the manifest/)).toBeNull();
  });
});

describe("verify on the server", () => {
  it("shows the server's own result, rules included", async () => {
    stubApi({
      evidence: { available: true },
      verify: { status: 200, body: verification() },
    });
    render(<Data entry={entry()} />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Verify on server" }),
    );
    const result = await within(dialog).findByText(
      `The server's checks pass: ${FILES}/${FILES} records match`,
    );
    expect(result.closest("[role=status]")).not.toBeNull();
    expect(
      within(dialog).getByText(
        "SHA-256 of every raw record against the manifest",
      ),
    ).toBeInTheDocument();
  });

  it("shows a failed server check with the server's message word for word", async () => {
    const body = verification({
      ok: false,
      message: "SHA-256 mismatch for 1-on-ticketing.json",
      files: verification().files.map((file, index) =>
        index === 4 ? { ...file, actual: "0".repeat(64), ok: false } : file,
      ),
    });
    stubApi({ evidence: { available: true }, verify: { status: 200, body } });
    render(<Data entry={entry()} />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Verify on server" }),
    );
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(
      `The server's checks fail: ${FILES - 1}/${FILES} records match`,
    );
    expect(alert).toHaveTextContent("SHA-256 mismatch for 1-on-ticketing.json");
  });

  it("says so when the server cannot check at all", async () => {
    stubApi({
      evidence: { available: true },
      verify: { status: 404, body: { detail: "Benchmark evidence not found" } },
    });
    render(<Data entry={entry()} />);
    const dialog = open();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Verify on server" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Benchmark evidence not found",
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Verify on server" }),
      ).toBeEnabled(),
    );
  });
});
