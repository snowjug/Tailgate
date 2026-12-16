import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { recordedRun } from "../replay";
import { Vault } from "./Vault";

it("links only shared catalog failure classes, not every historical lesson", () => {
  const { container } = render(<Vault run={recordedRun("ticketing")} replay />);
  expect(container.querySelectorAll(".memory-card")).toHaveLength(3);
  expect(container.querySelectorAll(".transfer-link")).toHaveLength(2);
  const capacity = screen
    .getByRole("heading", {
      name: "Bound demand admission to sustainable processing capacity.",
    })
    .closest("article");
  expect(capacity?.querySelector(".transfer-link")).toBeNull();
  expect(
    screen.getByText(/scripted memory fixture, not a live Hindsight query/),
  ).toBeInTheDocument();
});
