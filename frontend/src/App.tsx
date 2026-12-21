import {
  BrainCircuit,
  Clapperboard,
  CircleHelp,
  Presentation,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useState, lazy, Suspense } from "react";
import { api } from "./api";
import { type ArenaMode } from "./components/ArenaScreen";
import { Badge } from "./components/Badge";
import { Lab } from "./components/Lab";
import { RunProblems } from "./components/RunProblems";
import { ScreenLoading } from "./components/ScreenLoading";
import { Dock } from "./components/shell/Dock";
import { Lamps } from "./components/shell/Lamps";
import { Palette, type Command } from "./components/shell/Palette";
import { Rail } from "./components/shell/Rail";
import { markTourDone, tourDone } from "./components/shell/tourState";
import { WorldBadge } from "./components/shell/WorldBadge";
import { Backdrop } from "./components/shell/Backdrop";
import { StatusBar } from "./components/StatusBar";
import { Studio } from "./components/studio/Studio";
import { SANDBOX, TOUR_COPY, placeWords, shellWords } from "./copy/ui";
import { useView } from "./copy/view";
import { focusStep } from "./lib/focusStep";
import type { StepTarget } from "./lib/memoryOps";
import { PLACES } from "./lib/places";
import { configuredProviders } from "./lib/providers";
import { provenancesOf, realDetail } from "./lib/provenance";
import { decisionFor } from "./lib/scenarios";
import { viewTransition } from "./lib/transition";
import { hasRealRecording } from "./recordings";
import { STATIC } from "./static";
import { usePresenter } from "./session/usePresenter";
import { usePrefersReducedMotion } from "./session/usePrefersReducedMotion";
import { useRunSession } from "./session/useRunSession";
import type { Connection, Decision, Health, Provider, Screen } from "./types";

// The Vault and its constellation load when the place is opened, and so do the Arena and the Results:
// the first screen is the Home, which needs none of them.
const Vault = lazy(() =>
  import("./components/Vault").then((module) => ({ default: module.Vault })),
);
const ArenaScreen = lazy(() =>
  import("./components/ArenaScreen").then((module) => ({
    default: module.ArenaScreen,
  })),
);
const Battle = lazy(() =>
  import("./components/Battle").then((module) => ({ default: module.Battle })),
);
// The first-visit tour is shown once, after the page has drawn.
const Tour = lazy(() =>
  import("./components/shell/Tour").then((module) => ({
    default: module.Tour,
  })),
);

export default function App() {
  const [screen, setScreen] = useState<Screen>("studio");
  const [arenaMode, setArenaMode] = useState<ArenaMode>("scene");
  const [palette, setPalette] = useState(false);
  const [tour, setTour] = useState(false);
  // Counts the visitor's asks to open "Your own case" from a result; the Home answers each one.
  const [caseRequest, setCaseRequest] = useState(0);
  const [health, setHealth] = useState<Health | null>(null);
  const [connection, setConnection] = useState<Connection>(
    STATIC ? "static" : "checking",
  );
  const view = useView();
  const shell = shellWords(view);
  const sandbox = SANDBOX[view];
  const run = useRunSession();
  const reduced = usePrefersReducedMotion();
  const current = placeWords(view, screen);
  const { session, view: runView, chapter } = run;

  const checkHealth = useCallback(() => {
    if (STATIC) {
      setHealth(null);
      setConnection("static");
      return;
    }
    setConnection("checking");
    api
      .health()
      .then((data) => {
        setHealth(data);
        setConnection("ready");
      })
      .catch(() => {
        setHealth(null);
        setConnection("offline");
      });
  }, []);
  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    document.title = `${current.name} · Tailgate`;
  }, [current.name]);

  // A first visit to the Home offers the tour once, as a line under the headline: it opens only when
  // asked for, it is remembered whichever way it ends, and leaving the Home counts as leaving it.
  const [invite, setInvite] = useState(() => !tourDone());
  useEffect(() => {
    if (invite && screen !== "studio") {
      setInvite(false);
      markTourDone();
    }
  }, [invite, screen]);
  const closeTour = useCallback(() => {
    setTour(false);
    setInvite(false);
    markTourDone();
  }, []);
  const showTour = useCallback(() => {
    setInvite(false);
    setTour(true);
  }, []);
  const declineTour = useCallback(() => {
    setInvite(false);
    markTourDone();
  }, []);

  // A provider's quota estimate refills over time, so the Studio asks again when it opens.
  const refreshHealth = useCallback(() => {
    if (STATIC) return;
    api
      .health()
      .then((data) => {
        setHealth(data);
        setConnection("ready");
      })
      .catch(() => undefined);
  }, []);

  const navigate = useCallback(
    (id: Screen) => {
      if (id === "studio") refreshHealth();
      viewTransition(() => {
        setScreen(id);
        window.scrollTo({ top: 0 });
      }, !reduced);
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>("[data-page-title]")
          ?.focus({ preventScroll: true }),
      );
    },
    [refreshHealth, reduced],
  );

  // The tour points at the Home, so it opens there.
  const openTour = useCallback(() => {
    navigate("studio");
    setInvite(false);
    window.setTimeout(() => setTour(true), 80);
  }, [navigate]);

  function launch(decision: Decision) {
    run.startRun(decision);
    navigate("arena");
  }
  function launchPair(decision: Decision) {
    run.startPair(decision);
    navigate("arena");
  }
  function recorded() {
    run.startRecorded();
    navigate("arena");
  }
  // The short example of the Plain view: one world, from its start to its result.
  function example() {
    run.startExample();
    navigate("arena");
  }
  function realRecorded() {
    run.startRecorded(0, "real");
    navigate("arena");
  }
  function liveStory(provider: Provider) {
    run.startLiveStory(provider);
    navigate("arena");
  }
  // From the Vault's drawer to the exact step a memory call fed: the graph is where that node lives.
  function openStep(target: StepTarget) {
    if (target.screen === "arena") setArenaMode("inspect");
    navigate(target.screen);
    if (target.nodeId) focusStep(target, 4000);
  }

  // A pair is busy while either of its runs is, however the chapter on stage is doing.
  const busy =
    session.origin === "live" &&
    run.views.some(
      (entry) => entry !== null && ["queued", "running"].includes(entry.phase),
    );
  const idle = session.chapters.length === 0;
  const pacing = !idle && !run.revealedEverything && !session.fast;
  // The Arena scene and the Vault's constellation fill the screen, so the status capsule steps
  // aside there; the Arena's film strip has the playback controls. The Lab is about the
  // benchmark, so a finished run's status stays out of it, while a run in progress still shows.
  const immersive =
    (screen === "arena" && (view === "plain" || arenaMode === "scene")) ||
    screen === "vault";
  const showStatus =
    !idle &&
    !immersive &&
    screen !== "studio" &&
    (screen !== "lab" || busy || pacing) &&
    // The Plain Results screen opens with the result card, which says all that the line would.
    !(view === "plain" && screen === "battle" && !busy && !pacing);
  const presenter = usePresenter(
    useCallback((index: number) => navigate(PLACES[index].id), [navigate]),
  );

  const realProvider = configuredProviders(health)[0] ?? null;
  // What a finished run offers next: its own case, a comparison with Memory on and off, and a replay.
  const ownCase =
    STATIC || connection !== "ready"
      ? null
      : () => {
          setCaseRequest((count) => count + 1);
          navigate("studio");
        };
  const rerun =
    STATIC || connection !== "ready" || !health?.memory_configured || busy
      ? null
      : launchPair;
  const watchAgain = () => {
    if (session.origin === "recorded" && session.story) run.startRecorded();
    else {
      run.seek(0);
      run.pause(false);
    }
    navigate("arena");
  };
  // After the recorded example: the same situation, started live, by a real AI when one is set up.
  const live =
    STATIC || connection !== "ready" || busy || session.origin !== "recorded"
      ? null
      : () =>
          launch(
            decisionFor(runView?.request.domain ?? "ecommerce", {
              provider: realProvider ?? "scripted",
              memory: Boolean(health?.memory_configured),
              ...(realProvider ? { swarm: false } : {}),
            }),
          );
  const realBlocked = STATIC
    ? shell.blocked.replay
    : connection !== "ready"
      ? shell.blocked.offline
      : realProvider === null
        ? shell.blocked.noKey
        : busy
          ? shell.blocked.busy
          : undefined;
  const commands: Command[] = [
    ...PLACES.map((place) => ({
      id: `go-${place.id}`,
      label: shell.command.go(placeWords(view, place.id).name),
      icon: place.icon,
      run: () => navigate(place.id),
    })),
    {
      id: "recorded",
      label: shell.command.recorded,
      icon: Clapperboard,
      run: view === "plain" ? example : recorded,
    },
    ...(hasRealRecording
      ? [
          {
            id: "recorded-real",
            label: shell.command.recordedReal,
            icon: BrainCircuit,
            run: realRecorded,
          },
        ]
      : []),
    {
      id: "real",
      label: shell.command.real,
      icon: BrainCircuit,
      disabled: realBlocked,
      run: () =>
        realProvider &&
        launch(
          decisionFor("ecommerce", { provider: realProvider, swarm: false }),
        ),
    },
    {
      id: "tour",
      label: TOUR_COPY.open,
      icon: CircleHelp,
      run: openTour,
    },
    {
      id: "present",
      label: shell.command.present,
      hint: "P",
      icon: Presentation,
      run: presenter.toggle,
    },
  ];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      className="app"
      data-place={screen}
      data-presenting={presenter.presenting}
      data-idle={presenter.presenting && presenter.idle}
    >
      <Backdrop place={screen} />
      {presenter.presenting && (
        <p className="presenter-hint glass" role="status">
          <kbd>Esc</kbd> to exit · <kbd>1</kbd>–<kbd>5</kbd> places
        </p>
      )}
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Rail
        onHome={() => navigate("studio")}
        onPalette={() => setPalette(true)}
        onTour={openTour}
      >
        <WorldBadge connection={connection} health={health} />
        {runView && ["arena", "battle", "vault"].includes(screen) ? (
          screen !== "arena" &&
          provenancesOf(session.origin ?? "live", runView.source).map(
            (kind) => (
              <Badge
                key={kind}
                kind={kind}
                detail={kind === "real" ? realDetail(runView) : undefined}
              />
            ),
          )
        ) : (
          <span className="sandbox-tag" title={sandbox.sentence}>
            <ShieldCheck size={14} aria-hidden="true" />
            <span className="sr-only">{sandbox.full}</span>
            <span className="sandbox-full" aria-hidden="true">
              {sandbox.full}
            </span>
            <span className="sandbox-medium" aria-hidden="true">
              {sandbox.medium}
            </span>
            <span className="sandbox-short" aria-hidden="true">
              {sandbox.short}
            </span>
          </span>
        )}
        <Lamps
          connection={connection}
          health={health}
          onRetry={checkHealth}
          onTour={openTour}
        />
      </Rail>
      {showStatus && (
        <StatusBar
          status={run.status}
          chapter={
            session.story && chapter
              ? {
                  index: session.active,
                  total: session.chapters.length,
                  label: chapter.label,
                }
              : null
          }
          modelWait={run.modelWait}
          paused={session.paused && pacing}
          pacing={pacing}
          finished={run.revealedEverything && session.origin === "recorded"}
          onPause={run.pause}
          onSkip={run.skip}
          onReplay={
            session.origin === "recorded" ? () => run.startRecorded() : null
          }
        />
      )}
      <main
        id="main"
        tabIndex={-1}
        data-bleed={screen === "arena"}
        data-status={showStatus}
      >
        {screen !== "studio" && (
          <h1 className="sr-only" tabIndex={-1} data-page-title>
            {current.name}
          </h1>
        )}
        <RunProblems
          view={runView}
          lost={Boolean(chapter?.notice)}
          canResume={!STATIC && session.origin === "live"}
          onReconnect={() => run.reconnect(session.active)}
          onResume={() => run.resume(session.active)}
          onRecorded={() => run.startRecorded()}
        />
        <div className="screen">
          {screen === "studio" && (
            <Studio
              health={health}
              connection={connection}
              busy={busy}
              caseRequest={caseRequest}
              onLaunch={launch}
              onLaunchPair={launchPair}
              onRecorded={recorded}
              onExample={example}
              onRealRecording={hasRealRecording ? realRecorded : undefined}
              onLiveStory={liveStory}
              onRetryConnection={checkHealth}
              onAccessChanged={refreshHealth}
              tourInvite={
                invite ? { onShow: showTour, onDismiss: declineTour } : null
              }
            />
          )}
          {screen === "arena" && (
            <Suspense fallback={<ScreenLoading />}>
              <ArenaScreen
                run={run}
                mode={arenaMode}
                onMode={setArenaMode}
                onStudio={() => navigate("studio")}
                onBattle={() => navigate("battle")}
                onLab={() => navigate("lab")}
                onPresent={presenter.toggle}
                onOwnCase={ownCase}
                onRerun={rerun}
                onLive={live}
              />
            </Suspense>
          )}
          {screen === "battle" && (
            <Suspense fallback={<ScreenLoading />}>
              <Battle
                run={run}
                onStudio={() => navigate("studio")}
                onLab={() => navigate("lab")}
                onWatch={watchAgain}
                onOwnCase={ownCase}
                onRerun={rerun}
                onLive={live}
              />
            </Suspense>
          )}
          {screen === "vault" && (
            <Suspense fallback={<ScreenLoading />}>
              <Vault
                replay={session.origin === "recorded"}
                online={connection === "ready"}
                checking={connection === "checking"}
                staticPage={connection === "static"}
                view={runView}
                views={run.views}
                onRecorded={recorded}
                onStudio={() => navigate("studio")}
                onOpenStep={openStep}
              />
            </Suspense>
          )}
          {screen === "lab" && <Lab />}
        </div>
      </main>
      <Dock place={screen} onGo={navigate} />
      <Palette
        open={palette}
        onClose={() => setPalette(false)}
        commands={commands}
      />
      {tour && (
        <Suspense fallback={null}>
          <Tour open={tour} onClose={closeTour} />
        </Suspense>
      )}
    </div>
  );
}
