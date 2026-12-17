import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SCENARIOS } from "../../lib/scenarios";
import { providersHealth } from "../../testing/health";
import type { Decision, Health } from "../../types";
import { Studio } from "./Studio";

const health = (
  remaining: number | null,
  overrides: Partial<Health> = {},
): Health => ({
  status: "ok",
  real_model_configured: true,
  memory_configured: true,
  models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  quota:
    remaining === null
      ? null
      : { limit: 100, remaining, tokens_per_minute: 8000, as_of: 1797443468 },
  ...overrides,
});

function renderStudio(
  value: Health | null,
  onLaunch = vi.fn(),
  onLiveStory = vi.fn(),
) {
  render(
    <Studio
      health={value}
      connection={value ? "ready" : "offline"}
      busy={false}
      onLaunch={onLaunch}
      onRecorded={() => undefined}
      onLiveStory={onLiveStory}
      onRetryConnection={() => undefined}
    />,
  );
  return onLaunch;
}

const realModel = () => screen.getByRole("radio", { name: /Real model/ });
const world = (name: RegExp) => screen.getByRole("radio", { name });
const launch = () => screen.getByRole("button", { name: /Launch/ });
const decisionBox = () => screen.getByLabelText("Decision");

describe("Studio and the free-tier quota", () => {
  it("shows the estimate only when the server knows it", () => {
    renderStudio(health(78));
    expect(
      screen.getByText(/Groq free tier: about 78 of 100 requests left today/),
    ).toBeInTheDocument();
    expect(screen.getByText(/An estimate from the last Groq response/));
  });

  it("shows no quota indicator before the server has seen a Groq response", () => {
    renderStudio(health(null));
    expect(screen.queryByText(/Groq free tier/)).toBeNull();
  });

  it("names the model that would run", () => {
    renderStudio(health(78));
    expect(realModel()).toHaveAccessibleName(/gpt-oss-120b/);
  });

  it("flags the owner's reserve once the real model is chosen and 15 or fewer remain", () => {
    renderStudio(health(15));
    expect(screen.queryByText(/Only a few model requests/)).toBeNull();
    fireEvent.click(realModel());
    expect(screen.getByText(/Only a few model requests are left/)).toBeTruthy();
    expect(screen.getByText(/15 left/)).toBeInTheDocument();
    expect(launch()).toBeEnabled();
  });

  it("does not flag a comfortable quota", () => {
    renderStudio(health(16));
    fireEvent.click(realModel());
    expect(screen.queryByText(/Only a few model requests/)).toBeNull();
  });
});

describe("Studio launches", () => {
  it("skips the Swarm narration for real-model runs to save requests", () => {
    const onLaunch = renderStudio(health(78));
    fireEvent.click(realModel());
    fireEvent.click(launch());
    const decision = onLaunch.mock.calls[0][0] as Decision;
    expect(decision).toMatchObject({ provider: "groq", swarm: false });
  });

  it("leaves scripted runs on the backend defaults", () => {
    const onLaunch = renderStudio(health(78));
    fireEvent.click(launch());
    const decision = onLaunch.mock.calls[0][0] as Decision;
    expect(decision.provider).toBe("scripted");
    expect("swarm" in decision).toBe(false);
    expect("initial_plan" in decision).toBe(false);
  });

  it("launches the chosen world with that world's own decision and objectives", () => {
    const onLaunch = renderStudio(health(78));
    fireEvent.click(world(/^DevOps/));
    expect(decisionBox()).toHaveValue(SCENARIOS.devops);
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0]).toMatchObject({
      domain: "devops",
      decision: SCENARIOS.devops,
      objectives:
        "Keep environments, release records and artifacts consistent.",
    });
  });

  it("keeps a decision the user wrote when the world changes", () => {
    renderStudio(health(78));
    fireEvent.change(decisionBox(), {
      target: { value: "Move all billing to a new provider next week." },
    });
    fireEvent.click(world(/^Ticket booking/));
    expect(decisionBox()).toHaveValue(
      "Move all billing to a new provider next week.",
    );
  });

  it("moves between worlds with the arrow keys and keeps one tab stop", () => {
    renderStudio(health(78));
    const first = world(/^E-commerce/);
    expect(first).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(world(/^Ticket booking/)).toHaveAttribute("aria-checked", "true");
    expect(world(/^Ticket booking/)).toHaveAttribute("tabindex", "0");
    expect(world(/^E-commerce/)).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(world(/^Ticket booking/), { key: "ArrowLeft" });
    fireEvent.keyDown(world(/^E-commerce/), { key: "ArrowLeft" });
    expect(world(/^DevOps/)).toHaveAttribute("aria-checked", "true");
  });
});

describe("Studio with Gemini", () => {
  const providerChoice = () =>
    screen.queryByRole("radiogroup", { name: "Real model provider" });

  it("names the provider and its model on the Real model choice, and launches with Gemini", () => {
    const onLaunch = renderStudio(providersHealth({ gemini: 12 }));
    expect(realModel()).toHaveAccessibleName(/Gemini · gemini-3\.5-flash-lite/);
    expect(providerChoice()).toBeNull();
    fireEvent.click(realModel());
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0] as Decision).toMatchObject({
      provider: "gemini",
      swarm: false,
    });
  });

  it("offers a compact choice only when both keys are configured, and defaults to Gemini", () => {
    const onLaunch = renderStudio(providersHealth({ gemini: 12, groq: 40 }));
    const choice = providerChoice()!;
    const [first, second] = within(choice).getAllByRole("radio");
    expect([first, second]).toEqual([
      within(choice).getByRole("radio", { name: "Gemini" }),
      within(choice).getByRole("radio", { name: "Groq" }),
    ]);
    // Scripted stays the default mode; picking Real model uses Gemini without asking.
    expect(first).not.toBeChecked();
    fireEvent.click(realModel());
    expect(first).toBeChecked();
    expect(second).not.toBeChecked();
    expect(realModel()).toHaveAccessibleName(/Gemini · gemini-3\.5-flash-lite/);
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0]).toMatchObject({ provider: "gemini" });
  });

  it("launches Groq when Groq is chosen, and names Groq's model on the Real model choice", () => {
    const onLaunch = renderStudio(providersHealth({ gemini: 12, groq: 40 }));
    const choice = providerChoice()!;
    fireEvent.click(within(choice).getByRole("radio", { name: "Groq" }));
    expect(realModel()).toBeChecked();
    expect(realModel()).toHaveAccessibleName(/Groq · gpt-oss-120b/);
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0]).toMatchObject({
      provider: "groq",
      swarm: false,
    });
    fireEvent.click(screen.getByRole("radio", { name: /Scripted/ }));
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[1][0].provider).toBe("scripted");
  });

  it("shows no provider choice when only Groq has a key, as before", () => {
    renderStudio(providersHealth({ groq: 40 }));
    expect(providerChoice()).toBeNull();
    expect(realModel()).toHaveAccessibleName(/Groq · gpt-oss-120b/);
  });

  it("explains the missing key in both providers' terms when neither is configured", () => {
    renderStudio(providersHealth({}));
    expect(realModel()).toBeDisabled();
    expect(realModel().closest("label")).toHaveAttribute(
      "title",
      expect.stringMatching(/GEMINI_API_KEY or GROQ_API_KEY/),
    );
    expect(providerChoice()).toBeNull();
  });

  it("shows Gemini's own cap, not a free tier, and flags it only when it is nearly spent", () => {
    renderStudio(providersHealth({ gemini: 392 }));
    expect(
      screen.getByText(/Gemini daily cap: 8 of 400 requests left/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The cap this app sets for itself/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Groq free tier/)).toBeNull();
    expect(screen.queryByText(/8 left/)).toBeNull();
    fireEvent.click(realModel());
    expect(screen.getByText(/8 left/)).toBeInTheDocument();
    expect(
      screen.getByText(/left under this app's daily cap/),
    ).toBeInTheDocument();
    expect(launch()).toBeEnabled();
  });

  it("shows the quota of the provider that is chosen, not of the other one", () => {
    renderStudio(providersHealth({ gemini: 12, groq: 40 }));
    expect(
      screen.getByText(/Gemini daily cap: 388 of 400 requests left/),
    ).toBeInTheDocument();
    fireEvent.click(
      within(providerChoice()!).getByRole("radio", { name: "Groq" }),
    );
    expect(
      screen.getByText(/Groq free tier: about 40 of 100 requests left today/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Gemini daily cap/)).toBeNull();
  });

  it("plays the guided story with the provider that is chosen, and with the scripted agents otherwise", () => {
    const onLiveStory = vi.fn();
    renderStudio(
      providersHealth({ gemini: 12, groq: 40 }),
      vi.fn(),
      onLiveStory,
    );
    const story = screen.getByRole("button", { name: "Live story" });
    fireEvent.click(story);
    expect(onLiveStory).toHaveBeenLastCalledWith("scripted");
    expect(story).toHaveAttribute(
      "title",
      "Run both stories on this backend with real Hindsight memory.",
    );
    fireEvent.click(realModel());
    expect(story).toHaveAttribute(
      "title",
      expect.stringMatching(
        /The agents are Gemini · gemini-3\.5-flash-lite\.$/,
      ),
    );
    fireEvent.click(story);
    expect(onLiveStory).toHaveBeenLastCalledWith("gemini");
  });
});

describe("Studio when the backend or the model is missing", () => {
  it("disables the launch with a short reason while the recorded demo stays available", () => {
    renderStudio(null);
    expect(launch()).toBeDisabled();
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recorded demo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Live story" })).toBeDisabled();
  });

  it("does not offer a real model the server cannot run", () => {
    renderStudio(health(null, { real_model_configured: false, models: [] }));
    expect(realModel()).toBeDisabled();
    expect(realModel()).not.toBeChecked();
    expect(launch()).toBeEnabled();
  });

  it("on the static page, says so, gives every live-only control one reason and keeps the recorded demo", () => {
    render(
      <Studio
        health={null}
        connection="static"
        busy={false}
        onLaunch={vi.fn()}
        onRecorded={() => undefined}
        onLiveStory={() => undefined}
        onRetryConnection={() => undefined}
      />,
    );
    expect(launch()).toBeDisabled();
    expect(screen.getByText("Static demo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recorded demo" })).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Retry connection" }),
    ).toBeNull();

    const memory = screen.getByRole("switch", { name: "Memory" });
    const story = screen.getByRole("button", { name: "Live story" });
    for (const control of [realModel(), memory, story])
      expect(control).toBeDisabled();
    expect(realModel().closest("label")).toHaveAttribute(
      "title",
      "Live runs need the backend.",
    );
    expect(memory).toHaveAttribute("title", "Live runs need the backend.");
    expect(story).toHaveAttribute("title", "Live runs need the backend.");

    // One honest chip instead of three greyed-out ones.
    const glance = screen.getByRole("list", { name: "System" });
    expect(within(glance).getAllByRole("listitem")).toHaveLength(1);
    expect(within(glance).getByText("Static page")).toBeInTheDocument();
    expect(within(glance).queryByText("Backend")).toBeNull();
  });
});

describe("Studio recordings", () => {
  const renderWith = (onRealRecording?: () => void) =>
    render(
      <Studio
        health={health(78)}
        connection="ready"
        busy={false}
        onLaunch={vi.fn()}
        onRecorded={() => undefined}
        onRealRecording={onRealRecording}
        onLiveStory={() => undefined}
        onRetryConnection={() => undefined}
      />,
    );

  it("offers no real run until one has been recorded", () => {
    renderWith();
    expect(screen.queryByRole("button", { name: "Real run" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Recorded demo" }),
    ).toBeInTheDocument();
  });

  it("offers the recorded real run, says it is not a benchmark, and starts it", () => {
    const onRealRecording = vi.fn();
    renderWith(onRealRecording);
    const button = screen.getByRole("button", { name: "Real run" });
    expect(button).toHaveAttribute(
      "title",
      expect.stringMatching(/not a benchmark/),
    );
    fireEvent.click(button);
    expect(onRealRecording).toHaveBeenCalledTimes(1);
  });
});
