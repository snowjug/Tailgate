import {
  BookOpen,
  FileClock,
  FlaskConical,
  GitBranch,
  Layers,
  Loader,
  Play,
  RefreshCw,
  ShieldCheck,
  Swords,
  TriangleAlert,
  Wifi,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense,
} from "react";
import { api } from "./api";
import { ArenaScreen, type ArenaMode } from "./components/ArenaScreen";
import { Ambient } from "./components/Ambient";
import { Badge } from "./components/Badge";
import { provenanceOf } from "./lib/provenance";
import { Battle } from "./components/Battle";
import { Lab } from "./components/Lab";
import { ScreenLoading } from "./components/ScreenLoading";
import { StatusBar } from "./components/StatusBar";
import { Studio } from "./components/studio/Studio";
import { describeRunError } from "./lib/errors";
import { focusStep } from "./lib/focusStep";
import type { StepTarget } from "./lib/memoryOps";
import { STATIC } from "./static";
import { useRunSession, type RunSession } from "./session/useRunSession";
import { usePresenter } from "./session/usePresenter";
import type { Connection, Decision, Health, Screen } from "./types";

// The Vault and its constellation load when the screen is opened.
const Vault = lazy(() =>
  import("./components/Vault").then((module) => ({ default: module.Vault })),
);

interface ScreenInfo {
  id: Screen;
  label: string;
  short: string;
  icon: LucideIcon;
}

const screens: ScreenInfo[] = [
  {
    id: "studio",
    label: "Decision Studio",
    short: "Studio",
    icon: Layers,
  },
  {
    id: "arena",
    label: "Simulation Arena",
    short: "Arena",
    icon: GitBranch,
  },
  {
    id: "battle",
    label: "Battle Room",
    short: "Battle",
    icon: Swords,
  },
  {
    id: "vault",
    label: "Memory Vault",
    short: "Vault",
    icon: BookOpen,
  },
  {
    id: "lab",
    label: "Intelligence Lab",
    short: "Lab",
    icon: FlaskConical,
  },
];

function RunProblems({ run }: { run: RunSession }) {
  const { view, chapter, session } = run;
  const lost = view && chapter?.notice;
  const stopped = view && ["failed", "interrupted"].includes(view.phase);
  return (
    <>
      {lost && (
        <div className="alert" role="alert">
          <WifiOff size={18} aria-hidden="true" />
          <div>
            <strong>The connection to the backend was lost</strong>
            <p>
              The run is saved on the server. Reconnect to keep following it.
            </p>
            <div className="alert-actions">
              <button
                className="secondary compact"
                onClick={() => run.reconnect(session.active)}
              >
                <RefreshCw size={14} aria-hidden="true" />
                Reconnect
              </button>
            </div>
          </div>
        </div>
      )}
      {view?.errors.map((message) => {
        const friendly = describeRunError(message);
        return (
          <div className="alert" role="alert" key={message}>
            <TriangleAlert size={18} aria-hidden="true" />
            <div>
              <strong>{friendly.title}</strong>
              <p>
                {friendly.message} {friendly.hint}
              </p>
            </div>
          </div>
        );
      })}
      {stopped && (
        <div className="alert" role="alert">
          <TriangleAlert size={18} aria-hidden="true" />
          <div>
            <strong>
              {view.phase === "failed"
                ? "The run failed before it finished"
                : "The run was interrupted"}
            </strong>
            <p>
              Evidence executed before the stop is still shown and still valid.
              Nothing from an unfinished run is stored as a lesson.
            </p>
            <div className="alert-actions">
              <button
                className="secondary compact"
                onClick={() => run.startRecorded()}
              >
                Watch the recorded demo
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("studio");
  const [arenaMode, setArenaMode] = useState<ArenaMode>("scene");
  const [health, setHealth] = useState<Health | null>(null);
  const [connection, setConnection] = useState<Connection>(
    STATIC ? "static" : "checking",
  );
  const run = useRunSession();
  const heading = useRef<HTMLHeadingElement>(null);
  const current = screens.find((entry) => entry.id === screen) ?? screens[0];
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
    document.title = `${current.label} · Tailgate`;
  }, [current.label]);

  // The free-tier quota estimate refills over time, so the Studio asks again when it opens.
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
      setScreen(id);
      window.scrollTo({ top: 0 });
      requestAnimationFrame(() =>
        heading.current?.focus({ preventScroll: true }),
      );
    },
    [refreshHealth],
  );

  function launch(decision: Decision) {
    run.startRun(decision);
    navigate("arena");
  }
  function recorded() {
    run.startRecorded();
    navigate("arena");
  }
  function liveStory() {
    run.startLiveStory();
    navigate("arena");
  }
  // From the Vault's drawer to the exact step a memory call fed: the graph is where that node lives.
  function openStep(target: StepTarget) {
    if (target.screen === "arena") setArenaMode("inspect");
    navigate(target.screen);
    if (target.nodeId) focusStep(target, 4000);
  }

  const busy = Boolean(
    view &&
    ["queued", "running"].includes(view.phase) &&
    session.origin === "live",
  );
  const idle = session.chapters.length === 0;
  const pacing = !idle && !run.revealedEverything && !session.fast;
  const immersive = screen === "arena" && arenaMode === "scene";
  const presenter = usePresenter(
    useCallback((index: number) => navigate(screens[index].id), [navigate]),
  );

  return (
    <div
      className="app"
      data-presenting={presenter.presenting}
      data-idle={presenter.presenting && presenter.idle}
    >
      <Ambient />
      {presenter.presenting && (
        <p className="presenter-hint glass" role="status">
          <kbd>Esc</kbd> to exit · <kbd>1</kbd>–<kbd>5</kbd> screens
        </p>
      )}
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar" aria-label="Tailgate navigation and status">
        <button
          className="brand"
          onClick={() => navigate("studio")}
          aria-label="Tailgate. Go to the Decision Studio"
        >
          <span className="brand-mark" aria-hidden="true">
            <GitBranch size={22} strokeWidth={2.6} />
          </span>
          <span className="brand-name" aria-hidden="true">
            tailgate<span className="brand-dot">.</span>
          </span>
        </button>
        <nav className="nav" aria-label="Main navigation">
          {screens.map(({ id, label, short, icon: Icon }) => (
            <button
              key={id}
              className={screen === id ? "nav-item active" : "nav-item"}
              aria-current={screen === id ? "page" : undefined}
              aria-label={label}
              onClick={() => navigate(id)}
            >
              <Icon size={20} aria-hidden="true" />
              <span className="nav-text" aria-hidden="true">
                {label}
              </span>
              <span className="nav-short" aria-hidden="true">
                {short}
              </span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className={`connection ${connection}`} role="status">
            {connection === "ready" ? (
              <Wifi size={16} aria-hidden="true" />
            ) : connection === "offline" ? (
              <WifiOff size={16} aria-hidden="true" />
            ) : connection === "static" ? (
              <FileClock size={16} aria-hidden="true" />
            ) : (
              <Loader size={16} aria-hidden="true" className="spin" />
            )}
            <span>
              {connection === "ready"
                ? "Backend connected"
                : connection === "offline"
                  ? "Backend offline"
                  : connection === "static"
                    ? "Static demo"
                    : "Checking backend…"}
            </span>
            {connection === "offline" && (
              <button className="link-button" onClick={checkHealth}>
                Retry
              </button>
            )}
          </div>
          <p className="sidebar-note">
            {connection === "offline"
              ? "The recorded demo still works."
              : connection === "static"
                ? "Replays committed records."
                : "Fail in simulation. Win in reality."}
          </p>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="page-title">
            <h1 ref={heading} tabIndex={-1}>
              {current.label}
            </h1>
          </div>
          <div className="topbar-right">
            {view ? (
              screen !== "arena" && (
                <Badge
                  kind={provenanceOf(session.origin ?? "live", view.source)}
                  detail={view.source === "groq" ? view.model : undefined}
                />
              )
            ) : (
              <span className="sandbox-tag">
                <ShieldCheck size={14} aria-hidden="true" />
                Synthetic sandbox
              </span>
            )}
            <button
              className="secondary compact demo-button"
              onClick={recorded}
            >
              <Play size={14} aria-hidden="true" />
              Recorded demo
            </button>
          </div>
        </header>
        {!(idle && (screen === "studio" || screen === "lab")) && !immersive && (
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
            idle={idle}
            modelWait={run.modelWait}
            paused={session.paused && pacing}
            pacing={pacing}
            finished={run.revealedEverything && session.origin === "recorded"}
            onPause={run.pause}
            onSkip={run.skip}
            onReplay={
              session.origin === "recorded" ? () => run.startRecorded() : null
            }
            onStart={recorded}
          />
        )}
        <main
          id="main"
          tabIndex={-1}
          className={immersive ? "immersive" : undefined}
        >
          <RunProblems run={run} />
          <div className="screen">
            {screen === "studio" && (
              <Studio
                health={health}
                connection={connection}
                busy={busy}
                onLaunch={launch}
                onRecorded={recorded}
                onLiveStory={liveStory}
                onRetryConnection={checkHealth}
              />
            )}
            {screen === "arena" && (
              <ArenaScreen
                run={run}
                mode={arenaMode}
                onMode={setArenaMode}
                onStudio={() => navigate("studio")}
                onBattle={() => navigate("battle")}
                onPresent={presenter.toggle}
              />
            )}
            {screen === "battle" && (
              <Battle run={run} onStudio={() => navigate("studio")} />
            )}
            {screen === "vault" && (
              <Suspense fallback={<ScreenLoading />}>
                <Vault
                  replay={session.origin === "recorded"}
                  online={connection === "ready"}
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
          {!immersive && (
            <footer className="page-footer">
              <span>
                <ShieldCheck size={14} aria-hidden="true" />
                Verified is not hypothetical.
              </span>
              <span>Powered by Hindsight · Tailgate</span>
            </footer>
          )}
        </main>
      </div>
    </div>
  );
}
