import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Lab } from "./Lab";
import { formatMetric } from "../metrics";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("evidence gating", () => {
  it("shows TBD rather than fake performance with no model evidence", () => {
    render(<Lab health={null} />);
    expect(screen.getAllByText("TBD")).toHaveLength(14);
    expect(
      screen.getByRole("button", { name: /Run real benchmark/ }),
    ).toBeDisabled();
    expect(formatMetric(null)).toBe("TBD");
    expect(formatMetric({ mean: 1.5, min: 1, max: 2 })).toBe("1.5 [1, 2]");
  });

  it("refuses to show scripted benchmark metrics as model evidence", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: "scripted-fixture",
          source: "scripted",
          status: "completed",
          memory_backend: "scripted",
          summary: {
            off: { known_failure_modes: { mean: 99, min: 99, max: 99 } },
            on: {},
          },
        }),
      }),
    );
    render(<Lab health={null} />);
    fireEvent.change(screen.getByLabelText("Benchmark ID"), {
      target: { value: "scripted-fixture" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Load evidence" }));
    await waitFor(() =>
      expect(
        screen.getByText(/SCRIPTED · not model output/),
      ).toBeInTheDocument(),
    );
    expect(screen.getAllByText("TBD")).toHaveLength(14);
    expect(screen.queryByText("99 [99, 99]")).not.toBeInTheDocument();
  });
});
