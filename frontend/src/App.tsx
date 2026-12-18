import {
  BrainCircuit,
  Clapperboard,
  Presentation,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useState, lazy, Suspense } from "react";
import { api } from "./api";
import { ArenaScreen, type ArenaMode } from "./components/ArenaScreen";
import { Badge } from "./components/Badge";
import { Battle } from "./components/Battle";
import { Lab } from "./components/Lab";
import { RunProblems } from "./components/RunProblems";
import { ScreenLoading } from "./components/ScreenLoading";
import { Dock } from "./components/shell/Dock";
import { Lamps } from "./components/shell/Lamps";
import { Palette, type Command } from "./components/shell/Palette";
import { Rail } from "./components/shell/Rail";
import { WorldBadge } from "./components/shell/WorldBadge";
import { Backdrop } from "./components/shell/Backdrop";
import { StatusBar } from "./components/StatusBar";
import { Studio } from "./components/studio/Studio";
import { focusStep } from "./lib/focusStep";
import type { StepTarget } from "./lib/memoryOps";
import { PLACES, placeOf } from "./lib/places";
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

// The Vault and its constellation load when the place is opened.
const Vault = lazy(() =>
  import("./components/Vault").then((module) => ({ default: module.Vault })),
);

export default function App() {
  const [screen, setScreen] = useState<Screen>("studio");
  const [arenaMode, setArenaMode] = useState<ArenaMode>("scene");
  const [palette, setPalette] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [connection, setConnection] = useState<Connection>(
    STATIC ? "static" : "checking",
  );
  const run = useRunSession();
  const reduced = usePrefersReducedMotion();
  const current = placeOf(screen);
  const { session, view, chapter } = run;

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
    (screen === "arena" && arenaMode === "scene") || screen === "vault";
  const showStatus =
    !idle &&
    !immersive &&
    screen !== "studio" &&
    (screen !== "lab" || busy || pacing);
  const presenter = usePresenter(
    useCallback((index: number) => navigate(PLACES[index].id), [navigate]),
  );

  const realProvider = configuredProviders(health)[0] ?? null;
  const realBlocked = STATIC
    ? "Live runs need the backend."
    : connection !== "ready"
      ? "The backend is not reached."
      : realProvider === null
        ? "This server has no model key."
        : busy
          ? "A run is in progress."
          : undefined;
  const commands: Command[] = [
    ...PLACES.map((place) => ({
      id: `go-${place.id}`,
      label: `Go to ${place.name}`,
      icon: place.icon,
      run: () => navigate(place.id),
    })),
    {
      id: "recorded",
      label: "Play the recorded story",
      icon: Clapperboard,
      run: recorded,
    },
    ...(hasRealRecording
      ? [
          {
            id: "recorded-real",
            label: "Play the recorded real-model run",
            icon: BrainCircuit,
            run: realRecorded,
          },
        ]
      : []),
    {
      id: "real",
      label: "Start a real run",
      icon: BrainCircuit,
      disabled: realBlocked,
      run: () =>
        realProvider &&
        launch(
          decisionFor("ecommerce", { provider: realProvider, swarm: false }),
        ),
    },
    {
      id: "present",
      label: "Presenter mode",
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
      >
        <WorldBadge connection={connection} health={health} />
        {view ? (
          screen !== "arena" &&
          provenancesOf(session.origin ?? "live", view.source).map((kind) => (
            <Badge
              key={kind}
              kind={kind}
              detail={kind === "real" ? realDetail(view) : undefined}
            />
          ))
        ) : (
          <span className="sandbox-tag">
            <ShieldCheck size={14} aria-hidden="true" />
            <span className="sr-only">Synthetic sandbox</span>
            <span className="sandbox-full" aria-hidden="true">
              Synthetic sandbox
            </span>
            <span className="sandbox-short" aria-hidden="true">
              Sandbox
            </span>
          </span>
        )}
        <Lamps connection={connection} health={health} onRetry={checkHealth} />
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
          view={view}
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
              onLaunch={launch}
              onLaunchPair={launchPair}
              onRecorded={recorded}
              onRealRecording={hasRealRecording ? realRecorded : undefined}
              onLiveStory={liveStory}
              onRetryConnection={checkHealth}
              onAccessChanged={refreshHealth}
            />
          )}
          {screen === "arena" && (
            <ArenaScreen
              run={run}
              mode={arenaMode}
              onMode={setArenaMode}
              onStudio={() => navigate("studio")}
              onBattle={() => navigate("battle")}
              onLab={() => navigate("lab")}
              onPresent={presenter.toggle}
            />
          )}
          {screen === "battle" && (
            <Battle
              run={run}
              onStudio={() => navigate("studio")}
              onLab={() => navigate("lab")}
            />
          )}
          {screen === "vault" && (
            <Suspense fallback={<ScreenLoading />}>
              <Vault
                replay={session.origin === "recorded"}
                online={connection === "ready"}
                checking={connection === "checking"}
                staticPage={connection === "static"}
                view={view}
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
    </div>
  );
}
