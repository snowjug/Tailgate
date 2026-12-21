import {
  Bot,
  BrainCircuit,
  Clapperboard,
  Loader,
  Play,
  Radio,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import {
  HOME_LEAD,
  MODE_LABEL,
  MODE_WORDS,
  SHEET,
  START,
  WHO_LABEL,
  WHO_WORDS,
  whatHappens,
  whyNot,
} from "../../copy/home";
import { pairCost } from "../../copy/system";
import { FORGET } from "../../copy/privacy";
import { useView } from "../../copy/view";
import { caseBlock } from "../../lib/cases";
import {
  configuredProviders,
  modelLabel,
  modelsOf,
  providerName,
  quotaOf,
} from "../../lib/providers";
import {
  lowQuota,
  lowQuotaCopy,
  quotaDetail,
  quotaLine,
} from "../../lib/quota";
import {
  DEFAULT_CONSTRAINTS,
  DEFAULT_OBJECTIVES,
  SCENARIOS,
  decisionFor,
} from "../../lib/scenarios";
import type {
  Connection,
  Decision,
  Domain,
  Health,
  Provider,
  RealProvider,
} from "../../types";
import {
  PAIR_COST,
  bankKeptLine,
  memoryCaption,
  pairBlock,
  privacyLine,
  type MemoryChoice,
} from "../../lib/memoryModes";
import { LIVE_URL } from "../../static";
import { useModal } from "../../session/useModal";
import { TourInvite } from "../shell/TourInvite";
import { AccessCode } from "./AccessCode";
import type { Agents } from "./CaseComposer";
import { ChoiceList } from "./ChoiceList";
import { HowItWorks, TrustStrip } from "./Explain";
import { MemoryControl } from "./MemoryControl";
import { Portals, type Gate } from "./Portals";

// The flow of your own case is its own chunk: it is opened by the sixth gate, and the replay
// never opens it. It is fetched as soon as the gate can be chosen, so a keyboard user who arrows
// onto the gate and presses Tab finds the text box there.
const loadCaseFlow = () => import("./CaseFlow");
const CaseFlow = lazy(() =>
  loadCaseFlow().then((module) => ({ default: module.CaseFlow })),
);
// "Forget my data" is opened rarely, so it loads when it is asked for.
const ForgetData = lazy(() =>
  import("./ForgetData").then((module) => ({ default: module.ForgetData })),
);

interface Props {
  health: Health | null;
  connection: Connection;
  busy: boolean;
  // Counts the asks, from a result, to open your own case: each one chooses that gate.
  caseRequest?: number;
  onLaunch: (decision: Decision) => void;
  // "Both": the same decision twice, Memory OFF and Memory ON, side by side.
  onLaunchPair: (decision: Decision) => void;
  onRecorded: () => void;
  // The short recorded example, told in words: one world, from its start to its result.
  onExample?: () => void;
  // Offered only when a run of the real model has been recorded and committed.
  onRealRecording?: () => void;
  // The guided story, played by the scripted agents or by the real provider chosen here.
  onLiveStory: (provider: Provider) => void;
  onRetryConnection: () => void;
  // The owner's access code was saved or cleared: ask the server what it makes of it.
  onAccessChanged?: () => void;
  // A first visit is offered the tour as a line under the headline (Plain view); null once it was
  // taken, declined or left.
  tourInvite?: { onShow: () => void; onDismiss: () => void } | null;
  // Where the live product runs, which the replay points to; tests pass their own.
  liveUrl?: string;
}

// The one reason every live-only control gives on the static page.
const LIVE_ONLY = "Live runs need the backend.";

// What the words of the decision do: they reach the prompts of the Strategist and the Nemesis, so
// they change the plan the agents write. The Verifier never sees them: what can be proved is fixed
// by the world that was picked. Said once, under the field that invites typing.
const DECISION_SCOPE =
  "The wording changes the plan the agents write, not what is proved: the proof runs in the world you picked.";

type Mode = "run" | "story" | "recording";

const MODES: { id: Mode; label: string; icon: typeof Play }[] = [
  { id: "run", label: "Run", icon: Play },
  { id: "story", label: "Story", icon: Radio },
  { id: "recording", label: "Recording", icon: Clapperboard },
];

// What the chosen mode does, in one line and in the vocabulary of the badges it will wear.
function caption(mode: Mode, agents: Agents): string {
  if (mode === "recording")
    return agents === "real"
      ? "A saved run of a real model, replayed. One run, not a benchmark."
      : "A saved run, replayed. Nothing is computed now.";
  if (mode === "story")
    return "Two runs: what e-commerce learns, ticket booking recalls.";
  return agents === "real"
    ? "A real model plays both sides; the Verifier judges."
    : "Scripted agents, labelled. The Verifier is real.";
}

const STORY_WORLDS: Domain[] = ["ecommerce", "ticketing"];

// The way in: one headline, six gates (five worlds and your own case), one launch. Every choice
// that changes who plays is a control at the launch bar; every field of the decision is one tap
// away in the sheet. The Plain view says what the app is first, then offers a situation, a Start
// button and a recorded example; how it runs and who plays wait under Options.
export function Studio({
  health,
  connection,
  busy,
  caseRequest = 0,
  onLaunch,
  onLaunchPair,
  onRecorded,
  onExample,
  onRealRecording,
  onLiveStory,
  onRetryConnection,
  onAccessChanged,
  tourInvite = null,
  liveUrl = LIVE_URL,
}: Props) {
  const ids = useId();
  const viewMode = useView();
  const plain = viewMode === "plain";
  const sheet = useRef<HTMLDialogElement>(null);
  const home = useRef<HTMLDivElement>(null);
  const [domain, setDomain] = useState<Domain>("ecommerce");
  const [decision, setDecision] = useState(SCENARIOS.ecommerce);
  const [objectives, setObjectives] = useState(DEFAULT_OBJECTIVES.ecommerce);
  const [constraints, setConstraints] = useState(
    plain ? SHEET.defaultRules : DEFAULT_CONSTRAINTS,
  );
  // A sentence nobody has touched follows the view; one that was written or edited stays as it is.
  useEffect(() => {
    setConstraints((now) =>
      now === DEFAULT_CONSTRAINTS || now === SHEET.defaultRules
        ? plain
          ? SHEET.defaultRules
          : DEFAULT_CONSTRAINTS
        : now,
    );
  }, [plain]);
  const [chosenMode, setChosenMode] = useState<Mode | null>(null);
  const [chosenAgents, setChosenAgents] = useState<Agents | null>(null);
  const [choice, setChoice] = useState<RealProvider | null>(null);
  const [chosenMemory, setChosenMemory] = useState<MemoryChoice | null>(null);
  // Your own case: the gate is chosen here, the text stays when a world is picked and chosen back.
  const [custom, setCustom] = useState(false);
  const [caseText, setCaseText] = useState("");
  const online = connection === "ready" && health !== null;
  const staticPage = connection === "static";
  const available = configuredProviders(health);
  // "Real model" means the provider chosen here, else the first the server has a key for (Gemini).
  const real: RealProvider | null =
    choice && available.includes(choice) ? choice : (available[0] ?? null);
  const realModels = real ? modelsOf(health, real) : [];
  const realQuota = real ? quotaOf(health, real) : null;
  const modelUnavailable = staticPage || (online && available.length === 0);
  const memoryReady = online && health.memory_configured;

  // With a backend the default is a live run, by a real model when the server has a key; without
  // one the only thing that can play is the recording. While the backend is still being asked,
  // nothing is decided yet.
  const mode: Mode =
    chosenMode ?? (online || connection === "checking" ? "run" : "recording");
  const agents: Agents =
    chosenAgents ??
    (mode === "recording" ? "scripted" : online && real ? "real" : "scripted");
  const realChosen =
    agents === "real" && (mode === "recording" || real !== null);
  const provider: Provider = agents === "real" && real ? real : "scripted";
  const realRecordingReady = Boolean(onRealRecording);

  // Why a live run cannot start now: the kind of reason decides the words of either view.
  const whyKind = !online
    ? connection === "checking"
      ? "checking"
      : staticPage
        ? "static"
        : "offline"
    : agents === "real" && real === null
      ? "no-ai"
      : mode === "story" && !health.memory_configured
        ? "no-memory"
        : null;
  const liveReason = plain
    ? whyKind
      ? whyNot(whyKind).long
      : ""
    : !online
      ? connection === "checking"
        ? "Checking the backend…"
        : staticPage
          ? `This page replays committed records. ${LIVE_ONLY}`
          : "The backend is offline, so live runs are unavailable."
      : agents === "real" && real === null
        ? "The real model is unavailable on this server."
        : mode === "story" && !health.memory_configured
          ? "The story needs a Hindsight key."
          : "";
  const reason = mode === "recording" ? "" : liveReason;
  const reasonShort = !reason
    ? ""
    : plain && whyKind
      ? whyNot(whyKind).short
      : !online
        ? connection === "checking"
          ? "Checking"
          : staticPage
            ? "Static demo"
            : "Offline"
        : agents === "real" && real === null
          ? "No model key"
          : "No memory key";
  const low =
    mode !== "recording" &&
    agents === "real" &&
    real !== null &&
    lowQuota(realQuota);
  const inert = mode !== "run";
  // Your own case is a live run of the Run mode: the replay has no model to read it, and the story
  // and the recording fix their own worlds.
  const customWhy = caseBlock(health, connection);
  const customOn = custom && mode === "run" && customWhy === "";
  const gate: Gate = customOn ? "custom" : domain;
  useEffect(() => {
    if (customWhy === "") void loadCaseFlow();
  }, [customWhy]);
  // A result's "Try your own situation" opens that gate.
  useEffect(() => {
    if (caseRequest > 0 && customWhy === "") setCustom(true);
  }, [caseRequest, customWhy]);

  // Memory is a choice only for a single live run. The story and a recording decide it themselves
  // (both are Memory ON), and without a backend there is nothing to choose.
  const memoryWhy = !online
    ? plain
      ? whyKind
        ? whyNot(whyKind).long
        : ""
      : connection === "checking"
        ? "Checking the backend…"
        : staticPage
          ? LIVE_ONLY
          : "Unavailable while the backend is not reached."
    : !health.memory_configured
      ? plain
        ? "Memory is not set up on this server."
        : "No Hindsight key on this server."
      : "";
  const pairWhy = pairBlock(health, {
    real: provider !== "scripted",
    remaining:
      provider !== "scripted" && realQuota ? realQuota.remaining : null,
  });
  const wanted = chosenMemory ?? (memoryReady ? "on" : "off");
  const memoryChoice: MemoryChoice = !memoryReady
    ? "off"
    : wanted === "both" && pairWhy
      ? "on"
      : wanted;
  const memoryLocked = mode !== "run" || !online;
  const memoryShown: MemoryChoice = mode === "run" ? memoryChoice : "on";
  const memoryCopy = !memoryLocked
    ? memoryWhy
      ? plain
        ? `Memory is off here. ${memoryWhy}`
        : `Memory is off here: ${memoryWhy}`
      : memoryCaption(memoryChoice, health)
    : mode === "story"
      ? plain
        ? "The story always uses Memory: what the flash sale saves, ticket booking looks up."
        : "The story always uses memory: what e-commerce stores, ticket booking recalls."
      : mode === "recording"
        ? plain
          ? "Recorded with Memory on: the second part looks up what the first saved."
          : "Recorded with Memory ON: the second chapter recalls what the first stored."
        : memoryWhy;

  // The sheet is a native modal dialog: focus trap, Escape and the return of focus come with it.
  const [customizing, setCustomizing] = useState(false);
  const [forgetOpen, setForgetOpen] = useState(false);
  useModal(sheet, customizing);

  function chooseDomain(value: Domain) {
    const untouchedDecision = Object.values(SCENARIOS).includes(decision);
    const untouchedObjectives =
      Object.values(DEFAULT_OBJECTIVES).includes(objectives);
    setDomain(value);
    if (untouchedDecision) setDecision(SCENARIOS[value]);
    if (untouchedObjectives) setObjectives(DEFAULT_OBJECTIVES[value]);
  }

  function chooseGate(value: Gate) {
    if (value === "custom") {
      setCustom(true);
      return;
    }
    setCustom(false);
    chooseDomain(value);
  }

  // "Pick a world instead": the button pressed goes away with the case flow, so the chosen world's
  // gate takes the focus.
  function leaveCase() {
    setCustom(false);
    requestAnimationFrame(() =>
      home.current
        ?.querySelector<HTMLElement>(
          '.portals [role="radio"][aria-checked="true"]',
        )
        ?.focus(),
    );
  }

  function launch() {
    if (reason || busy) return;
    if (mode === "recording") {
      if (agents === "real" && onRealRecording) onRealRecording();
      else onRecorded();
    } else if (mode === "story") {
      onLiveStory(provider);
    } else {
      const request = decisionFor(domain, {
        decision,
        objectives,
        constraints,
        provider,
        memory: memoryChoice === "on",
        // Narrating stakeholder consequences costs a model request per failure.
        ...(provider !== "scripted" ? { swarm: false } : {}),
      });
      if (memoryChoice === "both") onLaunchPair(request);
      else onLaunch(request);
    }
  }

  const realTitle = plain
    ? mode === "recording"
      ? realRecordingReady
        ? "A saved run of a real AI."
        : "No run of a real AI has been recorded."
      : staticPage
        ? "Live runs need the server."
        : modelUnavailable
          ? whyNot("no-ai").long
          : "A real AI plays the Planner and the Attacker. To save requests, the Crowd stays quiet when a real AI plays."
    : mode === "recording"
      ? realRecordingReady
        ? "A saved run of a real model."
        : "No real-model run has been recorded."
      : staticPage
        ? LIVE_ONLY
        : modelUnavailable
          ? "No real-model key on this server (GEMINI_API_KEY or GROQ_API_KEY), so nothing can be generated by a model."
          : `${real ? modelLabel(real, realModels.slice(0, 1)) : "A real model"} on the deterministic Verifier. Real-model runs skip the Swarm narration to save ${real === "groq" ? "free-tier " : ""}requests.`;
  const realDisabled =
    mode === "recording" ? !realRecordingReady : modelUnavailable;
  // Where the text goes, said next to Launch on a public server (a recording sends nothing).
  const privacy =
    mode === "recording" || !online
      ? ""
      : privacyLine(health, {
          real: provider !== "scripted",
          memory: mode === "story" || memoryChoice !== "off",
        });
  // A visitor of the public site can have what it keeps of theirs deleted, from the line that says
  // how long it is kept. The owner has nothing of that kind: the owner's data is the server's.
  const canForget =
    online && Boolean(health.public_mode) && health.access?.valid !== true;
  const privacyNote = privacy && (
    <p className="launch-note">
      {privacy}
      {canForget && (
        <>
          {" "}
          <button
            type="button"
            className="link-button"
            onClick={() => setForgetOpen(true)}
          >
            {FORGET.open}
          </button>
        </>
      )}
    </p>
  );

  const memoryControl = (
    <MemoryControl
      name={`${ids}-memory`}
      value={memoryShown}
      reasons={{
        on: memoryWhy,
        both: memoryWhy || pairWhy || undefined,
      }}
      locked={memoryLocked}
      caption={memoryCopy}
      bothCost={
        provider === "gemini"
          ? plain
            ? pairCost("plain")
            : PAIR_COST
          : undefined
      }
      onChange={setChosenMemory}
    />
  );
  const quotaChip = low && realQuota && (
    <span className="chip rose" title={lowQuotaCopy(realQuota).title}>
      <TriangleAlert size={14} aria-hidden="true" />
      {plain
        ? `${Math.round(realQuota.remaining)} AI requests left`
        : `${Math.round(realQuota.remaining)} left`}
      <span className="sr-only">. {lowQuotaCopy(realQuota).speech}</span>
    </span>
  );
  const retry = connection === "offline" && (
    <button type="button" className="link-button" onClick={onRetryConnection}>
      {START.retry}
    </button>
  );

  const plainControls = (
    <>
      <button
        className="launch"
        type="submit"
        data-tour="start"
        disabled={busy || Boolean(reason)}
        aria-describedby={`${ids}-why`}
      >
        {busy ? (
          <Loader size={26} className="spin" aria-hidden="true" />
        ) : (
          <Play size={26} aria-hidden="true" />
        )}
        <span>{busy ? START.running : START.start}</span>
      </button>
      <p className="start-note">{START.startNote}</p>

      <button
        type="button"
        className="example"
        data-tour="example"
        disabled={busy}
        title={START.exampleTitle}
        onClick={onExample ?? onRecorded}
      >
        <Clapperboard size={22} aria-hidden="true" />
        <span>
          <strong>{START.example}</strong>
          <small>{START.exampleNote}</small>
        </span>
      </button>

      {memoryControl}

      <details className="options">
        <summary>
          <span>{START.options}</span>
          <small>{START.optionsHint}</small>
        </summary>
        <ChoiceList
          name={`${ids}-mode`}
          legend={MODE_LABEL}
          value={mode}
          onChange={(value) => setChosenMode(value)}
          choices={MODES.map(({ id, icon }) => ({
            id,
            icon,
            label: MODE_WORDS[id].name,
            does: MODE_WORDS[id].does,
          }))}
        />
        <ChoiceList
          name={`${ids}-agents`}
          legend={WHO_LABEL}
          value={realChosen ? "real" : "scripted"}
          onChange={(value) => setChosenAgents(value)}
          choices={[
            {
              id: "scripted",
              icon: Bot,
              label: WHO_WORDS.scripted.name,
              does: WHO_WORDS.scripted.does,
            },
            {
              id: "real",
              icon: BrainCircuit,
              label:
                staticPage || mode === "recording"
                  ? "A saved run of a real AI"
                  : WHO_WORDS.real.name,
              does: WHO_WORDS.real.does,
              reason: realDisabled ? realTitle : undefined,
            },
          ]}
        />
        <button
          type="button"
          className="customize"
          aria-haspopup="dialog"
          onClick={() => setCustomizing(true)}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          {START.edit}
        </button>
      </details>

      <p className="launch-line" id={`${ids}-why`}>
        {reason ? (
          <span
            className="launch-why"
            data-tone={
              connection === "static" || connection === "checking"
                ? "info"
                : "error"
            }
          >
            {reason}
          </span>
        ) : (
          whatHappens(mode, agents)
        )}
        {quotaChip}
        {retry}
      </p>
      {privacyNote}
      {staticPage && liveUrl && (
        <p className="launch-note replay-note">
          {START.replayNote}{" "}
          <a href={liveUrl} target="_blank" rel="noopener noreferrer">
            {START.openLive}
          </a>{" "}
          {START.replayTail}
        </p>
      )}
    </>
  );

  const technicalControls = (
    <>
      <div className="segmented" role="radiogroup" aria-label="Mode">
        {MODES.map(({ id, label, icon: Icon }) => (
          <label key={id} data-checked={mode === id}>
            <input
              type="radio"
              name={`${ids}-mode`}
              checked={mode === id}
              onChange={() => setChosenMode(id)}
            />
            <Icon size={18} aria-hidden="true" />
            {label}
          </label>
        ))}
      </div>

      <div className="segmented" role="radiogroup" aria-label="Agents">
        <label data-checked={agents === "scripted"}>
          <input
            type="radio"
            name={`${ids}-agents`}
            checked={agents === "scripted"}
            onChange={() => setChosenAgents("scripted")}
          />
          <Bot size={18} aria-hidden="true" />
          Scripted
        </label>
        <label
          data-checked={realChosen}
          data-disabled={realDisabled}
          title={realTitle}
        >
          <input
            type="radio"
            name={`${ids}-agents`}
            checked={realChosen}
            disabled={realDisabled}
            onChange={() => setChosenAgents("real")}
          />
          <BrainCircuit size={18} aria-hidden="true" />
          {staticPage || mode === "recording"
            ? "Recorded real model"
            : "Real model"}
          {online && real && mode !== "recording" && (
            <small className="mono">
              {modelLabel(real, realModels.slice(0, 1))}
            </small>
          )}
        </label>
      </div>

      {memoryControl}

      <button
        className="launch"
        type="submit"
        disabled={busy || Boolean(reason)}
        aria-describedby={`${ids}-why`}
      >
        {busy ? (
          <Loader size={26} className="spin" aria-hidden="true" />
        ) : (
          <Play size={26} aria-hidden="true" />
        )}
        <span>{busy ? "Running" : "Launch"}</span>
      </button>

      <button
        type="button"
        className="customize"
        aria-haspopup="dialog"
        onClick={() => setCustomizing(true)}
      >
        <SlidersHorizontal size={18} aria-hidden="true" />
        Customize
      </button>

      <p className="launch-line" id={`${ids}-why`}>
        {reason ? (
          <span
            className="launch-why"
            data-tone={
              connection === "static" || connection === "checking"
                ? "info"
                : "error"
            }
            title={reason}
          >
            <span aria-hidden="true">{reasonShort}</span>
            <span className="sr-only">{reason}</span>
          </span>
        ) : (
          caption(mode, agents)
        )}
        {quotaChip}
        {retry}
      </p>
      {privacyNote}
      {staticPage && liveUrl && (
        <p className="launch-note replay-note">
          An offline replay of recorded runs.{" "}
          <a href={liveUrl} target="_blank" rel="noopener noreferrer">
            Open the live site
          </a>{" "}
          to run a real model with memory.
        </p>
      )}
    </>
  );

  return (
    <div
      className="home"
      data-testid="studio"
      data-mode={mode}
      data-view={viewMode}
      ref={home}
    >
      <h1 className="hero-title" tabIndex={-1} data-page-title>
        <span>Fail in simulation.</span>
        <span>Win in reality.</span>
      </h1>
      {plain && (
        <div className="home-intro">
          <p className="home-lead">{HOME_LEAD}</p>
          {tourInvite && <TourInvite {...tourInvite} />}
        </div>
      )}

      <Portals
        value={gate}
        onChange={chooseGate}
        disabled={inert}
        customBlocked={customWhy}
        reasonId={`${ids}-case-why`}
        lit={mode === "story" ? STORY_WORLDS : mode === "run" ? [gate] : []}
      />

      {customOn ? (
        <Suspense
          fallback={
            <section
              className="case-composer"
              aria-label={plain ? START.ownCase : "Your own case"}
              aria-busy="true"
            >
              <p className="launch-note" role="status">
                {plain ? START.opening : "Opening your own case…"}
              </p>
            </section>
          }
        >
          <CaseFlow
            health={health}
            text={caseText}
            onText={setCaseText}
            agents={agents}
            onAgents={setChosenAgents}
            real={real}
            realModels={realModels}
            realDisabled={realDisabled}
            realTitle={realTitle}
            busy={busy}
            onStart={(request, pair) =>
              pair ? onLaunchPair(request) : onLaunch(request)
            }
            onPickWorld={leaveCase}
          />
        </Suspense>
      ) : (
        <form
          className="launchbar"
          aria-label={plain ? START.start : "Launch"}
          onSubmit={(event) => {
            event.preventDefault();
            launch();
          }}
        >
          {plain ? plainControls : technicalControls}
        </form>
      )}

      {plain && <HowItWorks />}
      {plain && <TrustStrip />}

      <dialog
        ref={sheet}
        className="sheet"
        aria-label={plain ? SHEET.title : "Customize the run"}
        onClose={() => setCustomizing(false)}
        onClick={(event) => {
          if (event.target === sheet.current) setCustomizing(false);
        }}
      >
        <div className="sheet-head">
          <h2>{plain ? SHEET.title : "Customize"}</h2>
          <button
            className="icon-button"
            onClick={() => setCustomizing(false)}
            aria-label={plain ? SHEET.close : "Close"}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <label className="sheet-field" htmlFor={`${ids}-decision`}>
          {plain ? SHEET.decision : "Decision"}
        </label>
        <textarea
          id={`${ids}-decision`}
          aria-describedby={`${ids}-decision-scope`}
          value={decision}
          minLength={8}
          maxLength={4000}
          required
          rows={4}
          onChange={(event) => setDecision(event.target.value)}
        />
        <p className="sheet-note under-field" id={`${ids}-decision-scope`}>
          {plain ? SHEET.scope : DECISION_SCOPE}
        </p>
        <label className="sheet-field" htmlFor={`${ids}-objectives`}>
          {plain ? SHEET.success : "Success"}
        </label>
        <textarea
          id={`${ids}-objectives`}
          value={objectives}
          maxLength={2000}
          rows={2}
          onChange={(event) => setObjectives(event.target.value)}
        />
        <label className="sheet-field" htmlFor={`${ids}-constraints`}>
          {plain ? SHEET.rules : "Guardrails"}
        </label>
        <textarea
          id={`${ids}-constraints`}
          value={constraints}
          maxLength={2000}
          rows={3}
          onChange={(event) => setConstraints(event.target.value)}
        />
        <div className="sheet-row">
          {online && available.length > 1 && (
            <div
              className="segmented mini"
              role="radiogroup"
              aria-label={plain ? SHEET.provider : "Real model provider"}
              title={
                plain
                  ? SHEET.providerHint
                  : "Which real model runs. Gemini is the default."
              }
            >
              {available.map((name, index) => (
                <label
                  key={name}
                  data-checked={realChosen && real === name}
                  title={
                    plain
                      ? undefined
                      : modelLabel(name, modelsOf(health, name).slice(0, 1))
                  }
                >
                  <input
                    type="radio"
                    name={`${ids}-real`}
                    checked={realChosen && real === name}
                    onChange={() => {
                      setChoice(name);
                      setChosenAgents("real");
                    }}
                  />
                  {plain
                    ? index === 0
                      ? SHEET.main
                      : SHEET.backup
                    : providerName(name)}
                </label>
              ))}
            </div>
          )}
        </div>
        {online && real && realQuota && (
          <p className="sheet-note" title={quotaDetail(realQuota) ?? undefined}>
            {quotaLine(realQuota)}
          </p>
        )}
        {online && health.memory_mode === "per-visitor" && (
          <p className="sheet-note">
            {bankKeptLine(health.limits?.visitor_bank_idle_hours ?? 24)}
          </p>
        )}
        {online && health.access?.enabled && (
          <AccessCode
            valid={health.access.valid}
            onChanged={onAccessChanged ?? (() => undefined)}
          />
        )}
      </dialog>
      {canForget && forgetOpen && (
        <Suspense fallback={null}>
          <ForgetData
            open
            onClose={() => setForgetOpen(false)}
            onDone={onAccessChanged}
          />
        </Suspense>
      )}
    </div>
  );
}
