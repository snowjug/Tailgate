import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SCENARIOS } from "../../lib/scenarios";
import { providersHealth } from "../../testing/health";
import type { Connection, Decision, Health } from "../../types";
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
  options: {
    connection?: Connection;
    onRealRecording?: () => void;
    onRetryConnection?: () => void;
  } = {},
) {
  const handlers = {
    onLaunch: vi.fn(),
    onRecorded: vi.fn(),
    onLiveStory: vi.fn(),
  };
  render(
    <Studio
      health={value}
      connection={options.connection ?? (value ? "ready" : "offline")}
      busy={false}
      onRealRecording={options.onRealRecording}
      onRetryConnection={options.onRetryConnection ?? (() => undefined)}
      {...handlers}
    />,
  );
  return handlers;
}

const realModel = () => screen.getByRole("radio", { name: /Real model/ });
const scripted = () => screen.getByRole("radio", { name: "Scripted" });
const mode = (name: "Run" | "Story" | "Recording") =>
  screen.getByRole("radio", { name });
const world = (name: RegExp) => screen.getByRole("radio", { name });
const launch = () => screen.getByRole("button", { name: /Launch/ });
const decisionBox = () => screen.getByLabelText("Decision");
const openSheet = () =>
  fireEvent.click(screen.getByRole("button", { name: /Customize/ }));
const closeSheet = () =>
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
const providerChoice = () =>
  screen.queryByRole("radiogroup", { name: "Real model provider" });

describe("Studio and the free-tier quota", () => {
  it("shows the estimate in the Customize sheet, only when the server knows it", () => {
    renderStudio(health(78));
    openSheet();
    const note = screen.getByText(
      /Groq free tier: about 78 of 100 requests left today/,
    );
    expect(note).toHaveAttribute(
      "title",
      expect.stringMatching(/An estimate from the last Groq response/),
    );
  });

  it("shows no quota indicator before the server has seen a Groq response", () => {
    renderStudio(health(null));
    openSheet();
    expect(screen.queryByText(/Groq free tier/)).toBeNull();
  });

  it("names the model that would run", () => {
    renderStudio(health(78));
    expect(realModel()).toHaveAccessibleName(/gpt-oss-120b/);
  });

  it("flags the owner's reserve while the real model is chosen and 15 or fewer remain", () => {
    renderStudio(health(15));
    expect(realModel()).toBeChecked();
    expect(screen.getByText(/15 left/)).toBeInTheDocument();
    expect(
      screen.getByText(/Only a few model requests are left today/),
    ).toBeInTheDocument();
    expect(launch()).toBeEnabled();
    fireEvent.click(scripted());
    expect(screen.queryByText(/15 left/)).toBeNull();
  });

  it("does not flag a comfortable quota", () => {
    renderStudio(health(16));
    expect(realModel()).toBeChecked();
    expect(screen.queryByText(/16 left/)).toBeNull();
    expect(screen.queryByText(/Only a few model requests/)).toBeNull();
  });
});

describe("Studio launches", () => {
  it("runs a real model by default when the server has a key, and skips the Swarm narration to save requests", () => {
    const { onLaunch } = renderStudio(health(78));
    expect(mode("Run")).toBeChecked();
    expect(realModel()).toBeChecked();
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0] as Decision).toMatchObject({
      provider: "groq",
      swarm: false,
    });
  });

  it("leaves scripted runs on the backend defaults", () => {
    const { onLaunch } = renderStudio(health(78));
    fireEvent.click(scripted());
    fireEvent.click(launch());
    const decision = onLaunch.mock.calls[0][0] as Decision;
    expect(decision.provider).toBe("scripted");
    expect("swarm" in decision).toBe(false);
    expect("initial_plan" in decision).toBe(false);
  });

  it("launches the chosen world with that world's own decision and objectives", () => {
    const { onLaunch } = renderStudio(health(78));
    fireEvent.click(world(/^DevOps/));
    openSheet();
    expect(decisionBox()).toHaveValue(SCENARIOS.devops);
    closeSheet();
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
    openSheet();
    fireEvent.change(decisionBox(), {
      target: { value: "Move all billing to a new provider next week." },
    });
    closeSheet();
    fireEvent.click(world(/^Ticket booking/));
    openSheet();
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

  it("leaves the worlds alone when the mode fixes them, and says what the mode does", () => {
    const { onLiveStory } = renderStudio(health(78));
    fireEvent.click(mode("Story"));
    expect(world(/^DevOps/)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(world(/^DevOps/));
    expect(world(/^E-commerce/)).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByText(/what e-commerce learns, ticket booking recalls/),
    ).toBeInTheDocument();
    fireEvent.click(launch());
    expect(onLiveStory).toHaveBeenCalledTimes(1);
  });

  it("opens the full decision in a sheet that closes again", () => {
    renderStudio(health(78));
    openSheet();
    const sheet = screen.getByRole("dialog", { name: "Customize the run" });
    expect(sheet).toHaveAttribute("open");
    expect(within(sheet).getByLabelText("Success")).toBeInTheDocument();
    expect(within(sheet).getByLabelText("Guardrails")).toBeInTheDocument();
    closeSheet();
    expect(sheet).not.toHaveAttribute("open");
  });
});

describe("Studio with Gemini", () => {
  it("names the provider and its model on the Real model choice, and launches with Gemini", () => {
    const { onLaunch } = renderStudio(providersHealth({ gemini: 12 }));
    expect(realModel()).toHaveAccessibleName(/Gemini · gemini-3\.5-flash-lite/);
    expect(providerChoice()).toBeNull();
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0] as Decision).toMatchObject({
      provider: "gemini",
      swarm: false,
    });
  });

  it("offers a compact choice only when both keys are configured, and defaults to Gemini", () => {
    const { onLaunch } = renderStudio(
      providersHealth({ gemini: 12, groq: 40 }),
    );
    openSheet();
    const choice = providerChoice()!;
    const [first, second] = within(choice).getAllByRole("radio");
    expect([first, second]).toEqual([
      within(choice).getByRole("radio", { name: "Gemini" }),
      within(choice).getByRole("radio", { name: "Groq" }),
    ]);
    expect(first).toBeChecked();
    expect(second).not.toBeChecked();
    expect(realModel()).toHaveAccessibleName(/Gemini · gemini-3\.5-flash-lite/);
    closeSheet();
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0]).toMatchObject({ provider: "gemini" });
  });

  it("launches Groq when Groq is chosen, and names Groq's model on the Real model choice", () => {
    const { onLaunch } = renderStudio(
      providersHealth({ gemini: 12, groq: 40 }),
    );
    fireEvent.click(scripted());
    openSheet();
    fireEvent.click(
      within(providerChoice()!).getByRole("radio", { name: "Groq" }),
    );
    expect(realModel()).toBeChecked();
    expect(realModel()).toHaveAccessibleName(/Groq · gpt-oss-120b/);
    closeSheet();
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0]).toMatchObject({
      provider: "groq",
      swarm: false,
    });
    fireEvent.click(scripted());
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[1][0].provider).toBe("scripted");
  });

  it("shows no provider choice when only Groq has a key, as before", () => {
    renderStudio(providersHealth({ groq: 40 }));
    openSheet();
    expect(providerChoice()).toBeNull();
    expect(realModel()).toHaveAccessibleName(/Groq · gpt-oss-120b/);
  });

  it("explains the missing key in both providers' terms when neither is configured", () => {
    renderStudio(providersHealth({}));
    expect(realModel()).toBeDisabled();
    expect(realModel()).not.toBeChecked();
    expect(realModel().closest("label")).toHaveAttribute(
      "title",
      expect.stringMatching(/GEMINI_API_KEY or GROQ_API_KEY/),
    );
    expect(providerChoice()).toBeNull();
    expect(launch()).toBeEnabled();
  });

  it("shows Gemini's own cap, not a free tier, and does not flag it while there is room", () => {
    renderStudio(providersHealth({ gemini: 12 }));
    openSheet();
    expect(
      screen.getByText(/Gemini daily cap: 388 of 400 requests left/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Groq free tier/)).toBeNull();
    expect(screen.queryByText(/388 left/)).toBeNull();
  });

  it("flags the cap once it is nearly spent", () => {
    renderStudio(providersHealth({ gemini: 392 }));
    expect(screen.getByText(/8 left/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Only a few Gemini requests are left under this app's daily cap/,
      ),
    ).toBeInTheDocument();
    openSheet();
    expect(
      screen.getByText(/Gemini daily cap: 8 of 400 requests left/),
    ).toHaveAttribute(
      "title",
      expect.stringMatching(/The cap this app sets for itself/),
    );
    expect(launch()).toBeEnabled();
  });

  it("shows the quota of the provider that is chosen, not of the other one", () => {
    renderStudio(providersHealth({ gemini: 12, groq: 40 }));
    openSheet();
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
    const { onLiveStory } = renderStudio(
      providersHealth({ gemini: 12, groq: 40 }),
    );
    fireEvent.click(mode("Story"));
    fireEvent.click(scripted());
    fireEvent.click(launch());
    expect(onLiveStory).toHaveBeenLastCalledWith("scripted");
    fireEvent.click(realModel());
    fireEvent.click(launch());
    expect(onLiveStory).toHaveBeenLastCalledWith("gemini");
  });
});

describe("Studio when the backend or the model is missing", () => {
  it("offers the recording while the backend is offline, and a short reason for everything live", () => {
    const onRetryConnection = vi.fn();
    const { onRecorded, onLaunch } = renderStudio(null, { onRetryConnection });
    expect(mode("Recording")).toBeChecked();
    expect(launch()).toBeEnabled();
    fireEvent.click(launch());
    expect(onRecorded).toHaveBeenCalledTimes(1);

    fireEvent.click(mode("Run"));
    expect(launch()).toBeDisabled();
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(
      screen.getByText(/The backend is offline, so live runs are unavailable/),
    ).toBeInTheDocument();
    fireEvent.click(mode("Story"));
    expect(launch()).toBeDisabled();
    expect(onLaunch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetryConnection).toHaveBeenCalledTimes(1);
  });

  it("does not offer a real model the server cannot run", () => {
    renderStudio(health(null, { real_model_configured: false, models: [] }));
    expect(realModel()).toBeDisabled();
    expect(realModel()).not.toBeChecked();
    expect(scripted()).toBeChecked();
    expect(launch()).toBeEnabled();
  });

  it("on the static page, says so, gives every live-only control one reason and keeps the recording", () => {
    const { onRecorded } = renderStudio(null, { connection: "static" });
    expect(mode("Recording")).toBeChecked();
    expect(launch()).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    fireEvent.click(launch());
    expect(onRecorded).toHaveBeenCalledTimes(1);

    fireEvent.click(mode("Run"));
    expect(launch()).toBeDisabled();
    expect(screen.getByText("Static demo")).toBeInTheDocument();
    expect(
      screen.getByText(/This page replays committed records\./),
    ).toBeInTheDocument();

    openSheet();
    const memory = screen.getByRole("switch", { name: "Memory" });
    for (const control of [realModel(), memory]) expect(control).toBeDisabled();
    expect(realModel().closest("label")).toHaveAttribute(
      "title",
      "Live runs need the backend.",
    );
    expect(memory).toHaveAttribute("title", "Live runs need the backend.");
  });
});

describe("Studio recordings", () => {
  it("offers no recorded real run until one has been recorded", () => {
    const { onRecorded } = renderStudio(health(78));
    fireEvent.click(mode("Recording"));
    expect(realModel()).toBeDisabled();
    expect(realModel().closest("label")).toHaveAttribute(
      "title",
      "No real-model run has been recorded.",
    );
    expect(scripted()).toBeChecked();
    fireEvent.click(launch());
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it("offers the recorded real run, says it is not a benchmark, and starts it", () => {
    const onRealRecording = vi.fn();
    const { onRecorded } = renderStudio(health(78), { onRealRecording });
    fireEvent.click(mode("Recording"));
    expect(realModel()).toBeEnabled();
    expect(realModel().closest("label")).toHaveAttribute(
      "title",
      "A saved run of a real model.",
    );
    fireEvent.click(realModel());
    expect(screen.getByText(/One run, not a benchmark/)).toBeInTheDocument();
    fireEvent.click(launch());
    expect(onRealRecording).toHaveBeenCalledTimes(1);
    expect(onRecorded).not.toHaveBeenCalled();
  });
});
