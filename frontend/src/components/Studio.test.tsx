import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Decision, Health } from "../types";
import { Studio } from "./Studio";

const health = (remaining: number | null): Health => ({
  status: "ok",
  real_model_configured: true,
  memory_configured: true,
  models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  quota:
    remaining === null
      ? null
      : { limit: 100, remaining, tokens_per_minute: 8000, as_of: 1797443468 },
});

function renderStudio(value: Health | null, onLaunch = vi.fn()) {
  render(
    <Studio
      health={value}
      connection={value ? "ready" : "offline"}
      busy={false}
      onLaunch={onLaunch}
      onRecorded={() => undefined}
      onLiveStory={() => undefined}
      onRetryConnection={() => undefined}
    />,
  );
  return onLaunch;
}

const choose = (provider: string) =>
  fireEvent.change(screen.getByLabelText("Reasoning provider"), {
    target: { value: provider },
  });

describe("Studio and the free-tier quota", () => {
  it("shows the estimate next to the provider choice only when the server knows it", () => {
    renderStudio(health(78));
    expect(
      screen.getByText(/Groq free tier: about 78 of 100 requests left today/),
    ).toBeVisible();
    expect(screen.getByText("(estimate)")).toBeVisible();
  });

  it("shows no indicator before the server has seen a Groq response", () => {
    renderStudio(health(null));
    expect(screen.queryByText(/Groq free tier/)).toBeNull();
  });

  it("names the model that would run", () => {
    renderStudio(health(78));
    expect(
      screen.getByRole("option", { name: "Groq · openai/gpt-oss-120b" }),
    ).toBeInTheDocument();
  });

  it("warns about the owner's reserve once the real model is chosen and 15 or fewer remain", () => {
    renderStudio(health(15));
    expect(screen.queryByText(/Only a few model requests/)).toBeNull();
    choose("groq");
    expect(
      screen.getByText("Only a few model requests are left today"),
    ).toBeVisible();
    expect(screen.getByText(/keeps a reserve for the demo/)).toBeVisible();
    expect(screen.getByText(/may stop with a quota message/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Enter the arena" }),
    ).toBeEnabled();
  });

  it("does not warn with a comfortable quota", () => {
    renderStudio(health(16));
    choose("groq");
    expect(screen.queryByText(/Only a few model requests/)).toBeNull();
  });
});

describe("Studio launches", () => {
  it("skips the Swarm narration for real-model runs to save requests, and says so", () => {
    const onLaunch = renderStudio(health(78));
    choose("groq");
    expect(screen.getByText(/skip the Swarm narration/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));
    const decision = onLaunch.mock.calls[0][0] as Decision;
    expect(decision).toMatchObject({ provider: "groq", swarm: false });
  });

  it("leaves scripted runs on the backend defaults", () => {
    const onLaunch = renderStudio(health(78));
    fireEvent.click(screen.getByRole("button", { name: "Enter the arena" }));
    const decision = onLaunch.mock.calls[0][0] as Decision;
    expect(decision.provider).toBe("scripted");
    expect("swarm" in decision).toBe(false);
    expect("initial_plan" in decision).toBe(false);
  });
});
