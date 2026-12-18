import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { providersHealth } from "../../testing/health";
import { WorldBadge } from "./WorldBadge";

describe("the world badge", () => {
  it("says LIVE, with the model and the memory it runs on, and is not a link", () => {
    render(
      <WorldBadge
        connection="ready"
        health={providersHealth({ gemini: 3 })}
        liveUrl=""
      />,
    );
    const badge = screen.getByRole("img", { name: /^LIVE\. This server runs/ });
    expect(badge).toHaveTextContent("LIVE");
    expect(badge).toHaveAccessibleName(
      /Real model: Gemini · gemini-3.5-flash-lite/,
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says REPLAY on the Pages build and is the way to the live site", () => {
    render(
      <WorldBadge
        connection="static"
        health={null}
        liveUrl="https://live.example/"
      />,
    );
    const link = screen.getByRole("link", {
      name: /^REPLAY\. An offline replay/,
    });
    expect(link).toHaveAttribute("href", "https://live.example/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAccessibleName(/Open the live site\.$/);
    expect(link).toHaveTextContent("REPLAY");
  });

  it("is plain text, not a dead link, when the replay has nowhere to send you", () => {
    render(<WorldBadge connection="static" health={null} liveUrl="" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("img", { name: /^REPLAY\./ })).toHaveTextContent(
      "REPLAY",
    );
  });

  it("says OFFLINE when the backend cannot be reached", () => {
    render(<WorldBadge connection="offline" health={null} liveUrl="" />);
    expect(screen.getByRole("img", { name: /^OFFLINE\./ })).toHaveTextContent(
      "OFFLINE",
    );
  });
});
