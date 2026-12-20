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
    onAccessChanged?: () => void;
    liveUrl?: string;
  } = {},
) {
  const handlers = {
    onLaunch: vi.fn(),
    onLaunchPair: vi.fn(),
    onRecorded: vi.fn(),
    onLiveStory: vi.fn(),
  };
  const view = render(
    <Studio
      health={value}
      connection={options.connection ?? (value ? "ready" : "offline")}
      busy={false}
      onRealRecording={options.onRealRecording}
      onRetryConnection={options.onRetryConnection ?? (() => undefined)}
      onAccessChanged={options.onAccessChanged}
      liveUrl={options.liveUrl ?? ""}
      {...handlers}
    />,
  );
  return { ...handlers, unmount: view.unmount };
}

const realModel = () => screen.getByRole("radio", { name: /real model/i });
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
const memoryGroup = () => screen.getByRole("radiogroup", { name: "Memory" });
const memoryChoice = (name: "Off" | "On" | "Both") =>
  within(memoryGroup()).getByRole("radio", { name: new RegExp(`^${name}\\b`) });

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
    expect(world(/^Logistics/)).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(world(/^Logistics/), { key: "ArrowLeft" });
    expect(world(/^Banking/)).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(world(/^Banking/), { key: "ArrowLeft" });
    expect(world(/^DevOps/)).toHaveAttribute("aria-checked", "true");
  });

  it("offers five worlds of five tests each, and says what each is called", () => {
    renderStudio(health(78));
    const names = [
      [/^E-commerce, Operation Flash Sale, 3 tests/, "ecommerce"],
      [/^Ticket booking, The reservation dilemma, 5 tests/, "ticketing"],
      [/^DevOps, The release gauntlet, 5 tests/, "devops"],
      [/^Banking, The midnight settlement, 5 tests/, "banking"],
      [/^Logistics, The last pallet, 5 tests/, "logistics"],
    ] as const;
    for (const [name, id] of names)
      expect(world(name)).toHaveAttribute("data-world", id);
    expect(world(/^Banking/).querySelector("svg")).not.toBeNull();
    expect(world(/^Logistics/).querySelector("svg")).not.toBeNull();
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

  it("says under the Decision what the wording changes and what it does not", () => {
    renderStudio(health(78));
    openSheet();
    const sheet = screen.getByRole("dialog", { name: "Customize the run" });
    const line = within(sheet).getByText(
      "The wording changes the plan the agents write, not what is proved: the proof runs in the world you picked.",
    );
    expect(decisionBox()).toHaveAccessibleDescription(line.textContent ?? "");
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
    expect(screen.queryByRole("switch")).toBeNull();
    expect(realModel()).toBeDisabled();
    expect(realModel().closest("label")).toHaveAttribute(
      "title",
      "Live runs need the backend.",
    );
    const memory = memoryGroup();
    for (const radio of within(memory).getAllByRole("radio"))
      expect(radio).toBeDisabled();
    expect(
      within(memory).getByRole("radio", { name: "On" }).closest("label"),
    ).toHaveAttribute("title", "Live runs need the backend.");
    expect(
      screen.getByText("Live runs need the backend.", { selector: "p" }),
    ).toBeInTheDocument();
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

describe("Studio says which world it is in", () => {
  it("calls a live run's agents Real model and a recording's Recorded real model", () => {
    renderStudio(health(78), { onRealRecording: () => undefined });
    expect(mode("Run")).toBeChecked();
    expect(realModel()).toHaveAccessibleName(/^Real model/);
    fireEvent.click(mode("Recording"));
    expect(realModel()).toHaveAccessibleName("Recorded real model");
    fireEvent.click(mode("Run"));
    expect(realModel()).toHaveAccessibleName(/^Real model/);
  });

  it("calls them Recorded real model on the replay, which points to the live site", () => {
    renderStudio(null, {
      connection: "static",
      onRealRecording: () => undefined,
      liveUrl: "https://live.example/",
    });
    expect(realModel()).toHaveAccessibleName("Recorded real model");
    const link = screen.getByRole("link", { name: "Open the live site" });
    expect(link).toHaveAttribute("href", "https://live.example/");
    expect(link.closest("p")).toHaveTextContent(
      "An offline replay of recorded runs. Open the live site to run a real model with memory.",
    );
  });

  it("says nothing about a live site when it is the live site, or has none to point to", () => {
    renderStudio(health(78), { liveUrl: "https://live.example/" });
    expect(
      screen.queryByRole("link", { name: "Open the live site" }),
    ).toBeNull();
    renderStudio(null, { connection: "static", liveUrl: "" });
    expect(
      screen.queryByRole("link", { name: "Open the live site" }),
    ).toBeNull();
  });
});

describe("Studio on a public server", () => {
  it("says next to Launch where the text goes, by what is about to run", () => {
    renderStudio(publicHealth());
    // A real run with Memory ON is the default: the text goes to Gemini and Hindsight.
    expect(
      screen.getByText(
        "Your text is sent to Google Gemini and Hindsight and kept 14 days.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(memoryChoice("Off"));
    expect(
      screen.getByText("Your text is sent to Google Gemini and kept 14 days."),
    ).toBeInTheDocument();
    fireEvent.click(scripted());
    expect(
      screen.getByText("Your text stays on this server and is kept 14 days."),
    ).toBeInTheDocument();
    fireEvent.click(memoryChoice("On"));
    expect(
      screen.getByText("Your text is sent to Hindsight and kept 14 days."),
    ).toBeInTheDocument();
    fireEvent.click(mode("Recording"));
    expect(screen.queryByText(/Your text/)).toBeNull();
  });

  it("says nothing of the kind on a server that is not public", () => {
    renderStudio(providersHealth({ gemini: 12 }));
    expect(screen.queryByText(/Your text/)).toBeNull();
  });

  it("states which memory a Memory ON run reads, in each mode", () => {
    const wording: [Health["memory_mode"], RegExp][] = [
      [
        "per-visitor",
        /\(curated, read-only, plus your own\) and stores new ones the Verifier proved in your own bank/,
      ],
      [
        "curated-readonly",
        /curated verified lessons \(read-only\) before round 1\. Nothing you run is stored/,
      ],
      [
        "curated-write",
        /^Recalls verified lessons before round 1 and stores new ones the Verifier proved\.$/,
      ],
    ];
    for (const [memoryMode, words] of wording) {
      const { unmount } = renderStudio(
        publicHealth({ memory_mode: memoryMode }),
      );
      expect(screen.getByText(words)).toBeInTheDocument();
      fireEvent.click(memoryChoice("Off"));
      expect(screen.queryByText(words)).toBeNull();
      expect(
        screen.getByText(
          "Starts blank. Nothing is recalled and nothing is stored.",
        ),
      ).toBeInTheDocument();
      unmount();
    }
  });

  it("offers the access code only where the server has one, keeps it here and sends nothing else", () => {
    window.localStorage.clear();
    const onAccessChanged = vi.fn();
    const { unmount } = renderStudio(
      publicHealth({ access: { enabled: false, valid: false } }),
    );
    openSheet();
    expect(screen.queryByLabelText("Have an access code?")).toBeNull();
    unmount();

    renderStudio(publicHealth({ access: { enabled: true, valid: false } }), {
      onAccessChanged,
    });
    openSheet();
    const field = screen.getByLabelText("Have an access code?");
    expect(field).toHaveAttribute("type", "password");
    expect(
      screen.getByText("Only the site's owner has one."),
    ).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "  s3cret  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(window.localStorage.getItem("tailgate.access")).toBe("s3cret");
    expect(onAccessChanged).toHaveBeenCalledTimes(1);
    expect(field).toHaveValue("");
    expect(
      screen.getByText("That code did not match this server's."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.localStorage.getItem("tailgate.access")).toBeNull();
    expect(onAccessChanged).toHaveBeenCalledTimes(2);
    window.localStorage.clear();
  });

  it("tells the owner the code was accepted", () => {
    window.localStorage.setItem("tailgate.access", "s3cret");
    renderStudio(publicHealth({ access: { enabled: true, valid: true } }));
    openSheet();
    expect(
      screen.getByText("Accepted. Your runs are not limited per visitor."),
    ).toBeInTheDocument();
    window.localStorage.clear();
  });
});

describe("Studio: Memory Off, On or Both", () => {
  it("is on the launch bar, On by default, and the line under it says what the choice does", () => {
    renderStudio(health(78));
    const labels = within(memoryGroup())
      .getAllByRole("radio")
      .map((radio) => radio.closest("label")?.textContent);
    expect(labels).toEqual(["Off", "On", "Both"]);
    expect(memoryChoice("On")).toBeChecked();
    expect(
      screen.getByText(
        "Recalls verified lessons before round 1 and stores new ones the Verifier proved.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(memoryChoice("Off"));
    expect(memoryChoice("Off")).toBeChecked();
    expect(
      screen.getByText(
        "Starts blank. Nothing is recalled and nothing is stored.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(memoryChoice("Both"));
    expect(
      screen.getByText(
        /The same decision twice, Memory OFF and ON, side by side\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/One pair of runs, not a benchmark\./),
    ).toBeInTheDocument();
  });

  it("is no longer a switch hidden in Customize", () => {
    renderStudio(health(78));
    openSheet();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(
      within(
        screen.getByRole("dialog", { name: "Customize the run" }),
      ).queryByText(/^Memory$/),
    ).toBeNull();
  });

  it("launches one run with the memory flag the choice means, and a pair for Both", () => {
    const { onLaunch, onLaunchPair } = renderStudio(health(78));
    fireEvent.click(launch());
    expect(onLaunch.mock.calls.at(-1)?.[0]).toMatchObject({ memory: true });
    fireEvent.click(memoryChoice("Off"));
    fireEvent.click(launch());
    expect(onLaunch.mock.calls.at(-1)?.[0]).toMatchObject({ memory: false });
    expect(onLaunch).toHaveBeenCalledTimes(2);
    expect(onLaunchPair).not.toHaveBeenCalled();

    fireEvent.click(memoryChoice("Both"));
    fireEvent.click(launch());
    expect(onLaunch).toHaveBeenCalledTimes(2);
    expect(onLaunchPair).toHaveBeenCalledTimes(1);
    expect(onLaunchPair.mock.calls[0][0] as Decision).toMatchObject({
      provider: "groq",
      swarm: false,
      domain: "ecommerce",
    });
  });

  it("shows the cost of a pair of Gemini runs on the Both option, before launching it", () => {
    renderStudio(providersHealth({ gemini: 12 }));
    expect(memoryChoice("Both")).toHaveAccessibleName(
      "Both about 10–20 requests",
    );
    expect(memoryChoice("Off")).toHaveAccessibleName("Off");
    fireEvent.click(scripted());
    expect(memoryChoice("Both")).toHaveAccessibleName("Both");
  });

  it("disables Both, with the reason, when the remaining quota cannot cover two runs", () => {
    renderStudio(providersHealth({ gemini: 385 }));
    expect(memoryChoice("Both")).toBeDisabled();
    expect(memoryChoice("Both").closest("label")).toHaveAttribute(
      "title",
      "The real-model budget cannot cover two runs now: 15 requests are left and a pair needs about 20.",
    );
    expect(memoryChoice("On")).toBeEnabled();
    fireEvent.click(scripted());
    expect(memoryChoice("Both")).toBeEnabled();
  });

  it("keeps the owner's reserve out of what a visitor's pair may spend", () => {
    const server = (used: number) =>
      publicHealth({
        ...providersHealth({ gemini: used }),
        limits: {
          real_run_requests: 10,
          real_reserve_requests: 100,
          retention_days: 14,
          visitor_bank_idle_hours: 24,
        } as Health["limits"],
      });
    const { unmount } = renderStudio(server(290));
    expect(memoryChoice("Both")).toBeDisabled();
    expect(memoryChoice("Both").closest("label")).toHaveAttribute(
      "title",
      "The real-model budget cannot cover two runs now: 110 requests are left and a pair needs about 20, with 100 kept for the owner.",
    );
    unmount();
    renderStudio(server(270));
    expect(memoryChoice("Both")).toBeEnabled();
  });

  it("disables Both when the visitor has fewer than two runs left, and says when a slot opens", () => {
    renderStudio(
      publicHealth({
        visitor: {
          real: { hour_left: 0, hour_next: 1500, day_left: 6, day_next: null },
          scripted: { hour_left: 30, hour_next: null },
        },
      }),
    );
    expect(memoryChoice("Both")).toBeDisabled();
    expect(memoryChoice("Both").closest("label")).toHaveAttribute(
      "title",
      "Both needs two runs and you have 0 left this hour. The next slot opens in about 25 minutes.",
    );
    fireEvent.click(scripted());
    expect(memoryChoice("Both")).toBeEnabled();
  });

  it("is Off, with the reason, when the server has no memory", () => {
    const { onLaunch } = renderStudio(
      health(78, { memory_configured: false, memory_mode: "off" }),
    );
    expect(memoryChoice("Off")).toBeChecked();
    expect(memoryChoice("On")).toBeDisabled();
    expect(memoryChoice("Both")).toBeDisabled();
    expect(
      screen.getByText("Memory is off here: No Hindsight key on this server."),
    ).toBeInTheDocument();
    fireEvent.click(launch());
    expect(onLaunch.mock.calls[0][0]).toMatchObject({ memory: false });
  });

  it("only shows the state when the mode decides memory itself", () => {
    renderStudio(health(78));
    fireEvent.click(memoryChoice("Off"));
    fireEvent.click(mode("Story"));
    for (const radio of within(memoryGroup()).getAllByRole("radio"))
      expect(radio).toBeDisabled();
    expect(memoryChoice("On")).toBeChecked();
    expect(
      screen.getByText(
        "The story always uses memory: what e-commerce stores, ticket booking recalls.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(mode("Recording"));
    expect(memoryChoice("On")).toBeChecked();
    expect(
      screen.getByText(
        "Recorded with Memory ON: the second chapter recalls what the first stored.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(mode("Run"));
    expect(memoryChoice("Off")).toBeChecked();
    expect(memoryChoice("Off")).toBeEnabled();
  });
});
