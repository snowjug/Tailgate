import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  CircleDot,
  FlaskConical,
  GitBranch,
  Layers3,
  Play,
  Radio,
  ShieldCheck,
  Swords,
  Zap,
} from "lucide-react";
import { animate } from "animejs";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Arena } from "./components/Arena";
import { Battle } from "./components/Battle";
import { Lab } from "./components/Lab";
import { Studio } from "./components/Studio";
import { Vault } from "./components/Vault";
import { recordedPrefix, recordedRun } from "./replay";
import type {
  Decision,
  Domain,
  Health,
  RunEvent,
  RunRecord,
  Screen,
} from "./types";

const screens = [
  {
    id: "studio",
    label: "Decision Studio",
    icon: Layers3,
    title: "Great decisions deserve a challenge.",
    subtitle: "Explore what could go wrong. Prove what actually does.",
  },
  {
    id: "arena",
    label: "Simulation Arena",
    icon: GitBranch,
    title: "Every branch tells a story.",
    subtitle: "Watch a plan evolve under adversarial pressure.",
  },
  {
    id: "battle",
    label: "Battle Room",
    icon: Swords,
    title: "A better plan is earned.",
    subtitle:
      "The challenge, the countermeasure, and the proof. Nothing hidden.",
  },
  {
    id: "vault",
    label: "Memory Vault",
    icon: BookOpen,
    title: "Never learn the same lesson twice.",
    subtitle: "Verified experience that travels beyond its original domain.",
  },
  {
    id: "lab",
    label: "Intelligence Lab",
    icon: FlaskConical,
    title: "The proof is in the comparison.",
    subtitle: "Test whether experience actually makes the adversary smarter.",
  },
] as const;

export default function App() {
  const [screen, setScreen] = useState<Screen>("studio");
  const [health, setHealth] = useState<Health | null>(null);
  const [run, setRun] = useState<RunRecord | null>(null);
  const [replay, setReplay] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [replayDomain, setReplayDomain] = useState<Domain>("ecommerce");
  const [replayCount, setReplayCount] = useState(0);
  const [error, setError] = useState("");
  const [liveId, setLiveId] = useState<string | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const current = screens.find((entry) => entry.id === screen)!;
  const active = run?.status === "queued" || run?.status === "running";

  useEffect(() => {
    let active = true;
    api
      .health()
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch(() => {
        if (active) setHealth(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      !content.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const animation = animate(content.current, {
      opacity: [0.4, 1],
      translateY: [8, 0],
      duration: 350,
      ease: "outQuad",
    });
    return () => {
      animation.revert();
    };
  }, [screen]);

  useEffect(() => {
    if (!replay || !playing) return;
    const recording = recordedRun(replayDomain);
    if (replayCount >= recording.events.length) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const count = Math.min(replayCount + 1, recording.events.length);
      setReplayCount(count);
      setRun(recordedPrefix(recording, count));
    }, 140);
    return () => window.clearTimeout(timer);
  }, [replay, playing, replayDomain, replayCount]);

  useEffect(() => {
    if (!liveId) return;
    let disposed = false;
    const source = new EventSource(
      `/api/runs/${encodeURIComponent(liveId)}/events`,
    );
    async function refresh() {
      const latest = await api.run(liveId!);
      if (!disposed) {
        setRun(latest);
        if (["completed", "failed", "interrupted"].includes(latest.status)) {
          source.close();
          setLiveId(null);
        }
      }
    }
    source.onmessage = (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as RunEvent;
      setRun((previous) =>
        previous
          ? {
              ...previous,
              events: [
                ...previous.events.filter(
                  (item) => item.sequence !== event.sequence,
                ),
                event,
              ].sort((a, b) => a.sequence - b.sequence),
            }
          : null,
      );
      if (event.kind === "completed" || event.kind === "regression")
        void refresh().catch((err: Error) => setError(err.message));
    };
    source.onerror = () => {
      void refresh().catch((err: Error) => {
        if (!disposed) setError(`Stream disconnected: ${err.message}`);
      });
    };
    return () => {
      disposed = true;
      source.close();
    };
  }, [liveId]);

  function startReplay(domain: Domain) {
    setLiveId(null);
    setReplayDomain(domain);
    setReplayCount(0);
    setRun(recordedPrefix(recordedRun(domain), 0));
    setReplay(true);
    setPlaying(true);
    setScreen("arena");
    setError("");
  }

  async function launch(decision: Decision) {
    setError("");
    try {
      const record = await api.createRun(decision);
      setReplay(false);
      setPlaying(false);
      setRun(record);
      setLiveId(record.id);
      setScreen("arena");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Simulation could not start",
      );
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            setScreen("studio");
          }}
        >
          <div className="brand-mark">
            <GitBranch size={24} strokeWidth={2.6} />
          </div>
          <span>
            tailgate<span className="brand-dot">.</span>
            <small>DECISION INTELLIGENCE</small>
          </span>
        </a>
        <div className="workspace">
          <span className="workspace-avatar">T</span>
          <span>
            Tailgate workspace<small>Adversarial sandbox</small>
          </span>
          <ChevronRight size={15} />
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav aria-label="Main navigation">
          {screens.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setScreen(id)}
              className={screen === id ? "nav-item active" : "nav-item"}
              aria-current={screen === id ? "page" : undefined}
            >
              <Icon size={18} />
              <span>{label}</span>
              {screen === id && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="memory-note">
            <div>
              <span className="dot violet-bg" />
              <b>Experience compounds.</b>
            </div>
            <p>Every verified failure is a head start on the next decision.</p>
            <button onClick={() => setScreen("vault")}>
              Explore your memory
              <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="connection">
            <span className={`dot ${health ? "emerald-bg" : "amber-bg"}`} />
            <span>{health ? "Backend connected" : "Offline replay ready"}</span>
            <Activity size={13} />
          </div>
          <span className="sidebar-caption">
            FAIL IN SIMULATION. WIN IN REALITY.
          </span>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace
            <ChevronRight size={14} />
            <b>{current.label}</b>
          </div>
          <div className="topbar-right">
            <span className="sandbox-tag">
              <CircleDot size={13} />
              SYNTHETIC SANDBOX
            </span>
            <span className="avatar">TG</span>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                <span className="dot cyan-bg" />
                ADAPTIVE ADVERSARIAL INTELLIGENCE
              </span>
              <h1>{current.title}</h1>
              <p>{current.subtitle}</p>
            </div>
            <button
              className="secondary demo-button"
              onClick={() => startReplay(replayDomain)}
            >
              <Play size={14} />
              Recorded demo
              <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="trust-strip">
            <span>
              <Swords size={15} className="rose-text" />
              Agents challenge
            </span>
            <i />
            <span>
              <ShieldCheck size={15} className="emerald-text" />
              The Verifier proves
            </span>
            <i />
            <span>
              <BookOpen size={15} className="violet-text" />
              Hindsight remembers
            </span>
            <span className="trust-end">
              <Zap size={13} />
              Built for decisions that matter
            </span>
          </div>
          {(replay || run) && (
            <div className="run-banner">
              <span className={`dot ${replay ? "amber-bg" : "cyan-bg"}`} />
              <b>{replay ? "RECORDED REPLAY" : "LIVE RUN"}</b>
              <span>
                {run?.source === "scripted"
                  ? "Scripted agents · actual deterministic verifier execution · not model output"
                  : run?.model}
              </span>
              <span className="run-state">
                <Radio size={13} />
                {run?.status}
              </span>
              {replay && (
                <select
                  aria-label="Replay scenario"
                  value={replayDomain}
                  onChange={(event) =>
                    startReplay(event.target.value as Domain)
                  }
                >
                  <option value="ecommerce">Flash Sale</option>
                  <option value="ticketing">Ticket booking · transfer</option>
                </select>
              )}
            </div>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {run?.errors.map((message, index) => (
            <div key={index} className="error" role="alert">
              {message}
            </div>
          ))}
          <div ref={content} className="screen-content">
            {screen === "studio" && (
              <Studio
                health={health}
                busy={Boolean(active && !replay)}
                onLaunch={(decision) => void launch(decision)}
                onReplay={startReplay}
              />
            )}
            {screen === "arena" && (
              <Arena
                run={run}
                replay={replay}
                playing={playing}
                onToggle={() => setPlaying(!playing)}
                onRestart={() => startReplay(replayDomain)}
              />
            )}
            {screen === "battle" && <Battle run={run} />}
            {screen === "vault" && <Vault run={run} replay={replay} />}
            {screen === "lab" && <Lab health={health} />}
          </div>
          <footer className="page-footer">
            <span>
              <ShieldCheck size={13} />
              Verified is not hypothetical.
            </span>
            <span>
              Powered by Hindsight<span className="footer-dot">·</span>Tailgate
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
